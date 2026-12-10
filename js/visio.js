// Import a Visio drawing (.vsdx) with no dependencies.
//
// A .vsdx is a ZIP of XML. We read the zip ourselves (store and deflate, via
// DecompressionStream), then turn every page into a board: shapes, text and
// connectors. This is a converter, not a full Visio engine. It keeps positions,
// sizes (including sizes inherited from masters), styles and theme colours,
// rotation, connector waypoints, containers and text fields.
//
//   const { boards, board, stats } = await parseVisio(await file.arrayBuffer());
//   for (const b of boards) addBoardFromJson(b);
//
//   parseVisio(bytes, { pages: [0, 2] }) imports only those pages.

const UNIT = 96; // Visio works in inches; the board works in ~CSS pixels
const MAX_ENTRY = 24 * 1024 * 1024;
const MAX_TOTAL = 64 * 1024 * 1024;

const decoder = new TextDecoder();

function u16(view, at) { return view.getUint16(at, true); }
function u32(view, at) { return view.getUint32(at, true); }

// ---------------------------------------------------------------- zip reader

export async function unzip(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 22) throw new Error('that file is too small to be a .vsdx');

  let eocd = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 65557); at -= 1) {
    if (u32(view, at) === 0x06054b50) { eocd = at; break; }
  }
  if (eocd < 0) throw new Error('that file is not a zip package');

  const count = u16(view, eocd + 10);
  const cdOffset = u32(view, eocd + 16);
  if (!count || cdOffset >= bytes.length) throw new Error('that zip package is empty');

  const files = new Map();
  let total = 0;
  let at = cdOffset;
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > bytes.length || u32(view, at) !== 0x02014b50) throw new Error('that zip central directory is damaged');
    const method = u16(view, at + 10);
    const compressed = u32(view, at + 20);
    const plain = u32(view, at + 24);
    const nameLen = u16(view, at + 28);
    const extraLen = u16(view, at + 30);
    const commentLen = u16(view, at + 32);
    const local = u32(view, at + 42);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extraLen + commentLen;

    if (plain > MAX_ENTRY) throw new Error(`${name} is too large to import`);
    total += plain;
    if (total > MAX_TOTAL) throw new Error('that .vsdx is too large to import');
    if (local + 30 > bytes.length || u32(view, local) !== 0x04034b50) throw new Error(`bad entry for ${name}`);

    const dataAt = local + 30 + u16(view, local + 26) + u16(view, local + 28);
    if (dataAt + compressed > bytes.length) throw new Error(`truncated entry for ${name}`);
    const data = bytes.subarray(dataAt, dataAt + compressed);

    if (method === 0) files.set(name, data.slice());
    else if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      files.set(name, new Uint8Array(await new Response(stream).arrayBuffer()));
    }
  }
  return files;
}

// ---------------------------------------------------------------- xml reader

