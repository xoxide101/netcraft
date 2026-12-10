// FlowCraft Visio Studio: Zero-Dependency Real Microsoft Visio (.vsdx) Exporter
// Writes a standards-compliant Open Packaging Conventions (OPC) ZIP package readable by
// Microsoft Visio, LibreOffice Draw, Lucidchart, Draw.io, and FlowCraft's own parseVisio().

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const enc = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const { name, content } of entries) {
    const nameBytes = enc.encode(name);
    const data = typeof content === 'string' ? enc.encode(content) : content;
    const crc = crc32(data);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true);      // STORE
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);

    locals.push(lh, data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centrals.push(ch);

    offset += lh.length + data.length;
  }

  const centralSize = centrals.reduce((s, a) => s + a.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of locals) { out.set(part, pos); pos += part.length; }
  for (const part of centrals) { out.set(part, pos); pos += part.length; }
  out.set(eocd, pos);
  return out;
}

function xmlEsc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  }[c]));
}

// Convert board (or multi-board workbook) into a real .vsdx Uint8Array
export function exportVsdxBytes(boards) {
  const list = Array.isArray(boards) ? boards : [boards];
  const PPI = 96; // pixels per inch
  const entries = [];
  const pageTags = [];
  const pageRels = [];
  const contentOverrides = [];

  list.forEach((b, idx) => {
    const pNum = idx + 1;
    const items = (b.items || []).filter((it) => it && ['box', 'note', 'text', 'arrow'].includes(it.type));

    let minX = 0, minY = 0, maxX = 1056, maxY = 816;
    for (const it of items) {
      if (it.w != null && it.h != null) {
        minX = Math.min(minX, it.x - 40);
        minY = Math.min(minY, it.y - 40);
        maxX = Math.max(maxX, it.x + it.w + 40);
        maxY = Math.max(maxY, it.y + it.h + 40);
      }
    }
    const pageW = Math.max(8.5, (maxX - minX) / PPI);
    const pageH = Math.max(6, (maxY - minY) / PPI);

    const idToVsdx = new Map();
    let nextSid = 1;
    const shapesXml = [];
    const connectsXml = [];

    for (const it of items) {
      if (it.type === 'arrow') continue;
      const sid = nextSid++;
      idToVsdx.set(it.id, sid);
      const w = (it.w || 140) / PPI;
      const h = (it.h || 70) / PPI;
      const pinX = (it.x - minX) / PPI + w / 2;
      const pinY = pageH - ((it.y - minY) / PPI + h / 2);
      const angleRad = -((Number(it.angle) || 0) * Math.PI) / 180;
      const nameU = it.shape ? `Flow.${it.shape}` : (it.type === 'note' ? 'Note' : 'Rectangle');
      const fill = (it.fill && it.fill !== 'transparent' && it.fill !== 'none')
        ? it.fill
        : (it.customBg || '#FFFFFF');
      const line = it.stroke || '#2F5597';
      const label = it.label ?? it.text ?? '';

      let propsXml = '';
      if (it.data && typeof it.data === 'object' && Object.keys(it.data).length) {
        const rows = Object.entries(it.data).map(([k, v], ri) => (
          `<Row N="Prop_${ri + 1}"><Cell N="Label" V="${xmlEsc(k)}"/><Cell N="Value" V="${xmlEsc(v)}"/></Row>`
        )).join('');
        propsXml = `<Section N="Property">${rows}</Section>`;
      }

      shapesXml.push(
        `<Shape ID="${sid}" Type="Shape" NameU="${xmlEsc(nameU)}" Name="${xmlEsc(nameU)}">`
        + `<Cell N="PinX" V="${pinX.toFixed(4)}"/>`
        + `<Cell N="PinY" V="${pinY.toFixed(4)}"/>`
        + `<Cell N="Width" V="${w.toFixed(4)}"/>`
        + `<Cell N="Height" V="${h.toFixed(4)}"/>`
        + (angleRad ? `<Cell N="Angle" V="${angleRad.toFixed(5)}"/>` : '')
        + `<Cell N="FillForegnd" V="${xmlEsc(fill)}"/>`
        + `<Cell N="LineColor" V="${xmlEsc(line)}"/>`
        + (it.fill === 'transparent' ? '<Cell N="FillPattern" V="0"/>' : '')
        + propsXml
        + (label ? `<Text>${xmlEsc(label)}</Text>` : '')
        + `</Shape>`,
      );
    }

    for (const it of items) {
      if (it.type !== 'arrow') continue;
      const fromSid = it.from ? idToVsdx.get(it.from) : null;
      const toSid = it.to ? idToVsdx.get(it.to) : null;
      if (!fromSid && !toSid) continue;
      const cid = nextSid++;
      const fromItem = items.find((x) => x.id === it.from);
      const toItem = items.find((x) => x.id === it.to);
      const bx = fromItem ? ((fromItem.x + (fromItem.w || 0) / 2 - minX) / PPI) : 1;
      const by = fromItem ? (pageH - (fromItem.y + (fromItem.h || 0) / 2 - minY) / PPI) : 1;
      const ex = toItem ? ((toItem.x + (toItem.w || 0) / 2 - minX) / PPI) : bx + 1;
      const ey = toItem ? (pageH - (toItem.y + (toItem.h || 0) / 2 - minY) / PPI) : by;

      shapesXml.push(
        `<Shape ID="${cid}" Type="Shape" NameU="Dynamic connector" Name="Dynamic connector">`
        + `<Cell N="BeginX" V="${bx.toFixed(4)}"/>`
        + `<Cell N="BeginY" V="${by.toFixed(4)}"/>`
        + `<Cell N="EndX" V="${ex.toFixed(4)}"/>`
        + `<Cell N="EndY" V="${ey.toFixed(4)}"/>`
        + `<Cell N="LineColor" V="${xmlEsc(it.color || '#2F5597')}"/>`
        + (it.label ? `<Text>${xmlEsc(it.label)}</Text>` : '')
        + `</Shape>`,
      );
      if (fromSid) connectsXml.push(`<Connect FromSheet="${cid}" FromCell="BeginX" ToSheet="${fromSid}" ToCell="PinX"/>`);
      if (toSid) connectsXml.push(`<Connect FromSheet="${cid}" FromCell="EndX" ToSheet="${toSid}" ToCell="PinX"/>`);
    }

    const pageXml = `<?xml version="1.0" encoding="utf-8"?>`
      + `<PageContents xmlns="http://schemas.microsoft.com/office/visio/2012/main">`
      + `<Shapes>${shapesXml.join('')}</Shapes>`
      + (connectsXml.length ? `<Connects>${connectsXml.join('')}</Connects>` : '')
      + `</PageContents>`;

    entries.push({ name: `visio/pages/page${pNum}.xml`, content: pageXml });
    pageTags.push(
      `<Page ID="${pNum - 1}" NameU="${xmlEsc(b.name || `Page-${pNum}`)}" Name="${xmlEsc(b.name || `Page-${pNum}`)}">`
      + `<PageSheet><Cell N="PageWidth" V="${pageW.toFixed(4)}"/><Cell N="PageHeight" V="${pageH.toFixed(4)}"/></PageSheet>`
      + `<Rel r:id="rId${pNum}"/></Page>`,
    );
    pageRels.push(
      `<Relationship Id="rId${pNum}" Type="http://schemas.microsoft.com/visio/2010/relationships/page" Target="page${pNum}.xml"/>`,
    );
    contentOverrides.push(
      `<Override PartName="/visio/pages/page${pNum}.xml" ContentType="application/vnd.ms-visio.page+xml"/>`,
    );
  });

  entries.push({
    name: '[Content_Types].xml',
    content: `<?xml version="1.0" encoding="utf-8"?>`
      + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
      + `<Default Extension="xml" ContentType="application/xml"/>`
      + `<Override PartName="/visio/document.xml" ContentType="application/vnd.ms-visio.drawing.main+xml"/>`
      + `<Override PartName="/visio/pages/pages.xml" ContentType="application/vnd.ms-visio.pages+xml"/>`
      + contentOverrides.join('')
      + `</Types>`,
  });
  entries.push({
    name: '_rels/.rels',
    content: `<?xml version="1.0" encoding="utf-8"?>`
      + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + `<Relationship Id="rId1" Type="http://schemas.microsoft.com/visio/2010/relationships/document" Target="visio/document.xml"/>`
      + `</Relationships>`,
  });
  entries.push({
    name: 'visio/document.xml',
    content: `<?xml version="1.0" encoding="utf-8"?>`
      + `<VisioDocument xmlns="http://schemas.microsoft.com/office/visio/2012/main"/>`,
  });
  entries.push({
    name: 'visio/_rels/document.xml.rels',
    content: `<?xml version="1.0" encoding="utf-8"?>`
      + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + `<Relationship Id="rId1" Type="http://schemas.microsoft.com/visio/2010/relationships/pages" Target="pages/pages.xml"/>`
      + `</Relationships>`,
  });
  entries.push({
    name: 'visio/pages/pages.xml',
    content: `<?xml version="1.0" encoding="utf-8"?>`
      + `<Pages xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
      + pageTags.join('')
      + `</Pages>`,
  });
  entries.push({
    name: 'visio/pages/_rels/pages.xml.rels',
    content: `<?xml version="1.0" encoding="utf-8"?>`
      + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + pageRels.join('')
      + `</Relationships>`,
  });

  return buildZip(entries);
}