const TAGS = /<\/?([A-Za-z_][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const ATTRS = /([A-Za-z_:][\w:.-]*)\s*=\s*["']([^"']*)["']/g;

function decodeEntities(text) {
  return String(text)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

function attrsOf(text) {
  const out = {};
  for (const m of String(text).matchAll(ATTRS)) out[m[1]] = decodeEntities(m[2]);
  return out;
}

function plainText(xml) {
  return decodeEntities(String(xml).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function cellsOf(block) {
  const cells = {};
  for (const m of String(block).matchAll(/<Cell\b([^>]*)\/?>/g)) {
    const a = attrsOf(m[1]);
    if (a.N) cells[a.N] = Number(a.V);
  }
  return cells;
}

// A Cell can hold a value, a formula and a unit. Styling needs the raw value
// (a hex colour, a colour index or a point size), not just Number(V).
function rawCellsOf(block) {
  const cells = {};
  for (const m of String(block).matchAll(/<Cell\b([^>]*)\/?>/g)) {
    const a = attrsOf(m[1]);
    if (a.N) cells[a.N] = { v: a.V ?? '', f: a.F ?? '', u: a.U ?? '' };
  }
  return cells;
}

// pages.xml holds the page names and page setup; pageN.xml holds the shapes.
export function parsePagesIndex(xml) {
  const pages = [];
  for (const m of String(xml).matchAll(/<Page\b([^>]*)>([\s\S]*?)<\/Page>/g)) {
    const a = attrsOf(m[1]);
    const sheet = /<PageSheet\b[^>]*>([\s\S]*?)<\/PageSheet>/.exec(m[2]);
    pages.push({
      id: a.ID || '',
      name: a.NameU || a.Name || '',
      cells: sheet ? cellsOf(sheet[1]) : {},
    });
  }
  return pages;
}

function pageCells(xml) {
  const block = /<PageSheet\b[^>]*>([\s\S]*?)<\/PageSheet>/i.exec(xml);
  return block ? cellsOf(block[1]) : {};
}

// Walks Shape elements with a stack, so groups keep their children and each
// shape owns only its own cells, sections and text. Geometry and Field rows are
// kept as sections; a connector's waypoints and a master's fields live there.
export function parsePageXml(xml) {
  const shapes = [];
  const connects = [];
  const stack = [];
  let section = null;
  let row = null;
  let textShape = null;
  let text = '';
  let textAt = 0;

  const finishShape = (shape) => {
    shape.fields = {};
    shape.data = {};
    for (const sec of shape.sections) {
      if (sec.name === 'Field') {
        for (const r of sec.rows) {
          const ix = String(r.ix ?? '');
          if (ix) shape.fields[ix] = r.cells;
        }
      } else if (sec.name === 'Shape Data' || sec.name === 'Property') {
        for (const r of sec.rows) {
          const label = r.cells.Label?.v || r.cells.Label?.f || '';
          const value = r.cells.Value?.v ?? r.cells.Value?.f ?? '';
          if (label) shape.data[String(label).trim().toLowerCase()] = value;
        }
      }
    }
    if (shape.textXml) {
      shape.text = plainText(shape.textXml)
        .replace(/\s+/g, ' ')
        .trim();
    }
  };

  for (const m of xml.matchAll(TAGS)) {
    const closing = m[0].startsWith('</');
    const name = m[1];
    const selfClosing = m[3] === '/';
    if (textShape) {
      text += xml.slice(textAt, m.index);
      // A field marker is the one tag inside text that carries meaning; keep
      // it so <fld IX="1"/> can be replaced by the field's value later.
      if (!closing && name === 'fld') text += m[0];
    }
    textAt = m.index + m[0].length;

    if (name === 'Text' && textShape) {
      if (closing) {
        textShape.textXml = text;
        textShape = null;
        text = '';
      }
      continue;
    }
    if (name === 'Shape') {
      if (closing) { stack.pop(); continue; }
      const a = attrsOf(m[2]);
      const shape = {
        id: a.ID || a.NameU || String(shapes.length + stack.length + 1),
        name: a.NameU || a.Name || '',
        type: a.Type || '',
        master: a.Master || '',
        lineStyle: a.LineStyle || '',
        fillStyle: a.FillStyle || '',
        textStyle: a.TextStyle || '',
        cells: {},
        raw: {},
        formulas: {},
        sections: [],
        text: '',
        textXml: '',
        children: [],
      };
      if (stack.length) stack[stack.length - 1].children.push(shape);
      else shapes.push(shape);
      if (!selfClosing) stack.push(shape);
      continue;
    }
    if (name === 'Section' && stack.length) {
      if (closing) { section = null; row = null; continue; }
      const a = attrsOf(m[2]);
      const next = { name: a.N || '', ix: a.IX || '', rows: [] };
      stack[stack.length - 1].sections.push(next);
      section = next;
      row = null;
      continue;
    }
    if (name === 'Row' && section) {
      if (closing) { row = null; continue; }
      const a = attrsOf(m[2]);
      row = { type: a.T || '', ix: a.IX || '', cells: {} };
      section.rows.push(row);
      continue;
    }
    if (name === 'Cell' && stack.length && !closing) {
      const a = attrsOf(m[2]);
      if (!a.N) continue;
      const cell = { v: a.V ?? '', f: a.F ?? '', u: a.U ?? '' };
      if (row) row.cells[a.N] = cell;
      else {
        const shape = stack[stack.length - 1];
        shape.cells[a.N] = Number(a.V);
        shape.raw[a.N] = a.V ?? '';
        shape.formulas[a.N] = a.F ?? '';
      }
      continue;
    }
    if (name === 'Connect' && !closing) {
      const a = attrsOf(m[2]);
      if (a.FromSheet && a.ToSheet) connects.push({ from: a.FromSheet, cell: a.FromCell || '', to: a.ToSheet });
      continue;
    }
    if (name === 'Text' && !closing && !selfClosing) {
      textShape = stack[stack.length - 1] || null;
      text = '';
    }
  }
  // A shape with no <Text> still needs its Field and Shape Data sections.
  for (const shape of shapes) {
    const walk = (s) => {
      finishShape(s);
      s.children.forEach(walk);
    };
    walk(shape);
  }

  return { shapes, connects };
}

// Visio stores a shape's geometry once in a master and instances keep only
// position, so sizes have to be looked up through masters.xml + its rels.
function readMasters(files) {
  const masters = new Map();
  const list = files.get('visio/masters/masters.xml');
  if (!list) return masters;
  const rels = new Map();
  const relFile = files.get('visio/masters/_rels/masters.xml.rels');
  if (relFile) {
    for (const m of decoder.decode(relFile).matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      const a = attrsOf(m[1]);
      if (a.Id && a.Target) rels.set(a.Id, a.Target);
    }
  }

  const xml = decoder.decode(list);
  for (const m of xml.matchAll(/<Master\b([^>]*)>([\s\S]*?)<\/Master>/g)) {
    const a = attrsOf(m[1]);
    if (!a.ID) continue;
    const rel = /<Rel\b([^>]*)\/?>/.exec(m[2]);
    const rid = rel ? attrsOf(rel[1])['r:id'] : '';
    const target = rid ? rels.get(rid) : '';
    const master = { name: a.NameU || a.Name || '', width: 0, height: 0, shape: null };
    const path = target ? `visio/masters/${target.replace(/^\.?\//, '')}` : '';
    const file = path ? files.get(path) : null;
    if (file) {
      const { shapes } = parsePageXml(decoder.decode(file));
      const shape = shapes[0];
      if (shape) {
        master.shape = shape;
        master.width = Number.isFinite(shape.cells.Width) ? shape.cells.Width : 0;
        master.height = Number.isFinite(shape.cells.Height) ? shape.cells.Height : 0;
      }
    }
    masters.set(a.ID, master);
  }
  return masters;
}

// ---------------------------------------------------- document styles + theme

const COLOR_TABLE = [
  '#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00',
  '#FF00FF', '#00FFFF', '#800000', '#008000', '#000080', '#808000',
  '#800080', '#008080', '#C0C0C0', '#E6E6E6', '#CDCDCD', '#B3B3B3',
  '#9A9A9A', '#808080', '#666666', '#4D4D4D', '#333333', '#1A1A1A',
];

const PALETTE = [
  ['yellow', '#ffe97a'], ['pink', '#ffb7ca'], ['blue', '#b7dcff'],
  ['green', '#c3efb4'], ['orange', '#ffcb9a'], ['white', '#fffdf6'],
  ['mint', '#cdeee2'], ['lavender', '#dcd3f7'], ['peach', '#ffd9bf'],
  ['sky', '#cfe8f7'], ['rose', '#f7c9d3'], ['lemon', '#f6f0b8'],
  ['sage', '#dfe8c8'], ['grey', '#e4e3de'],
];

function rgbOf(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(String(hex).trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
}

function hslOf(hex) {
  const rgb = rgbOf(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((n) => n / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return { h: h * 360, s: sat, l };
}

function nearestPalette(hex) {
  const source = hslOf(hex);
  if (!source) return 'white';
  let best = 'yellow';
  let bestD = Infinity;
  for (const [id, colour] of PALETTE) {
    const target = hslOf(colour);
    if (!target) continue;
    if (source.s < 0.08) {
      if (id === 'grey' || id === 'white') return id;
      continue;
    }
    const hue = Math.min(Math.abs(source.h - target.h), 360 - Math.abs(source.h - target.h)) / 180;
    const d = hue * 4 + Math.abs(source.s - target.s) * 2 + Math.abs(source.l - target.l);
    if (d < bestD) { best = id; bestD = d; }
  }
  return best;
}

function readTheme(files) {
  const name = [...files.keys()].find((n) => /^visio\/theme\/theme\d+\.xml$/i.test(n));
  if (!name) return [];
  const xml = decoder.decode(files.get(name));
  const scheme = /<(?:a:)?clrScheme\b[^>]*>([\s\S]*?)<\/(?:a:)?clrScheme>/i.exec(xml);
  if (!scheme) return [];
  const colours = [];
  for (const m of scheme[1].matchAll(/<(?:a:)?(dk1|lt1|dk2|lt2|accent[1-6]|hlink|folHlink)\b[^>]*>([\s\S]*?)<\/(?:a:)?\1>/gi)) {
    const value = /<(?:a:)?srgbClr\b[^>]*\bval="([0-9a-f]{6})"/i.exec(m[2])
      || /<(?:a:)?sysClr\b[^>]*\blastClr="([0-9a-f]{6})"/i.exec(m[2]);
    if (value) colours.push(`#${value[1]}`);
  }
  return colours;
}

function readDocument(files) {
  const xml = files.get('visio/document.xml') ? decoder.decode(files.get('visio/document.xml')) : '';
  const colors = new Map();
  const colorBlock = /<Colors\b[^>]*>([\s\S]*?)<\/Colors>/i.exec(xml);
  if (colorBlock) {
    for (const m of colorBlock[1].matchAll(/<ColorEntry\b([^>]*)\/?>/g)) {
      const a = attrsOf(m[1]);
      if (a.IX && a.RGB) {
        const hex = a.RGB.replace(/^#/, '');
        colors.set(Number(a.IX), `#${hex.length === 8 ? hex.slice(2) : hex}`);
      }
    }
  }

  const styles = new Map();
  const styleBlock = /<StyleSheets\b[^>]*>([\s\S]*?)<\/StyleSheets>/i.exec(xml);
  if (styleBlock) {
    for (const m of styleBlock[1].matchAll(/<StyleSheet\b([^>]*)>([\s\S]*?)<\/StyleSheet>/g)) {
      const a = attrsOf(m[1]);
      if (!a.ID) continue;
      styles.set(a.ID, {
        id: a.ID,
        name: a.NameU || a.Name || '',
        lineStyle: a.LineStyle || '',
        fillStyle: a.FillStyle || '',
        textStyle: a.TextStyle || '',
        cells: rawCellsOf(m[2]),
      });
    }
  }

  return { colors, styles, theme: readTheme(files) };
}

function colourValue(raw, formula, context) {
  if (raw == null || raw === '') return '';
  const text = String(raw).trim();
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(text)) return text.slice(0, 7).toLowerCase();
  if (/^#[0-9a-f]{8}$/i.test(text)) return `#${text.slice(3)}`.toLowerCase();
  const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(text);
  if (rgb) return `#${[rgb[1], rgb[2], rgb[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
  if (/^\d+(\.\d+)?$/.test(text)) {
    const index = Number(text);
    if (index >= 0 && index < COLOR_TABLE.length) return COLOR_TABLE[index].toLowerCase();
    if (context.colors.has(index)) return context.colors.get(index);
  }
  if (formula && /THEMEVAL/i.test(formula) && context.theme.length) {
    const arg = /THEMEVAL\(\s*(\d+)/i.exec(formula);
    const index = arg ? Number(arg[1]) : 0;
    const colour = context.theme[index] || context.theme[0];
    if (colour) return colour.toLowerCase();
  }
  return '';
}

function styleCells(id, styles) {
  const out = {};
  const seen = new Set();
  const chain = [];
  let current = id ? String(id) : '';
  while (current && styles.has(current) && !seen.has(current)) {
    seen.add(current);
    const style = styles.get(current);
    chain.push(style);
    current = style.fillStyle || style.lineStyle || style.textStyle || '';
  }
  // The child style is first in the chain and must win over its parent.
  for (const style of chain.reverse()) Object.assign(out, style.cells);
  return out;
}

function mergedStyle(shape, master, styles, kind) {
  const out = {};
  const ids = [];
  if (shape?.[kind]) ids.push(shape[kind]);
  if (master?.shape?.[kind]) ids.push(master.shape[kind]);
  for (const id of ids) Object.assign(out, styleCells(id, styles));
  return out;
}

function effectiveCell(shape, master, styles, section, name) {
  let cell = shape?.raw?.[name] ? { v: shape.raw[name], f: shape.formulas?.[name] || '' } : null;
  if (!cell && master?.shape?.raw?.[name]) {
    cell = { v: master.shape.raw[name], f: master.shape.formulas?.[name] || '' };
  }
  if (!cell) {
    const style = mergedStyle(shape, master, styles, section);
    cell = style[name] || null;
  }
  return cell;
}

function numberCell(shape, master, styles, section, name, fallback = NaN) {
  const cell = effectiveCell(shape, master, styles, section, name);
  if (!cell) return fallback;
  const value = Number(cell.v);
  return Number.isFinite(value) ? value : fallback;
}

function shapeStyle(shape, master, styles, context) {
  const fillPattern = numberCell(shape, master, styles, 'fillStyle', 'FillPattern', 1);
  const linePattern = numberCell(shape, master, styles, 'lineStyle', 'LinePattern', 1);
  const fillCell = fillPattern === 0 ? null : effectiveCell(shape, master, styles, 'fillStyle', 'FillForegnd');
  const lineCell = linePattern === 0 ? null : effectiveCell(shape, master, styles, 'lineStyle', 'LineColor');
  const fill = fillCell ? colourValue(fillCell.v, fillCell.f, context) : '';
  const stroke = lineCell ? colourValue(lineCell.v, lineCell.f, context) : '';
  const fillTrans = numberCell(shape, master, styles, 'fillStyle', 'FillForegndTrans', 0);
  const lineWeight = numberCell(shape, master, styles, 'lineStyle', 'LineWeight', NaN);
  const lineColour = effectiveCell(shape, master, styles, 'lineStyle', 'LineColor');
  const fontColour = effectiveCell(shape, master, styles, 'textStyle', 'Color')
    || effectiveCell(shape, master, styles, 'textStyle', 'Char.Color');
  const fontSize = numberCell(shape, master, styles, 'textStyle', 'Size', NaN)
    || numberCell(shape, master, styles, 'textStyle', 'Char.Size', NaN);
  const fontStyle = numberCell(shape, master, styles, 'textStyle', 'Style', 0)
    || numberCell(shape, master, styles, 'textStyle', 'Char.Style', 0);
  const align = numberCell(shape, master, styles, 'textStyle', 'HorzAlign', NaN)
    || numberCell(shape, master, styles, 'textStyle', 'Para.HorzAlign', NaN);
  return {
    fill: fill || undefined,
    fillOpacity: fill && fillTrans > 0 ? Math.max(0.05, 1 - fillTrans) : undefined,
    stroke: stroke || undefined,
    strokeWidth: Number.isFinite(lineWeight) ? Math.round(Math.max(0.6, lineWeight * UNIT) * 100) / 100 : undefined,
    ink: fontColour ? colourValue(fontColour.v, fontColour.f, context) || undefined : undefined,
    fontSize: Number.isFinite(fontSize) ? Math.round(Math.max(7, Math.min(40, fontSize * UNIT)) * 100) / 100 : undefined,
    fontWeight: fontStyle & 1 ? 700 : undefined,
    fontStyle: fontStyle & 2 ? 'italic' : undefined,
    align: Number.isFinite(align) ? (align === 1 ? 'center' : align === 2 ? 'right' : 'left') : undefined,
    palette: fill ? nearestPalette(fill) : undefined,
    lineFormula: lineColour?.f || '',
  };
}

// ------------------------------------------------------- shapes → board

const SHAPE_MAP = [
  [/diamond|decision/i, 'decision'],
  [/ellipse|circle|oval/i, 'circle'],
  [/terminator|start|end/i, 'terminator'],
  [/parallelogram/i, 'data'],
  [/document/i, 'document'],
  [/cylinder|database|store/i, 'database'],
  [/hexagon|prepare/i, 'hexagon'],
  [/cloud/i, 'cloud'],
  [/topic|idea|concept/i, 'circle'],
  [/task|activity|process/i, 'process'],
  [/manual input/i, 'manualInput'],
  [/delay/i, 'delay'],
  [/display/i, 'display'],
  [/internal storage/i, 'internalStorage'],
  [/off-page|off page/i, 'offPage'],
  [/subprocess|predefined process/i, 'subprocess'],
  [/data\b/i, 'data'],
];

function shapeKind(name) {
  for (const [re, kind] of SHAPE_MAP) if (re.test(name)) return kind;
  return '';
}

function masterOf(shape, masters) {
  return shape.master ? masters.get(shape.master) : null;
}

function isConnector(shape, masters) {
  if (/connector|sequence flow/i.test(shape.name)) return true;
  const master = masterOf(shape, masters);
  if (master && /connector|sequence flow/i.test(master.name)) return true;
  return shape.cells.BeginX !== undefined && shape.cells.EndX !== undefined;
}

function isContainer(shape, masters) {
  const name = `${shape.name} ${masterOf(shape, masters)?.name || ''}`;
  if (/swimlane|\blane\b|container|\bpool\b/i.test(name)) return true;
  return shape.type === 'Group' && /container|swimlane|pool|lane/i.test(name);
}

function sizeOf(shape, masters) {
  const master = masterOf(shape, masters);
  const w = Number.isFinite(shape.cells.Width) ? Math.abs(shape.cells.Width) : Math.abs(master?.width || 0);
  const h = Number.isFinite(shape.cells.Height) ? Math.abs(shape.cells.Height) : Math.abs(master?.height || 0);
  return { w, h };
}

function px(shape, key, fallback = 0) {
  const value = shape.cells[key];
  return Number.isFinite(value) ? value : fallback;
}

function fieldValue(shape, master, page, pageIndex, pageCount) {
  const fields = {};
  if (master?.shape?.fields) Object.assign(fields, master.shape.fields);
  if (shape.fields) Object.assign(fields, shape.fields);
  return { fields, data: { ...(master?.shape?.data || {}), ...(shape.data || {}) } };
}

function resolveFieldText(cells, page, pageIndex, pageCount, data) {
  if (!cells) return '';
  const formula = cells.Value?.f || '';
  const value = cells.Value?.v ?? '';
  const type = cells.Type?.v || '';
  const format = cells.Format?.v || '';
  if (/Pages?\[.*\]\.Name|PageName/i.test(formula)) return page || value;
  if (/Pages?\[.*\]\.PageNumber|PageNumber/i.test(formula)) return String(pageIndex + 1);
  if (/PageCount/i.test(formula)) return String(pageCount);
  if (/Now\(\)|Date|Time/i.test(`${formula} ${type}`)) {
    const parsed = value ? new Date(value) : new Date();
    return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString();
  }
  const prop = /(?:Prop|ShapeData)\.([\w ]+)/i.exec(formula);
  if (prop) {
    const key = prop[1].trim().toLowerCase();
    if (data[key] != null) return data[key];
  }
  if (value) return value;
  if (format && !/^[0-9#.,;@%\-/]+$/.test(format)) return format;
  return '';
}

function resolveText(shape, master, page, pageIndex, pageCount) {
  const raw = shape.textXml || '';
  if (!raw) return shape.text || '';
  const { fields, data } = fieldValue(shape, master, page, pageIndex, pageCount);
  let text = raw;
  for (const m of raw.matchAll(/<fld\b([^>]*)\/?>/g)) {
    const a = attrsOf(m[1]);
    const ix = a.IX || a.ix || '';
    const replacement = resolveFieldText(fields[ix], page, pageIndex, pageCount, data)
      || shape.data?.[String(ix).toLowerCase()] || '';
    text = text.replace(m[0], replacement);
  }
  text = text.replace(/\{\s*(PageName|Page Name|PageNumber|Page Number|Date|ShapeData)\s*\}/gi, (label) => {
    if (/pagename|page name/i.test(label)) return page || '';
    if (/pagenumber|page number/i.test(label)) return String(pageIndex + 1);
    if (/date/i.test(label)) return new Date().toLocaleDateString();
    return label;
  });
  return plainText(text).replace(/\s+/g, ' ').trim();
}

function geometryPoints(shape, pageH, master) {
  let sections = (shape.sections || []).filter((s) => s.name === 'Geometry');
  let scaleX = 1;
  let scaleY = 1;
  // A connector often keeps its path in the master. Copy the master's local
  // points, scaled to this instance's box rather than the master's.
  if (!sections.length && master?.shape) {
    sections = (master.shape.sections || []).filter((s) => s.name === 'Geometry');
    const width = px(shape, 'Width', master.width) || master.width || 1;
    const height = px(shape, 'Height', master.height) || master.height || 1;
    scaleX = width / (master.width || width);
    scaleY = height / (master.height || height);
  }
  if (!sections.length) return [];
  const points = [];
  const left = px(shape, 'PinX', 0) - px(shape, 'Width', 0) / 2;
  const top = px(shape, 'PinY', 0) - px(shape, 'Height', 0) / 2;
  for (const section of sections.sort((a, b) => Number(a.ix) - Number(b.ix))) {
    let x = 0;
    let y = 0;
    for (const row of section.rows) {
      if (!/^(Rel)?(MoveTo|LineTo)$/i.test(row.type)) continue;
      const rx = Number(row.cells.X?.v);
      const ry = Number(row.cells.Y?.v);
      if (!Number.isFinite(rx) || !Number.isFinite(ry)) continue;
      if (/Rel/i.test(row.type)) { x += rx; y += ry; } else { x = rx; y = ry; }
      // Local geometry coordinates are in the shape's own inch frame.
      points.push({
        x: (left + x * scaleX) * UNIT,
        y: (pageH - (top + y * scaleY)) * UNIT,
      });
    }
  }
  return points;
}

function routeStyle(shape, page) {
  const value = Number.isFinite(shape.cells.ShapeRouteStyle)
    ? shape.cells.ShapeRouteStyle
    : Number.isFinite(page.cells.RouteStyle) ? page.cells.RouteStyle : NaN;
  if (!Number.isFinite(value)) return 'orthogonal';
  // 2 is straight; 16 is centre-to-centre; 9 can be curved. Everything else
  // in Visio's route table is a right-angle or tree/flowchart route.
  if (value === 2 || value === 16) return 'straight';
  if (value === 9) return 'orthogonal';
  return 'orthogonal';
}

function arrowEndsOf(shape, context) {
  const begin = effectiveCell(shape, null, context.styles, 'lineStyle', 'BeginArrow');
  const end = effectiveCell(shape, null, context.styles, 'lineStyle', 'EndArrow');
  const beginOn = Number(begin?.v) > 0;
  const endOn = Number(end?.v) > 0;
  if (beginOn && endOn) return 'both';
  if (beginOn) return 'both';
  if (endOn) return 'one';
  return 'one';
}

function dashOf(shape, context) {
  const pattern = numberCell(shape, null, context.styles, 'lineStyle', 'LinePattern', 1);
  if (pattern === 2) return 'dashed';
  if (pattern === 3) return 'dotted';
  return 'solid';
}

function pageBoard(xml, name, index, pages, masters, document) {
  const page = pages[index] || { cells: {} };
  const cells = { ...pageCells(xml), ...page.cells };
  const pageW = Number.isFinite(cells.PageWidth) ? cells.PageWidth : 11;
  const pageH = Number.isFinite(cells.PageHeight) ? cells.PageHeight : 8.5;
  const { shapes, connects } = parsePageXml(xml);
  const context = { ...document };

  const items = [];
  const bySheet = new Map();
  const connectors = [];
  const seen = new Set();
  let skipped = 0;

  const idFor = (shape) => {
    let id = `vs-${shape.id}`;
    let n = 2;
    while (seen.has(id)) id = `vs-${shape.id}-${n++}`;
    seen.add(id);
    return id;
  };

  const visit = (shape, left, top) => {
    const { w, h } = sizeOf(shape, masters);
    const master = masterOf(shape, masters);
    const container = isContainer(shape, masters);
    if (isConnector(shape, masters)) {
      connectors.push(shape);
    } else if (w > 0.02 && h > 0.02) {
      const id = idFor(shape);
      const style = shapeStyle(shape, master, document.styles, context);
      const angle = Number.isFinite(shape.cells.Angle) ? (shape.cells.Angle * 180) / Math.PI : 0;
      const box = {
        type: 'box',
        id,
        x: Math.round(left),
        y: Math.round(top),
        w: Math.max(24, Math.round(w * UNIT)),
        h: Math.max(24, Math.round(h * UNIT)),
        label: resolveText(shape, master, name || page.name, index, pages.length)
          || shape.raw.Comment
          || (shape.type === 'Group' && !container ? shape.name : ''),
        shape: shapeKind(`${shape.name} ${master?.name || ''}`) || undefined,
        ...(angle ? { angle: Math.round(angle * 10) / 10 } : {}),
        ...(container ? { container: true, fill: style.fill || 'rgba(255,255,255,0.30)', stroke: style.stroke || '#8a8272' } : {}),
        ...style,
      };
      if (container) {
        box.fill = style.fill || 'rgba(255,255,255,0.30)';
        box.stroke = style.stroke || '#8a8272';
        box.label = box.label || master?.name || shape.name;
      }
      if (!box.label) delete box.label;
      items.push(box);
      bySheet.set(shape.id, id);
    } else if (!shape.children.length) {
      skipped += 1;
    }

    // A group built from a master is one icon: its children are the drawing's
    // internals, not separate board items. Containers and swimlanes are the
    // exception: their children are the content the box is there to hold.
    const masterGroup = shape.type === 'Group' && shape.master && shape.children.length && !container;
    if (masterGroup) return;

    // Children of a group are laid out inside it. Visio measures them from
    // the group's lower-left; this is the approximation the converter uses.
    for (const child of shape.children) {
      const childSize = sizeOf(child, masters);
      const cl = left + (px(child, 'PinX') - childSize.w / 2) * UNIT;
      const ct = top + (h - (px(child, 'PinY') + childSize.h / 2)) * UNIT;
      visit(child, cl, ct);
    }
  };

  for (const shape of shapes) {
    const { w, h } = sizeOf(shape, masters);
    const left = (px(shape, 'PinX') - w / 2) * UNIT;
    const top = (pageH - (px(shape, 'PinY') + h / 2)) * UNIT;
    visit(shape, left, top);
  }

  // Connectors: BeginX/EndX cells touch a shape through Connect elements.
  const ends = new Map();
  for (const c of connects) {
    const entry = ends.get(c.from) || {};
    if (/EndX/i.test(c.cell)) entry.to = c.to;
    else entry.from = c.to;
    ends.set(c.from, entry);
  }

  let arrows = 0;
  for (const shape of connectors) {
    const linked = ends.get(shape.id) || {};
    const from = bySheet.get(linked.from);
    const to = bySheet.get(linked.to);
    const geometry = geometryPoints(shape, pageH, masterOf(shape, masters));
    const style = shapeStyle(shape, masterOf(shape, masters), document.styles, context);
    const common = {
      type: 'arrow',
      id: idFor(shape),
      line: geometry.length > 2 ? 'routed' : routeStyle(shape, page),
      width: style.strokeWidth || Math.max(1.4, Math.min(6, style.strokeWidth || 2.4)),
      color: style.stroke || undefined,
      dash: dashOf(shape, context),
      ends: arrowEndsOf(shape, context),
    };
    if (geometry.length > 2) {
      const interior = geometry.slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
      common.points = interior;
    }
    if (from && to && from !== to) {
      items.push({ ...common, from, to });
      arrows += 1;
      continue;
    }
    if (geometry.length >= 2) {
      const first = geometry[0];
      const last = geometry[geometry.length - 1];
      items.push({ ...common, x1: Math.round(first.x), y1: Math.round(first.y), x2: Math.round(last.x), y2: Math.round(last.y) });
      arrows += 1;
      continue;
    }
    const x1 = px(shape, 'BeginX', NaN);
    const y1 = px(shape, 'BeginY', NaN);
    const x2 = px(shape, 'EndX', NaN);
    const y2 = px(shape, 'EndY', NaN);
    if ([x1, y1, x2, y2].every(Number.isFinite)) {
      items.push({
        ...common,
        x1: Math.round(x1 * UNIT),
        y1: Math.round((pageH - y1) * UNIT),
        x2: Math.round(x2 * UNIT),
        y2: Math.round((pageH - y2) * UNIT),
      });
      arrows += 1;
    } else {
      skipped += 1;
    }
  }

  return {
    board: { name: name || `Page ${index + 1}`, surface: 'white', items, view: { x: 0, y: 0, scale: 1 } },
    stats: {
      shapes: items.filter((it) => it.type === 'box').length,
      arrows,
      containers: items.filter((it) => it.container).length,
      rotated: items.filter((it) => it.angle).length,
      styled: items.filter((it) => it.fill || it.stroke).length,
      skipped,
    },
  };
}

export async function parseVisio(buffer, options = {}) {
  const files = await unzip(buffer);
  const names = [...files.keys()];
  const pageFiles = names
    .filter((n) => /^visio\/pages\/page\d+\.xml$/i.test(n))
    .sort((a, b) => Number(/(\d+)\.xml$/i.exec(a)[1]) - Number(/(\d+)\.xml$/i.exec(b)[1]));
  if (!pageFiles.length) throw new Error('that package has no Visio pages');

  const masterMap = readMasters(files);
  const indexFile = files.get('visio/pages/pages.xml');
  const pages = indexFile ? parsePagesIndex(decoder.decode(indexFile)) : [];
  const document = readDocument(files);

  const wanted = Array.isArray(options.pages) && options.pages.length
    ? new Set(options.pages.map(Number))
    : null;

  const boards = [];
  const stats = {
    pages: pageFiles.length, boards: 0, shapes: 0, arrows: 0,
    containers: 0, rotated: 0, styled: 0, skipped: 0,
  };
  for (const [i, file] of pageFiles.entries()) {
    if (wanted && !wanted.has(i)) continue;
    const xml = decoder.decode(files.get(file));
    const tag = /<Page\b([^>]*)>/.exec(xml);
    const own = tag ? attrsOf(tag[1]) : {};
    const page = pageBoard(xml, pages[i]?.name || own.NameU || own.Name || '', i, pages, masterMap, document);
    boards.push(page.board);
    stats.boards += 1;
    stats.shapes += page.stats.shapes;
    stats.arrows += page.stats.arrows;
    stats.containers += page.stats.containers;
    stats.rotated += page.stats.rotated;
    stats.styled += page.stats.styled;
    stats.skipped += page.stats.skipped;
  }

  return { boards, board: boards[0], stats, pages };
}
