// WBcraft — an idea board.
//
// Notes are the raw material: write them, circle them, drag them into boxes,
// link them. Everything lives in localStorage, so the board is a file in this
// browser and nothing leaves it.
//
// No build step, no dependencies: this file is the whole program, apart from
// the shared hand-drawn geometry kit vendored from libs/sketch.

import {
  round1, tiltOf, paperClip, roughRectPoints, pointsPath, arrowSketch,
} from './vendor/wasm-sketch.js?v=1';
import { startSync } from './sync.js?v=4';
import { sampleBoard } from './samples.js?v=9';
import { installCommands } from './commands.js?v=68';
import { parseVisio } from './visio.js?v=2';
import { BoardIndex } from './core/index.js?v=1';
import { DeltaHistory, captureState, applyDelta } from './core/history.js?v=4';
import { ZOOM_MIN, clampZoom } from './core/zoom.js?v=2';
import { saveToIDB, loadFromIDB } from './core/storage.js?v=1';
import {
  shapePorts, portPoint, nearestPort, nearestLinkPort, portCellIndex, portGridLayout,
  bestPortPair, routeOrthogonal, computeSnapGuides, itemRect, SPOTS,
} from './core/geometry.js?v=7';
import { SHAPE_PACKS, ALL_SHAPES, visioFlowPath, shapeLabelInsets } from './core/shapes.js?v=10';
import { badgeSvg } from './icons.js?v=1';
import { LIST_STYLES, listLines } from './core/lists.js?v=1';
import {
  normalizeRuns, runsText, runsEqual, runsToHtml, displayRuns, cleanRich, trimRuns, wrapRuns, splitRunsLines,
} from './core/rich.js?v=1';
import { alignItems, distributeItems, matchSize } from './core/arrange.js?v=1';
import { initStudioDock } from './core/studio-dock.js?v=4';
import { initProTools } from './core/protools.js?v=2';
import { initVisioStudio } from './visio-ui/visio-studio.js?v=49';

const NOTE_W = 190;
const NOTE_H = 150;
const GRID = 26; // the pin dots painted on the surface
// Working resolution: positions and sizes snap at 13 units instead of the old
// 26, so there is twice the room for fine placement without changing how big
// anything looks or how existing boards are stored. Dots stay at 26 for calm.
const BASE_RES = 2;
const SNAP = GRID / BASE_RES;
const STORE_KEY = 'flowcraft.v1';
const MAX_UNDO = 80;
const HAND_FONT = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", cursive';
const UI_FONT = '600 12px "Inter", "Segoe UI", system-ui, sans-serif';

const PALETTE = [
  { id: 'yellow', name: 'Yellow', bg: '#fff176', ink: '#2b2400' },
  { id: 'pink', name: 'Pink', bg: '#ff9eb5', ink: '#3d0c1c' },
  { id: 'blue', name: 'Blue', bg: '#90d5ff', ink: '#062640' },
  { id: 'green', name: 'Green', bg: '#9ee6b8', ink: '#0c3318' },
  { id: 'orange', name: 'Orange', bg: '#ffb87a', ink: '#3d1c00' },
  { id: 'white', name: 'White', bg: '#ffffff', ink: '#201f1e' },
  { id: 'mint', name: 'Aqua', bg: '#8be8e5', ink: '#083333' },
  { id: 'lavender', name: 'Lilac', bg: '#cbb7ff', ink: '#23164d' },
  { id: 'peach', name: 'Peach', bg: '#ffc8a2', ink: '#3d1b06' },
  { id: 'sky', name: 'Sky', bg: '#a8c7fa', ink: '#0c234a' },
  { id: 'rose', name: 'Rose', bg: '#ffadc6', ink: '#421022' },
  { id: 'lemon', name: 'Lemon', bg: '#fff59d', ink: '#332d00' },
  { id: 'sage', name: 'Lime', bg: '#c5e898', ink: '#1e3308' },
  { id: 'grey', name: 'Silver', bg: '#e8edf2', ink: '#201f1e' },
];

const INKS = [
  // Row 1: Neutrals
  { id: 'ink', name: 'Charcoal', color: '#1b1a19' },
  { id: 'slate', name: 'Slate', color: '#485460' },
  { id: 'silver', name: 'Cool Gray', color: '#8a94a6' },
  { id: 'chalk', name: 'Pure White', color: '#ffffff' },
  // Row 2: Blues
  { id: 'navy', name: 'Navy', color: '#00396b' },
  { id: 'blue', name: 'Fabric Blue', color: '#0078d4' },
  { id: 'azure', name: 'Azure', color: '#2899f5' },
  { id: 'sky', name: 'Sky Blue', color: '#56ccf2' },
  // Row 3: Teals & Cyans
  { id: 'deepteal', name: 'Deep Teal', color: '#005b70' },
  { id: 'teal', name: 'Teal', color: '#00b7c3' },
  { id: 'aqua', name: 'Aqua', color: '#2ce6ce' },
  { id: 'mintink', name: 'Mint', color: '#6ee7b7' },
  // Row 4: Greens
  { id: 'forest', name: 'Forest', color: '#0b6a0b' },
  { id: 'green', name: 'Emerald', color: '#107c10' },
  { id: 'leaf', name: 'Leaf Green', color: '#2ecc71' },
  { id: 'lime', name: 'Lime', color: '#84cc16' },
  // Row 5: Yellows & Golds
  { id: 'sun', name: 'Sun Yellow', color: '#ffd60a' },
  { id: 'gold', name: 'Gold', color: '#f59e0b' },
  { id: 'amber', name: 'Amber', color: '#ff8c00' },
  { id: 'orange', name: 'Tangerine', color: '#f7630c' },
  // Row 6: Reds & Corals
  { id: 'crimson', name: 'Deep Red', color: '#a4262c' },
  { id: 'red', name: 'Crimson', color: '#e81123' },
  { id: 'coral', name: 'Coral', color: '#ff5252' },
  { id: 'salmon', name: 'Salmon', color: '#ff8a80' },
  // Row 7: Pinks & Magentas
  { id: 'berry', name: 'Berry', color: '#9b1c5d' },
  { id: 'magenta', name: 'Magenta', color: '#e3008c' },
  { id: 'hotpink', name: 'Hot Pink', color: '#ff4da6' },
  { id: 'rose', name: 'Rose Pink', color: '#ff9ec7' },
  // Row 8: Purples & Earth
  { id: 'indigo', name: 'Indigo', color: '#4f46e5' },
  { id: 'violet', name: 'Violet', color: '#8764b8' },
  { id: 'lavender', name: 'Lavender', color: '#b794f4' },
  { id: 'espresso', name: 'Espresso', color: '#6b3e26' },
];

const PENS = {
  pen: { name: 'Pen', width: 3, opacity: 1 },
  marker: { name: 'Marker', width: 6, opacity: 0.85 },
  finetip: { name: 'Fine tip', width: 1.5, opacity: 1 },
  highlighter: { name: 'Highlighter', width: 20, opacity: 0.28 },
};

// Sheets are objects: an id, a name and a kind. The kind decides where the
// paper sits (under tracing, clear film over it) and how marks are placed; the
// id is what an item's `layer` names. The three original ids are kept, so old
// boards load unchanged.
const DEFAULT_SHEETS = () => [
  { id: 'base', name: 'Board', kind: 'board' },
  { id: 'tracing', name: 'Tracing paper', kind: 'tracing', shown: false },
  { id: 'film', name: 'Clear film', kind: 'film', shown: false },
];
const SHEET_KINDS = new Set(['board', 'tracing', 'film']);
const sheetOf = (b, id) => (b?.sheets || []).find((s) => s.id === id) || null;

function normaliseSheets(raw, overlay) {
  const legacy = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  if (!legacy) {
    const list = Array.isArray(raw) ? raw : [];
    const out = [];
    const seen = new Set();
    for (const s of list) {
      if (!s || typeof s !== 'object') continue;
      const kind = SHEET_KINDS.has(s.kind) ? s.kind : 'tracing';
      const id = kind === 'board' ? 'base' : (typeof s.id === 'string' && s.id ? s.id : uid());
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        name: typeof s.name === 'string' && s.name.trim() ? s.name.slice(0, 40) : (kind === 'board' ? 'Board' : 'Sheet'),
        kind,
        ...(kind === 'board' ? {} : { shown: Boolean(s.shown), side: s.side === 'back' ? 'back' : 'front' }),
      });
    }
    if (out.length) {
      if (!out.some((s) => s.kind === 'board')) out.unshift(DEFAULT_SHEETS()[0]);
      return out;
    }
  }
  return DEFAULT_SHEETS().map((s) => (
    s.kind === 'board' ? s : { ...s, shown: Boolean(legacy?.[s.id]?.shown ?? overlay === s.id) }
  ));
}

function sheetName(id) {
  const b = board();
  return sheetOf(b, id)?.name || 'sheet';
}
const SURFACES = {
  white: { name: 'White board', bg: '#f7f4ed' },
  black: { name: 'Black board', bg: '#15171b' },
};

const palette = (id) => PALETTE.find((p) => p.id === id) || PALETTE[0];
const $ = (sel) => document.querySelector(sel);

const stage = $('#stage');
const world = $('#world');
const boxesLayer = $('#boxes');
const notesLayer = $('#notes');
const textsLayer = $('#texts');
const shapesSvg = $('#shapes');
const inkSvg = $('#ink');
const linksSvg = $('#links');
const previewSvg = $('#preview');
const marqueeEl = $('#marquee');
const statusEl = $('#status');
const tabsEl = $('#board-tabs');
const imagesLayer = $('#images');
const worldSheets = $('#world-sheets');
// Every sheet is a world of its own: one group holding its paper tint and its
// layers. The board's own work is the base world, which never moves.
const baseWorld = {
  images: imagesLayer,
  shapes: shapesSvg,
  boxes: boxesLayer,
  notes: notesLayer,
  texts: textsLayer,
  ink: inkSvg,
  links: linksSvg,
};
const sheetWorlds = new Map();

function sheetWorld(layer) {
  if (layer === 'base') return baseWorld;
  const cached = sheetWorlds.get(layer);
  if (cached) return cached;
  const sheet = sheetOf(board(), layer);
  const group = document.createElement('div');
  group.className = `sheet-world kind-${sheet?.kind || 'tracing'}`;
  group.dataset.sheet = layer;
  const tint = document.createElement('div');
  tint.className = 'sheet-tint';
  group.appendChild(tint);
  const part = (tag, cls) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (tag === 'svg') {
      el.setAttribute('aria-hidden', 'true');
      el.setAttribute('width', '1');
      el.setAttribute('height', '1');
    }
    group.appendChild(el);
    return el;
  };
  const world = {
    group,
    tint,
    images: part('div', 'sw-images'),
    shapes: part('svg', 'sw-shapes'),
    boxes: part('div', 'sw-boxes'),
    notes: part('div', 'sw-notes'),
    texts: part('div', 'sw-texts'),
    ink: part('svg', 'sw-ink'),
    links: part('svg', 'sw-links'),
  };
  worldSheets.insertBefore(group, $('#preview'));
  sheetWorlds.set(layer, world);
  return world;
}

// Groups follow the sheet list: created for new sheets, hidden with their sheet
// and dropped when the board no longer has them.
function syncSheetWorlds(b) {
  const live = new Set(b.sheets.map((s) => s.id));
  for (const group of [...worldSheets.children]) {
    const id = group.dataset ? group.dataset.sheet : '';
    if (!id) continue;
    if (!live.has(id)) {
      group.remove();
      sheetWorlds.delete(id);
    }
  }
  for (const sheet of b.sheets) {
    if (sheet.kind === 'board') {
      world.style.opacity = sheet.opacity != null ? String(sheet.opacity) : '';
      continue;
    }
    const group = sheetWorld(sheet.id).group;
    worldSheets.insertBefore(group, $('#preview'));
    group.hidden = !sheet.shown;
    group.style.opacity = sheet.opacity != null ? String(sheet.opacity) : '';
  }
}
const surfaceSelect = $('#surface-select');
const sheetTabsEl = $('#sheet-tabs');
const penPop = $('#pen-pop');
const inksEl = $('#inks');
const colorPop = $('#color-pop');
const colorBtn = $('#color-btn');
const colorDot = $('#color-dot');
const colorName = $('#color-name');
const imageInput = $('#image-input');
const shapeImageInput = $('#shape-image-input');
const shapeFillRow = $('#shape-fill-row');
const shapeFillThumb = $('#shape-fill-thumb');
const shapeFillNote = $('#shape-fill-note');
const shapeFillFit = $('#shape-fill-fit');
const shapeFillChoose = $('#shape-fill-choose');
const shapeFillClear = $('#shape-fill-clear');
const boardInput = $('#board-input');
const colorsEl = $('#colors');
const rulePop = $('#rule-pop');
const ruleInksEl = $('#rule-inks');
const editDialog = $('#edit-dialog');
const editForm = $('#edit-form');
const editText = $('#edit-text');
const editWhat = $('#edit-what');
const rteSize = $('#rte-size');
const rteList = $('#rte-list');
const rteListWrap = $('#rte-list-wrap');
const editRich = $('#edit-rich');
const rteInks = $('#rte-inks');
const inlineRte = $('#inline-rte');
const inlineInks = $('#inline-inks');
const dumpDialog = $('#dump-dialog');
const dumpText = $('#dump-text');
const helpDialog = $('#help-dialog');
const menuEl = $('#menu');

// ------------------------------------------------------------------- state

let state;
const history = new DeltaHistory(MAX_UNDO);
const boardIndex = new BoardIndex();
let tool = 'select';
let noteColor = 'yellow';
let selection = new Set();
let drag = null;
let marquee = null;
let linking = null;
let editState = null;
let spaceDown = false;
let penType = 'pen';
let inkColor = 'ink';
let activeColor = '#1b1a19';
let brushSize = 3;
let brushOpacity = 1;
let lasso = null;
let proTools = null;
let visioStudio = null;
let ruleStyle = 'straight';
let ruleInk = '#23262d';
let ruleWidth = 2.6;
let ruleDraft = null;
let editTarget = null;
let dialogFill = null;
let dialogFillDirty = false;
let shapeImageOwner = null;
let inlineEdit = null;
// The last press on a tile label, to tell a click from a drag.
let tapStart = null;
let clipboard = [];

const SVG_NS = 'http://www.w3.org/2000/svg';
const noteEls = new Map();
const boxEls = new Map();
const shapeEls = new Map();
const linkEls = new Map();
// The lines of every link at the last draw, so a crossing can be found and one
// line can hop over the other.
let linkSegCache = new Map();
const inkEls = new Map();
const textEls = new Map();
const imageEls = new Map();

function board() {
  return state.boards[state.active];
}

const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const centre = (it) => ({ x: it.x + (it.w || 0) / 2, y: it.y + (it.h || 0) / 2 });
const itemById = (id) => boardIndex.get(board(), id);

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// ------------------------------------------------------------------ storage

function normaliseBoard(raw) {
  const b = raw || {};
  const sheets = normaliseSheets(b.sheets, b.overlay);
  const items = Array.isArray(b.items)
    ? b.items
      .filter((it) => it && it.type && (it.type !== 'image' || typeof it.src === 'string'))
      .map((it) => (sheets.some((s) => s.id === it.layer) ? it : { ...it, layer: undefined }))
    : [];
  // A blank board opens with the paper and film off. Boards with content keep
  // whatever layer switches their maker chose.
  if (!items.length) for (const sheet of sheets) if (sheet.kind !== 'board') sheet.shown = false;
  return {
    id: b.id || uid(),
    name: typeof b.name === 'string' && b.name.trim() ? b.name : 'Untitled board',
    surface: SURFACES[b.surface] ? b.surface : 'white',
    view: {
      x: Number(b.view?.x) || 0,
      y: Number(b.view?.y) || 0,
      scale: clampZoom(b.view?.scale, 1),
      fitted: Boolean(b.view?.fitted),
    },
    sheet: sheets.some((s) => s.id === b.sheet) ? b.sheet : 'base',
    sheets,
    items,
  };
}

let pendingRemote = null;

// A document arrives from the shared server: keep this browser's zoom/pan and
// the sheet it is drawing on, take the content.
function applyRemoteState(remote) {
  if (document.activeElement?.isContentEditable) {
    pendingRemote = remote;
    return;
  }
  const activeId = board()?.id;
  const local = new Map(state.boards.map((b) => [b.id, b]));
  const boards = (Array.isArray(remote.boards) ? remote.boards : []).map((raw) => {
    const b = normaliseBoard(raw);
    const mine = local.get(b.id);
    if (mine) {
      b.view = mine.view;
      b.sheet = mine.sheet || 'base';
    }
    return b;
  });
  if (!boards.length) return;
  state.boards = boards;
  const at = boards.findIndex((b) => b.id === activeId);
  state.active = at >= 0 ? at : clamp(state.active, 0, boards.length - 1);
  // Keep the selection across a pull if the items are still there, so a step
  // taken with the keyboard or a menu leaves the same things selected.
  const alive = new Set((board()?.items || []).map((it) => it.id));
  selection = new Set([...selection].filter((id) => alive.has(id)));
  render();
  writeNow();
}

window.addEventListener('focusout', () => {
  if (!pendingRemote) return;
  const remote = pendingRemote;
  pendingRemote = null;
  setTimeout(() => applyRemoteState(remote), 0);
});

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && Array.isArray(data.boards) && data.boards.length) {
        const boards = data.boards.map(normaliseBoard);
        return { boards, active: clamp(Number(data.active) || 0, 0, boards.length - 1) };
      }
    }
  } catch (err) {
    console.warn('WBcraft: could not read the saved boards', err);
  }
  return seed();
}

function seed() {
  // NetCraft starts on an empty board: the map is the point, and the panel adds
  // the devices. The sticky notes FlowCraft used to seed are gone.
  const b = normaliseBoard({ name: 'First board', surface: 'white', view: { x: 90, y: 130, scale: 1 } });
  b.items = [];
  return { boards: [b], active: 0 };
}

let saveTimer = 0;
let sync = null;

function save() {
  history.finalize((id) => state.boards.find((x) => x.id === id));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeNow, 180);
  if (sync) sync.markDirty();
}

function writeNow() {
  clearTimeout(saveTimer);
  saveToIDB(state.boards, state.active).catch(() => {});
  try {
    const serialized = JSON.stringify({ boards: state.boards, active: state.active });
    // Avoid blowing past localStorage's ~5 MB cap when large images/diagrams live in IndexedDB
    if (serialized.length < 3_500_000) {
      localStorage.setItem(STORE_KEY, serialized);
    }
  } catch (err) {
    console.warn('FlowCraft: localStorage fallback full (saved in IndexedDB)', err);
  }
}

// -------------------------------------------------------------------- undo

function snapshot() {
  return captureState(board().items);
}

// `made` is a board this step created (a torn-off sheet). Undo removes it and
// redo puts it back, so the board list follows the same history as the items.
function pushUndo(snap, made, sheet, label, rename) {
  const getB = (id) => state.boards.find((x) => x.id === id);
  history.finalize(getB);
  const pre = snap && snap.map ? snap : (typeof snap === 'string' ? captureState(JSON.parse(snap)) : snapshot());
  history.push(board().id, pre, made, sheet, label, rename);
  refreshHistory();
}

function undo() {
  const getB = (id) => state.boards.find((x) => x.id === id);
  const entry = history.popUndo(getB);
  if (!entry) return setStatus('Nothing left to undo.');
  const b = getB(entry.boardId);
  if (!b) return;
  if (entry.made) {
    const gone = JSON.parse(entry.made);
    state.boards = state.boards.filter((x) => x.id !== gone.id);
    state.active = Math.max(0, state.boards.findIndex((x) => x.id === b.id));
  }
  const { items, affected } = applyDelta(b.items, entry.delta, 'undo');
  b.items = items;
  // A sheet close is one step like any other: the sheet definition comes back
  // with the objects the delta restored. A reopen goes the other way.
  if (entry.sheet && entry.sheet.sheet) {
    const sh = entry.sheet.sheet;
    if (entry.sheet.opened) {
      b.sheets = (b.sheets || []).filter((s) => s.id !== sh.id);
      if (b.sheet === sh.id) b.sheet = 'base';
    } else if (!(b.sheets || []).some((s) => s.id === sh.id)) {
      b.sheets.push(sh);
    }
  }
  if (entry.rename && entry.rename.from) b.name = entry.rename.from;
  boardIndex.invalidate();
  // Only rebuild DOM for items actually touched by this undo step!
  for (const id of affected) forgetItem(id);
  selection.clear();
  save();
  render();
  refreshHistory();
  // Listeners such as the section plate follow a step that has no item change.
  document.dispatchEvent(new CustomEvent('wbcraft:change', { detail: { command: 'undo' } }));
  setStatus(entry.sheet && entry.sheet.sheet
    ? (entry.sheet.opened
      ? `Undone. “${entry.sheet.sheet.name}” is closed again.`
      : `Undone. The sheet “${entry.sheet.sheet.name}” is back.`)
    : (entry.rename ? `Undone. The section is “${b.name}” again.` : 'Undone.'));
}

function redo() {
  const getB = (id) => state.boards.find((x) => x.id === id);
  const entry = history.popRedo(getB);
  if (!entry) return setStatus('Nothing to redo.');
  const b = getB(entry.boardId);
  if (!b) return;
  if (entry.made) {
    const back = JSON.parse(entry.made);
    if (!state.boards.some((x) => x.id === back.id)) state.boards.push(back);
    state.active = state.boards.findIndex((x) => x.id === back.id);
  }
  const { items, affected } = applyDelta(b.items, entry.delta, 'redo');
  b.items = items;
  if (entry.sheet && entry.sheet.sheet) {
    const sh = entry.sheet.sheet;
    if (entry.sheet.opened) {
      if (!(b.sheets || []).some((s) => s.id === sh.id)) b.sheets.push(sh);
    } else {
      b.sheets = (b.sheets || []).filter((s) => s.id !== sh.id);
      if (b.sheet === sh.id) b.sheet = 'base';
    }
  }
  if (entry.rename && entry.rename.to) b.name = entry.rename.to;
  boardIndex.invalidate();
  for (const id of affected) forgetItem(id);
  selection.clear();
  save();
  render();
  refreshHistory();
  document.dispatchEvent(new CustomEvent('wbcraft:change', { detail: { command: 'redo' } }));
  setStatus(entry.sheet && entry.sheet.sheet
    ? (entry.sheet.opened
      ? `Redone. “${entry.sheet.sheet.name}” is open again.`
      : `Redone. Closed “${entry.sheet.sheet.name}” again.`)
    : 'Redone.');
}

function refreshHistory() {
  const undoBtn = $('#undo');
  const redoBtn = $('#redo');
  if (undoBtn) {
    undoBtn.disabled = !history.canUndo;
    const name = history.canUndo ? history.undoLabel : '';
    const tip = name ? `Undo · ${name}` : 'Undo (Ctrl/Cmd+Z)';
    undoBtn.title = tip;
    undoBtn.dataset.tip = tip;
    undoBtn.setAttribute('aria-label', tip);
  }
  if (redoBtn) {
    redoBtn.disabled = !history.canRedo;
    const name = history.canRedo ? history.redoLabel : '';
    const tip = name ? `Redo · ${name}` : 'Redo (Ctrl/Cmd+Shift+Z)';
    redoBtn.title = tip;
    redoBtn.dataset.tip = tip;
    redoBtn.setAttribute('aria-label', tip);
  }
}

// ---------------------------------------------------------------- geometry

function toWorld(e) {
  const r = stage.getBoundingClientRect();
  const v = board().view;
  return { x: (e.clientX - r.left - v.x) / v.scale, y: (e.clientY - r.top - v.y) / v.scale };
}

function edgePoint(it, toward) {
  if (!it || it.w == null) return toward;
  const c = centre(it);
  // Work in the shape's unrotated frame, then rotate the edge point back.
  const angle = ((Number(it.angle) || 0) * Math.PI) / 180;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const rx = toward.x - c.x;
  const ry = toward.y - c.y;
  const dx = rx * ca + ry * sa;
  const dy = -rx * sa + ry * ca;
  if (!dx && !dy) return c;
  const back = (x, y) => ({
    x: c.x + (x - c.x) * ca - (y - c.y) * sa,
    y: c.y + (x - c.x) * sa + (y - c.y) * ca,
  });
  // A shape's outline is not its bounding box: an arrow should leave a diamond
  // at its slanted edge and a circle at its rim, not at the box corner.
  if (it.shape === 'decision' || it.shape === 'hexagon') {
    const s = 1 / (Math.abs(dx) / (it.w / 2) + Math.abs(dy) / (it.h / 2));
    return back(c.x + dx * s, c.y + dy * s);
  }
  if (it.shape === 'circle' || it.shape === 'cloud' || it.shape === 'terminator') {
    const s = 1 / Math.hypot(dx / (it.w / 2), dy / (it.h / 2));
    return back(c.x + dx * s, c.y + dy * s);
  }
  const sx = dx ? it.w / 2 / Math.abs(dx) : Infinity;
  const sy = dy ? it.h / 2 / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return back(c.x + dx * s, c.y + dy * s);
}

// A link's look lives on the item: old arrows without these fields keep the
// hand-drawn curve with one arrowhead.
function arrowStyle(it) {
  return {
    line: ['straight', 'routed', 'orthogonal'].includes(it.line) ? it.line : 'curve',
    ends: ['none', 'one', 'both', 'dot'].includes(it.ends) ? it.ends : 'one',
    // "none" is a real style: the connection exists (it still selects, takes a
    // label and moves with its items) but nothing is drawn for the line itself.
    dash: ['solid', 'dashed', 'dotted', 'none'].includes(it.dash) ? it.dash : 'solid',
    width: Math.max(1, Math.min(12, Number(it.width) || 2.4)),
    color: it.color || '#8a5a2b',
    labelSize: Math.max(6, Math.min(72, Number(it.labelSize) || 11)),
  };
}

function arrowDashArray(dash) {
  return dash === 'dashed' ? '11 7' : dash === 'dotted' ? '2 6' : '';
}

// A connector without strokes, heads or dot: only its label (a symbol, a word)
// shows where the two things meet.
function arrowHidden(style) {
  return style.dash === 'none';
}

function arrowShape(it, ends) {
  const style = arrowStyle(it);
  const length = Math.hypot(ends.p2.x - ends.p1.x, ends.p2.y - ends.p1.y) || 1;
  const head = Math.min(15, 8 + length * 0.06);
  let curve;
  let control;
  let mid;
  // The corner points of a straight run, kept so a crossing can become a hop.
  let linePoints = null;
  if (style.line === 'routed' || style.line === 'orthogonal') {
    // Keep Visio's waypoints when they exist; otherwise use the port-aware
    // orthogonal router that exits perpendicular to glue ports and avoids shapes.
    const route = style.line === 'routed' && ends.route?.length
      ? ends.route
      : style.line === 'orthogonal'
        ? routeOrthogonal(ends.p1, ends.p2, ends.fromRect, ends.toRect, 22, ends.obstacles)
        : [];
    const points = [ends.p1, ...route, ends.p2].filter((p, i, all) => (
      i === 0 || Math.hypot(p.x - all[i - 1].x, p.y - all[i - 1].y) > 0.5
    ));
    if (points.length < 2) points.push(ends.p2);
    linePoints = points;
    curve = points.map((p, i) => `${i ? 'L' : 'M'}${round1(p.x)} ${round1(p.y)}`).join(' ');
    control = points[Math.max(0, points.length - 2)];
    // True geometric midpoint along polyline segments for connector labels
    let totalLen = 0;
    const segs = [];
    for (let i = 1; i < points.length; i += 1) {
      const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      segs.push([points[i - 1], points[i], len]);
      totalLen += len;
    }
    let half = totalLen / 2;
    mid = points[0];
    for (const [a, b, len] of segs) {
      if (half <= len || len === 0) {
        const t = len > 0 ? half / len : 0;
        mid = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        break;
      }
      half -= len;
    }
  } else if (style.line === 'straight') {
    control = { x: (ends.p1.x + ends.p2.x) / 2, y: (ends.p1.y + ends.p2.y) / 2 };
    mid = control;
    linePoints = [ends.p1, ends.p2];
    curve = `M${round1(ends.p1.x)} ${round1(ends.p1.y)} L${round1(ends.p2.x)} ${round1(ends.p2.y)}`;
  } else {
    const sketch = arrowSketch(ends.p1, ends.p2, it.id);
    curve = sketch.curve;
    control = sketch.control;
    mid = {
      x: 0.25 * ends.p1.x + 0.5 * control.x + 0.25 * ends.p2.x,
      y: 0.25 * ends.p1.y + 0.5 * control.y + 0.25 * ends.p2.y,
    };
  }
  const headAt = (from, to) => {
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const h1 = [to.x - head * Math.cos(angle - 0.5), to.y - head * Math.sin(angle - 0.5)];
    const h2 = [to.x - head * Math.cos(angle + 0.5), to.y - head * Math.sin(angle + 0.5)];
    return `M${round1(h1[0])} ${round1(h1[1])} L${round1(to.x)} ${round1(to.y)} L${round1(h2[0])} ${round1(h2[1])}`;
  };
  const hidden = arrowHidden(style);
  let heads = '';
  if (!hidden && (style.ends === 'one' || style.ends === 'both')) heads = headAt(control, ends.p2);
  if (!hidden && style.ends === 'both') heads += ` ${headAt(control, ends.p1)}`;
  return {
    ...style,
    hidden,
    curve,
    heads,
    mid,
    points: linePoints,
    dot: !hidden && style.ends === 'dot'
      ? { x: ends.p2.x, y: ends.p2.y, r: Math.max(2.5, head * 0.32) }
      : null,
    dashArray: arrowDashArray(style.dash),
  };
}

// ------------------------------------------------- links that cross
// Two links that cross must read as separate wires that pass, not as a join.
// One line takes a small upside-down U over the other at the crossing.
const HOP_R = 6;

function lineSegments(points) {
  const out = [];
  for (let i = 1; i < points.length; i += 1) {
    out.push({ a: points[i - 1], b: points[i], i: i - 1 });
  }
  return out;
}

// The crossing point of two lines, or null when they run apart or only touch at
// an end. t and u are the places along each line, from 0 to 1.
function segCross(a, b, c, d) {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 0.0001) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  if (t < 0.06 || t > 0.94 || u < 0.06 || u > 0.94) return null;
  return { x: a.x + rx * t, y: a.y + ry * t, t };
}

// The hops on one line against the lines of every other link.
function hopsFor(id, look, layer) {
  if (!look.points || look.points.length < 2) return [];
  const mine = lineSegments(look.points);
  const out = [];
  for (const [otherId, entry] of linkSegCache) {
    if (otherId === id || entry.layer !== layer) continue;
    for (const s of mine) {
      for (const o of entry.segs) {
        const x = segCross(s.a, s.b, o.a, o.b);
        if (!x) continue;
        // A flat run hops over anything that is not flat. So each crossing has
        // one bump, never two, and the U always stands on a level line.
        const mineLevel = Math.abs(s.b.y - s.a.y) < 1;
        const theirLevel = Math.abs(o.b.y - o.a.y) < 1;
        if (!mineLevel || theirLevel) continue;
        out.push({ seg: s.i, x: x.x, y: x.y, t: x.t });
      }
    }
  }
  // Two crossings on one spot are one hop.
  out.sort((p, q) => (p.seg - q.seg) || (p.t - q.t));
  const kept = [];
  for (const h of out) {
    const near = kept.some((k) => k.seg === h.seg && Math.abs(k.t - h.t) < 0.05);
    if (!near) kept.push(h);
  }
  return kept;
}

// Draw a cornered line, with a bump at every hop. The bump points up.
function polylineWithHops(points, hops) {
  let d = `M${round1(points[0].x)} ${round1(points[0].y)}`;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const on = hops.filter((h) => h.seg === i - 1);
    if (on.length) {
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      // The normal that faces up, so the U hangs over the line below it.
      let nx = -uy;
      let ny = ux;
      if (ny > 0) { nx = -nx; ny = -ny; }
      for (const h of on) {
        const r = Math.min(HOP_R, len / 3);
        d += ` L${round1(h.x - ux * r)} ${round1(h.y - uy * r)}`;
        d += ` Q${round1(h.x + nx * r * 2)} ${round1(h.y + ny * r * 2)}`
          + ` ${round1(h.x + ux * r)} ${round1(h.y + uy * r)}`;
      }
    }
    d += ` L${round1(b.x)} ${round1(b.y)}`;
  }
  return d;
}

// A corner port leaves along the side that faces the other end, so an
// eight-point snap still gives a clean, straight exit.
function aimCorner(port, other) {
  if (!port || !port.corner || !other) return port;
  const dx = other.x - port.x;
  const dy = other.y - port.y;
  return Math.abs(dx) >= Math.abs(dy)
    ? { ...port, nx: Math.sign(dx) || 1, ny: 0 }
    : { ...port, nx: 0, ny: Math.sign(dy) || 1 };
}

// A port square sits inside the object. The line leaves it toward the other end
// and passes out through that edge, so the route stays clean and short.
function aimCell(port, it, other) {
  if (!port || !port.cell || !it || !other) return port;
  const r = itemRect(it);
  if (!r) return port;
  const dx = other.x - port.x;
  const dy = other.y - port.y;
  const horiz = Math.abs(dx) >= Math.abs(dy);
  const nx = horiz ? (Math.sign(dx) || 1) : 0;
  const ny = horiz ? 0 : (Math.sign(dy) || 1);
  let out;
  if (nx > 0) out = r.x + r.w - port.x;
  else if (nx < 0) out = port.x - r.x;
  else if (ny > 0) out = r.y + r.h - port.y;
  else out = port.y - r.y;
  return { ...port, nx, ny, stub: Math.max(10, out + 14) };
}

function arrowEnds(a) {
  const from = a.from ? itemById(a.from) : null;
  const to = a.to ? itemById(a.to) : null;
  // A point can be free, or bound to an object: a cable point the line must
  // pass. A bound point takes its place from the object, so it follows it.
  const route = Array.isArray(a.points)
    ? a.points
      .map((p) => {
        if (!p) return null;
        const bound = p.obj ? itemById(p.obj) : null;
        if (bound) return centre(bound);
        return Number.isFinite(p?.x) && Number.isFinite(p?.y) ? { x: p.x, y: p.y } : null;
      })
      .filter(Boolean)
    : [];
  if (from && to) {
    const fromRect = itemRect(from);
    const toRect = itemRect(to);
    const autoPorts = (!a.fromPort && !a.toPort && a.line === 'orthogonal' && !route.length)
      ? bestPortPair(from, to)
      : null;
    const p1raw = (a.fromPort && portPoint(from, a.fromPort))
      || autoPorts?.p1
      || edgePoint(from, route[0] || centre(to));
    const p2raw = (a.toPort && portPoint(to, a.toPort))
      || autoPorts?.p2
      || edgePoint(to, route.at(-1) || centre(from));
    const p1 = aimCell(aimCorner(p1raw, p2raw), from, p2raw);
    const p2 = aimCell(aimCorner(p2raw, p1raw), to, p1raw);
    const obstacles = (a.line === 'orthogonal' && !route.length)
      ? board().items
        .filter((it) => it && it.id !== a.from && it.id !== a.to && !it.container && !it.material
          && (it.type === 'note' || it.type === 'box') && it.w != null && it.h != null
          && layerOf(it) === layerOf(a))
        .map(itemRect)
      : null;
    return { p1, p2, route, fromRect, toRect, obstacles };
  }
  if (from) {
    const target = route.at(-1) || { x: a.x2, y: a.y2 };
    const p1 = aimCell(aimCorner((a.fromPort && portPoint(from, a.fromPort)) || edgePoint(from, target), target), from, target);
    return { p1, p2: target, route, fromRect: itemRect(from), toRect: null };
  }
  if (Number.isFinite(a.x1) && Number.isFinite(a.y1)) {
    return { p1: { x: a.x1, y: a.y1 }, p2: { x: a.x2, y: a.y2 }, route, fromRect: null, toRect: null };
  }
  return null;
}

function contentBounds(only = null, includeHidden = false) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (x, y) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  for (const it of board().items) {
    if (only && !only.has(it.id)) continue;
    if (!includeHidden && !sheetShown(layerOf(it))) continue;
    if (it.type === 'note' || it.type === 'box' || it.type === 'text' || it.type === 'image' || it.type === 'trace') {
      if (it.type === 'box' && Number(it.angle)) {
        const angle = (Number(it.angle) * Math.PI) / 180;
        const cx = it.x + it.w / 2;
        const cy = it.y + it.h / 2;
        for (const [dx, dy] of [[-it.w / 2, -it.h / 2], [it.w / 2, -it.h / 2], [it.w / 2, it.h / 2], [-it.w / 2, it.h / 2]]) {
          grow(cx + dx * Math.cos(angle) - dy * Math.sin(angle), cy + dx * Math.sin(angle) + dy * Math.cos(angle));
        }
      } else {
        grow(it.x, it.y);
        grow(it.x + it.w, it.y + it.h);
      }
    } else if (it.type === 'stroke') {
      for (const [x, y] of it.points) grow(x, y);
    } else if (it.type === 'arrow') {
      const ends = arrowEnds(it);
      if (ends) {
        grow(ends.p1.x, ends.p1.y);
        grow(ends.p2.x, ends.p2.y);
        for (const p of ends.route) grow(p.x, p.y);
      }
    }
  }
  if (minX === Infinity) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

// The box one sheet's own writing covers, so a snapshot can frame just that.
function layerBounds(layer) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (x, y) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  let found = false;
  for (const it of board().items) {
    if (layerOf(it) !== layer) continue;
    found = true;
    if (it.type === 'note' || it.type === 'box' || it.type === 'text' || it.type === 'image' || it.type === 'trace') {
      if (it.type === 'box' && Number(it.angle)) {
        const angle = (Number(it.angle) * Math.PI) / 180;
        const cx = it.x + it.w / 2;
        const cy = it.y + it.h / 2;
        for (const [dx, dy] of [[-it.w / 2, -it.h / 2], [it.w / 2, -it.h / 2], [it.w / 2, it.h / 2], [-it.w / 2, it.h / 2]]) {
          grow(cx + dx * Math.cos(angle) - dy * Math.sin(angle), cy + dx * Math.sin(angle) + dy * Math.cos(angle));
        }
      } else {
        grow(it.x, it.y);
        grow(it.x + it.w, it.y + it.h);
      }
    } else if (it.type === 'stroke') {
      for (const [x, y] of it.points) grow(x, y);
    }
  }
  if (!found || minX === Infinity) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const crosses = yi > point.y !== yj > point.y
      && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi || 1e-9) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

// ------------------------------------------------------- the hand-made look

function boxStroke(surface) {
  if (surface === 'black') return 'rgba(235, 230, 218, 0.6)';
  if (surface === 'cork') return 'rgba(58, 36, 10, 0.62)';
  return 'rgba(58, 50, 34, 0.58)';
}

// ------------------------------------------------------------------ render

// Moving the view is one transform on #world: no item is touched, no layout,
// no repaint of the surface.
function applyView() {
  const b = board();
  if (!b) return;
  document.body.dataset.surface = b.surface;
  // Use 2D translate + scale (not translate3d) so browsers re-rasterize crisp vectors & text at high zoom
  world.style.transform = `translate(${b.view.x}px, ${b.view.y}px) scale(${b.view.scale})`;
  worldSheets.style.transform = world.style.transform;
  drawFitMargin();
  // The zoom, in the bottom bar, with the key that fits the map again.
  const zoomChip = $('#zoom-status');
  if (zoomChip) {
    const pct = (b.view.scale || 1) * 100;
    const txt = `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}% · F to fit`;
    if (zoomChip.textContent !== txt) zoomChip.textContent = txt;
    // One readout, and a press on it gives the plain 100% back.
    if (!zoomChip.dataset.wired) {
      zoomChip.dataset.wired = '1';
      zoomChip.title = 'The zoom of this board. Press to go back to 100%.';
      const resetZoom = () => {
        const bb = board();
        if (!bb) return;
        // Keep the middle of the screen on the same point of the map.
        const r = stage.getBoundingClientRect();
        const cx = r.width / 2;
        const cy = r.height / 2;
        const was = bb.view.scale || 1;
        const wx = (cx - bb.view.x) / was;
        const wy = (cy - bb.view.y) / was;
        bb.view.scale = 1;
        bb.view.x = Math.round(cx - wx);
        bb.view.y = Math.round(cy - wy);
        render();
        save();
        setStatus('Zoom back to 100%. The middle of the screen did not move.');
      };
      zoomChip.addEventListener('click', resetZoom);
      zoomChip.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        resetZoom();
      });
    }
  }
  // Adaptive multi-scale drafting grid: subdivides smoothly as you zoom in & keeps pin dots razor-sharp
  const pinPat = document.getElementById('pin-dots');
  if (pinPat) {
    const sc = b.view.scale || 1;
    const step = sc >= 3.2 ? 6.5 : sc >= 1.6 ? 13 : sc >= 0.45 ? 26 : 52;
    const dotR = Math.max(0.18, Math.min(2.6, 1.15 / sc));
    pinPat.setAttribute('width', String(step));
    pinPat.setAttribute('height', String(step));
    const dot = pinPat.firstElementChild;
    if (dot) {
      dot.setAttribute('cx', String(dotR));
      dot.setAttribute('cy', String(dotR));
      dot.setAttribute('r', dotR.toFixed(3));
    }
  }
  surfaceSelect.value = b.surface;
  const layer = activeLayer();
  document.body.dataset.sheet = layer;
  renderSheetTabs(b);
  syncSheetWorlds(b);
  for (const btn of document.querySelectorAll('.sheet-eye')) {
    btn.setAttribute('aria-pressed', String(Boolean(sheetOf(b, btn.dataset.sheet)?.shown)));
  }
  const detachBtn = $('#sheet-detach');
  if (detachBtn) {
    detachBtn.disabled = layer === 'base' || !b.items.some((it) => layerOf(it) === layer);
  }
  const sheetItems = b.items.filter((it) => layerOf(it) === layer).length;
  const commitBtn = $('#sheet-commit');
  if (commitBtn) commitBtn.disabled = layer === 'base' || !sheetItems;
  const snapBtn = $('#sheet-snapshot');
  if (snapBtn) {
    const sources = layer === 'tracing' ? ['base'] : layer === 'film' ? ['base', 'tracing'] : [];
    snapBtn.disabled = !sources.some((id) => b.items.some((it) => layerOf(it) === id));
  }
  if (visioStudio) visioStudio.syncView();
}

function render() {
  const b = board();
  if (!b) return;
  applyView();
  drawImages(b);
  drawShapes(b);
  drawBoxes(b);
  drawNotes(b);
  drawTexts(b);
  drawInk(b);
  drawLinks(b);
  applyStackOrder(b);
  applyLayers();
  renderTabs();
  updateStatus();
}

// --------------------------------------------------------- fast scene edits

function applyNotePosition(it) {
  const el = noteEls.get(it.id);
  if (el) el.style.transform = `translate3d(${it.x}px, ${it.y}px, 0) rotate(${tiltOf(it)}deg)`;
}

function applyBoxPosition(it) {
  const el = boxEls.get(it.id);
  if (el) {
    const angle = Number(it.angle) || 0;
    el.style.transformOrigin = angle ? '50% 50%' : '0 0';
    el.style.transform = `translate3d(${it.x}px, ${it.y}px, 0) rotate(${angle}deg)`;
  }
  const g = shapeEls.get(it.id);
  if (g) {
    const angle = Number(it.angle) || 0;
    g.setAttribute('transform', angle
      ? `translate(${it.x} ${it.y}) rotate(${angle} ${it.w / 2} ${it.h / 2})`
      : `translate(${it.x} ${it.y})`);
    g.style.opacity = it.opacity != null ? String(it.opacity) : '';
    g.style.filter = it.blur ? `blur(${it.blur}px)` : '';
  }
}

function applyTextPosition(it) {
  const el = textEls.get(it.id);
  if (el) el.style.transform = `translate3d(${it.x}px, ${it.y}px, 0)`;
}

function applyImagePosition(it) {
  const el = imageEls.get(it.id);
  if (el) el.style.transform = `translate3d(${it.x}px, ${it.y}px, 0)`;
}

function applyPositions(ids) {
  for (const id of ids) {
    const it = itemById(id);
    if (!it) continue;
    if (it.type === 'note') applyNotePosition(it);
    else if (it.type === 'box') applyBoxPosition(it);
    else if (it.type === 'text') applyTextPosition(it);
    else if (it.type === 'image') applyImagePosition(it);
  }
  refreshLinkPositions(ids);
}

// Selection is classes and one hidden path per box: no redraw while dragging a marquee.
function applySelection() {
  for (const [id, el] of noteEls) el.classList.toggle('selected', selection.has(id));
  for (const [id, el] of boxEls) el.classList.toggle('selected', selection.has(id));
  for (const [id, el] of textEls) el.classList.toggle('selected', selection.has(id));
  for (const [id, el] of imageEls) el.classList.toggle('selected', selection.has(id));
  for (const [id, g] of shapeEls) {
    const path = g.querySelector('.sel');
    if (path) path.style.display = selection.has(id) ? '' : 'none';
  }
  $('#selection-tools').hidden = selection.size === 0;
  if (visioStudio) visioStudio.syncSelection();
  updateStatus();
}

function renderTabs() {
  if (tabsEl.children.length !== state.boards.length) {
    tabsEl.innerHTML = '';
    state.boards.forEach((b, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tab';
      btn.setAttribute('role', 'tab');
      btn.addEventListener('click', () => switchBoard(i));
      btn.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        openTabMenu(i, ev.clientX, ev.clientY);
      });
      btn.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType === 'mouse') return;
        longPress(ev, (x, y) => openTabMenu(i, x, y));
      });
      tabsEl.appendChild(btn);
    });
  }
  state.boards.forEach((b, i) => {
    const btn = tabsEl.children[i];
    if (!btn) return;
    if (btn.textContent !== b.name) btn.textContent = b.name;
    btn.setAttribute('aria-selected', String(i === state.active));
  });
}

// The tabs are the sheet list: one button per sheet, drawn from board data.
function renderSheetTabs(b) {
  if (!sheetTabsEl) return;
  if (sheetTabsEl.children.length !== b.sheets.length) {
    sheetTabsEl.innerHTML = '';
    for (const sheet of b.sheets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sheet-tab';
      btn.setAttribute('role', 'tab');
      btn.dataset.sheet = sheet.id;
      btn.addEventListener('click', () => {
        const s = sheetOf(board(), btn.dataset.sheet);
        if (!s) return;
        // A tab also brings its sheet into view: choosing a hidden sheet shows it.
        if (s.kind !== 'board' && !s.shown) s.shown = true;
        setSheet(s.id);
      });
      btn.addEventListener('dblclick', () => renameSheet(btn.dataset.sheet));
      btn.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        openSheetMenu(btn.dataset.sheet, ev.clientX, ev.clientY);
      });
      sheetTabsEl.appendChild(btn);
    }
  }
  let tabIndex = 0;
  for (const btn of sheetTabsEl.children) {
    const sheet = b.sheets[tabIndex];
    tabIndex += 1;
    if (!sheet) continue;
    btn.dataset.sheet = sheet.id;
    const displayName = sheet.kind !== 'board' && sheet.side === 'back' ? `${sheet.name} (Back)` : sheet.name;
    if (btn.textContent !== displayName) btn.textContent = displayName;
    const on = sheet.id === b.sheet;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-selected', String(on));
    btn.classList.toggle('off', sheet.kind !== 'board' && !sheet.shown);
    btn.title = sheet.kind === 'board'
      ? 'The board itself — new marks land here. Double-click to rename.'
      : `${sheet.name} — see through it and draw on it. Double-click to rename.`;
  }
}

function addSheet(name) {
  const b = board();
  const count = b.sheets.filter((s) => s.kind !== 'board').length;
  const sheet = {
    id: `s-${uid()}`,
    name: (name && String(name).trim().slice(0, 40)) || `Sheet ${count + 1}`,
    kind: 'tracing',
    shown: true,
  };
  b.sheets.push(sheet);
  save();
  render();
  setSheet(sheet.id);
  setStatus(`Added “${sheet.name}” — over the board, with the other sheets.`);
  return sheet;
}

$('#new-sheet')?.addEventListener('click', async () => {
  const count = board().sheets.filter((s) => s.kind !== 'board').length;
  const name = await askText('Name this sheet', `Sheet ${count + 1}`);
  if (name === null) return;
  addSheet(name);
});

async function renameSheet(id) {
  const b = board();
  const sheet = sheetOf(b, id);
  if (!sheet) return;
  const name = await askText('Rename this sheet', sheet.name, { hint: 'Up to 40 letters.' });
  if (name === null) return;
  const clean = name.trim().slice(0, 40);
  if (!clean) return;
  sheet.name = clean;
  save();
  render();
  setStatus(`Sheet is now “${clean}”.`);
}

// Images are paper too: a picture on the board with its own resize grip.
function drawImages(b) {
  const live = new Set();
  for (const it of b.items) {
    if (it.type !== 'image') continue;
    live.add(it.id);
    let el = imageEls.get(it.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'image-item';
      el.dataset.id = it.id;
      el.innerHTML = '<img alt="" draggable="false" /><span class="image-handle" title="Resize"></span>';
      sheetWorld(layerOf(it)).images.appendChild(el);
      imageEls.set(it.id, el);
    }
    el.style.width = `${it.w}px`;
    el.style.height = `${it.h}px`;
    el.style.transform = `translate3d(${it.x}px, ${it.y}px, 0)`;
    const img = el.querySelector('img');
    if (img.getAttribute('src') !== it.src) img.src = it.src;
    el.classList.toggle('selected', selection.has(it.id));
  }
  for (const [id, el] of imageEls) {
    if (!live.has(id)) {
      el.remove();
      imageEls.delete(id);
    }
  }
}

function drawBoxes(b) {
  const live = new Set();
  for (const it of b.items) {
    if (it.type !== 'box') continue;
    live.add(it.id);
    let el = boxEls.get(it.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'box';
      el.dataset.id = it.id;
      el.innerHTML = '<span class="box-label" spellcheck="false"></span><span class="note-handle" title="Resize"></span>';
      el.querySelector('.box-label').addEventListener('pointerdown', (ev) => {
        if (ev.currentTarget.contentEditable === 'true') { ev.stopPropagation(); return; }
        if (ev.button === 0) {
          tapStart = { x: ev.clientX, y: ev.clientY, id: el.dataset.id, was: selection.has(el.dataset.id) };
        }
      });
      el.querySelector('.box-label').addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        const item = itemById(el.dataset.id);
        if (item) beginLabelEdit(el, item);
      });
      sheetWorld(layerOf(it)).boxes.appendChild(el);
      boxEls.set(it.id, el);
    }
    el.style.width = `${it.w}px`;
    el.style.height = `${it.h}px`;
    const angle = Number(it.angle) || 0;
    el.style.transformOrigin = angle ? '50% 50%' : '0 0';
    el.style.transform = `translate3d(${it.x}px, ${it.y}px, 0) rotate(${angle}deg)`;
    el.style.opacity = it.opacity != null ? String(it.opacity) : '';
    el.style.filter = it.blur ? `blur(${it.blur}px)` : '';
    el.classList.toggle('selected', selection.has(it.id));
    el.classList.toggle('flow', Boolean(it.shape));
    el.classList.toggle('has-image', Boolean(it.img && !it.material));
    el.classList.toggle('container', Boolean(it.container));
    el.classList.toggle('ripped', Boolean(it.ripped));
    // A small mark, so a person can see a size that no press will move.
    el.classList.toggle('size-locked', Boolean(it.sizeLocked));
    // Badges: small pictures and marks of what the object is and how it is.
    // A tile can carry several at once, each on a spot of its own, the way a
    // device icon shows a picture, a status ring and a warning mark together.
    const badges = Array.isArray(it.badges) ? it.badges
      : it.badge ? [{ kind: 'type', src: it.badge, shape: 'circle', at: it.badgeAt, size: it.badgeSize }] : [];
    // A big-icon tile keeps the picture in the middle of the body and the words
    // in a small box under it. The stored spot stays, so the style can go back.
    const badgeBig = Boolean(it.badgeBig);
    // Text layouts: each one a block of words in a spot of its own, at its own
    // size. The body label carries the "inside" layout.
    const texts = Array.isArray(it.texts) ? it.texts.filter((t) => t && t.text) : [];
    const outs = texts.filter((t) => t.at !== 'inside').slice();
    // The board settings live in this browser: the default size and whether a
    // tile shows its main port speed as words. A board keeps its own.
    const boardCfg = (() => {
      try {
        const all = JSON.parse(localStorage.getItem('netcraft.boardSettings') || '{}') || {};
        const b = board();
        return (b && all[b.id]) || {};
      } catch { return {}; }
    })();
    let speedWord = '';
    if (boardCfg.showSpeed) {
      const list = Object.values(it.portSpeeds || {})
        .flatMap((v) => (Array.isArray(v) ? v : [v])).map(Number).filter((n) => n > 0);
      if (list.length) {
        const top = Math.max(...list);
        speedWord = top >= 1000 ? `${Math.round(top / 100) / 10}G` : `${top}M`;
        outs.push({ at: 'box', size: 's', text: speedWord });
      }
    }
    const openPorts = it.facts && Array.isArray(it.facts.ports) ? it.facts.ports.length : 0;
    const textSig = outs.map((t) => `${t.at || 'box'}:${t.size || 'm'}:${t.text}`).join('|')
      + `#${it.portGrid || ''}#${it.portAt || ''}#${openPorts}#${Number(it.portTotal) || 0}#${Math.round(Number(it.w) || 0)}x${Math.round(Number(it.h) || 0)}`
      + `#${it.portSize || ''}#${JSON.stringify(it.portSpeeds || {})}#${JSON.stringify(it.portMedia || {})}`
      + `#${JSON.stringify(it.portDuplex || {})}#${JSON.stringify(it.portSeen || {})}#${speedWord ? 1 : 0}`;
    if (el.dataset.textSig !== textSig) {
      for (const old of el.querySelectorAll('.box-text, .box-ports')) old.remove();
      for (const t of outs) {
        const d = document.createElement('div');
        d.className = `box-text at-${t.at || 'box'} sz-${t.size || 'm'}`;
        d.textContent = t.text;
        el.appendChild(d);
      }
      el.classList.remove('ports-dense');
      if (it.portGrid && it.portGrid !== 'off') {
        // Any table size: rows x columns. Old boards keep their fixed ids; a
        // "o" id keeps the wider gap between rows.
        // Any table size: rows x columns. Old boards keep their fixed ids; a
        // "o" id keeps the wider gap between rows. The layout comes from the
        // geometry kit, so a link can land on the square you see.
        const L = portGridLayout(it);
        if (L) {
          el.classList.toggle('ports-dense', L.dense);
          // The square size a person picked: S, M or L. The grid keeps its
          // cells, so a link still lands on the port it names.
          const portScale = { s: 0.72, m: 1, l: 1.3 }[it.portSize] || 1;
          const dot = Math.max(3, Math.round(L.cell * portScale));
          // A port can list more than one speed: 100M/1G/10G.
          const speedOf = (n) => {
            const raw = (it.portSpeeds || {})[n];
            const list = (Array.isArray(raw) ? raw : [raw]).map(Number)
              .filter((v) => v > 0).sort((a, b) => a - b);
            return list.map((v) => (v >= 1000 ? `${Math.round(v / 100) / 10}G` : `${v}M`)).join('/');
          };
          const duplexOf = (n) => ({ full: 'full duplex', half: 'half duplex' }[(it.portDuplex || {})[n]] || '');
          const mediaOf = (n) => ({ rj45: 'RJ45', sfp: 'SFP', 'sfp+': 'SFP+', sfp28: 'SFP28', qsfp: 'QSFP+' }[(it.portMedia || {})[n]] || '');
          // A table can have more squares than the device has ports: the last
          // few are spare, and read as empty places, not as closed ports.
          const spare = Math.max(0, Math.round(Number(it.portTotal) || 0));
          const grid = document.createElement('div');
          grid.className = `box-ports${L.over ? ' over' : ''}${L.dense ? ' dense' : ''}`;
          grid.style.gridTemplateColumns = `repeat(${L.cols}, ${L.cell}px)`;
          grid.style.gridTemplateRows = `repeat(${L.rows}, ${L.cell}px)`;
          grid.style.gap = `${L.gap}px`;
          grid.style.setProperty('--pc', `${dot}px`);
          // The first squares are the open ports of the scan, in its order, so a
          // square can name the port it stands for (80, 443, ...).
          const portList = Array.isArray(it.facts && it.facts.ports) ? it.facts.ports : [];
          for (let k = 0; k < L.rows * L.cols; k += 1) {
            const c = document.createElement('span');
            const n = k + 1;
            const portNo = k < openPorts && portList[k] != null ? portList[k] : n;
            c.dataset.port = String(portNo);
            if (k < openPorts) c.className = 'in';
            else if (spare && k >= spare) c.className = 'spare';
            // A hover says which port it is, its speed and its plug.
            const speed = speedOf(portNo);
            const media = mediaOf(portNo);
            const duplex = duplexOf(portNo);
            // The day a port was first seen open. Only a recent one is worth a
            // word on the hover; an old date is in the card.
            const seenAt = (it.portSeen || {})[String(portNo)];
            const fresh = seenAt && Number.isFinite(Date.parse(seenAt)) && Date.now() - Date.parse(seenAt) < 86400000
              ? 'new' : '';
            c.title = [`Port ${portNo}`, k < openPorts ? 'open' : 'closed', speed, media, duplex, fresh]
              .filter(Boolean).join(' · ');
            grid.appendChild(c);
          }
          // The table sits on the same spots as a badge, so it can go inside
          // the body, on the line or outside it.
          grid.style.left = `${L.cx}px`;
          grid.style.top = `${L.cy}px`;
          grid.style.bottom = 'auto';
          grid.style.transform = 'translate(-50%, -50%)';
          el.appendChild(grid);
        }
      }
      el.dataset.textSig = textSig;
    }
    // A tile from before the text layouts keeps the words it carried.
    let infoEl = el.querySelector('.box-info');
    if (!texts.length && it.info) {
      if (!infoEl) {
        infoEl = document.createElement('div');
        infoEl.className = 'box-info';
        el.appendChild(infoEl);
      }
      if (infoEl.textContent !== it.info) infoEl.textContent = it.info;
    } else if (infoEl) infoEl.remove();
    const wordsBadge = (b) => b.kind === 'text' || b.kind === 'title';
    const sig = badges.map((b) => `${b.kind || ''}:${b.shape || ''}:${b.tone || ''}:${b.at || ''}:${b.size || ''}:${b.status === false ? 'plain' : ''}:${b.src ? `${b.src.length}:${b.src.slice(-20)}` : 0}:${wordsBadge(b) ? `${b.text || ''}:${b.ink || ''}` : ''}`).join('|')
      + (badgeBig ? '|big' : '') + `|score:${it.score === undefined ? '' : Math.round(Number(it.score))}`;
    if (el.dataset.badgeSig !== sig) {
      for (const old of el.querySelectorAll('.box-badge')) old.remove();
      // The score colours the circle the icon sits on: 0 is green, 100 is red,
      // through six steps between them.
      const score = Number(it.score);
      const band = it.score === undefined || it.score === null || !Number.isFinite(score) ? -1
        : score <= 8 ? 0 : score <= 20 ? 1 : score <= 35 ? 2 : score <= 50 ? 3 : score <= 65 ? 4 : score <= 80 ? 5 : 6;
      for (const b of badges) {
        const span = document.createElement('span');
        const words = wordsBadge(b);
        const plain = b.status === false;
        // A text badge with no words of its own is the title plate: it follows the
        // name of the object, so NetCraft can hide every plate with one class.
        const plate = words && !b.text;
        span.className = `box-badge sh-${b.shape || 'circle'}${!plain && b.tone ? ` tone-${b.tone}` : ''}${!plain && band >= 0 && b.kind === 'type' ? ` score-${band}` : ''}${words ? ' kind-title' : ''}${plate ? ' is-plate' : ''}`;
        const big = badgeBig && b.kind === 'type';
        const size = big ? Math.max(40, Math.min(150, Math.round(Math.min(it.w, it.h) * 0.55)))
          : Math.max(10, Math.min(96, Number(b.size) || 28));
        if (words) {
          // A text badge is a plate with words, as wide as the words. The name
          // badge is one of these, so its shape and size are your choice.
          span.textContent = b.text || it.title || String(it.label || '').split('\n')[0] || '';
          span.style.fontSize = `${size <= 21 ? 9 : size <= 27 ? 10 : size <= 33 ? 12 : size <= 41 ? 14 : 16}px`;
          // A text colour of your own; empty keeps the standard ink.
          span.style.color = b.ink || '';
        } else {
          span.style.width = `${size}px`;
          span.style.height = `${size}px`;
          const src = badgeImage(b.src);
          if (src) {
            const img = document.createElement('img');
            img.alt = '';
            img.draggable = false;
            img.src = src;
            span.append(img);
          }
        }
        el.appendChild(span);
      }
      el.dataset.badgeSig = sig;
    }
    [...el.querySelectorAll('.box-badge')].forEach((span, i) => {
      const b = badges[i];
      if (!b) return;
      const big = badgeBig && b.kind === 'type';
      const spot = big ? BADGE_SPOTS['inside-centre'] : (BADGE_SPOTS[b.at] || BADGE_SPOTS['outside-top-right']);
      span.style.left = `${spot[0] * it.w}px`;
      span.style.top = `${spot[1] * it.h}px`;
    });
    if (it.material) {
      el.dataset.material = it.material;
      el.style.clipPath = it.ripped ? paperClip(it.id) : '';
    } else {
      delete el.dataset.material;
      el.style.clipPath = '';
    }
    if (it.shape) el.dataset.shape = it.shape;
    else delete el.dataset.shape;
    const label = el.querySelector('.box-label');
    const shown = boxLabelText(it);
    const rich = cleanRich(it.rich, it.label || '');
    const richHtml = rich.length ? runsToHtml(displayRuns(it.label || '', rich, it.list), boxBase(it)) : '';
    label.classList.toggle('long', Boolean(it.shape) && shown.replace(/\n/g, ' ').length > 24);
    label.classList.toggle('listed', Boolean(it.list));
    label.dataset.list = it.list || '';
    label.style.color = it.ink || '';
    label.style.fontSize = it.fontSize ? `${it.fontSize}px` : '';
    label.style.fontWeight = it.fontWeight ? String(it.fontWeight) : '';
    label.style.fontStyle = it.fontStyle || '';
    label.style.textDecoration = it.underline ? 'underline' : '';
    label.style.textAlign = it.align || '';
    if (document.activeElement !== label) {
      if (richHtml) {
        if (label.innerHTML !== richHtml) {
          label.innerHTML = richHtml;
          delete label.dataset.fitKey;
        }
      } else if (label.textContent !== shown) {
        label.textContent = shown;
        delete label.dataset.fitKey;
      }
    }
    if (it.shape || it.list) {
      const fitKey = `${shown}|${it.w}|${it.h}|${it.shape || ''}|${it.list || ''}|${it.fontSize || ''}|${it.fontWeight || ''}|${it.fontStyle || ''}|${it.underline ? 1 : 0}`;
      if (document.activeElement !== label && label.dataset.fitKey !== fitKey) {
        fitBoxLabel(label, it);
        label.dataset.fitKey = fitKey;
      }
    } else if (label.dataset.fitKey) {
      delete label.dataset.fitKey;
      label.style.padding = '';
    }
  }
  for (const [id, el] of boxEls) {
    if (!live.has(id)) {
      el.remove();
      boxEls.delete(id);
    }
  }
}

function traceSource(it) {
  if (!it.of) return null;
  // An empty board key means "this board" — useful for the shipped sample,
  // whose id does not exist until it is loaded.
  const b = !it.of.board || it.of.board === board().id ? board() : state.boards.find((x) => x.id === it.of.board);
  return b ? b.items.find((x) => x.id === it.of.item) || null : null;
}

function drawNotes(b) {
  const live = new Set();
  for (const it of b.items) {
    const isTrace = it.type === 'trace';
    if (!isTrace && it.type !== 'note') continue;
    live.add(it.id);
    let el = noteEls.get(it.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'note';
      el.dataset.id = it.id;
      el.innerHTML = '<div class="paper"><div class="note-text" spellcheck="false"></div><svg class="trace-ink" aria-hidden="true"><path fill="none"></path></svg></div><span class="note-handle" title="Resize"></span>';
      if (!isTrace) {
        el.querySelector('.note-text').addEventListener('dblclick', (ev) => {
          ev.stopPropagation();
          const item = itemById(el.dataset.id);
          if (item) beginEdit(el, item);
        });
      }
      sheetWorld(layerOf(it)).notes.appendChild(el);
      noteEls.set(it.id, el);
    }
    const src = isTrace ? traceSource(it) : null;
    const traceColor = isTrace
      ? (src && src.type === 'stroke' ? 'white' : (src && src.color) || 'yellow')
      : it.color;
    const pal = palette(traceColor);
    const paper = el.querySelector('.paper');
    el.classList.toggle('trace', isTrace);
    el.classList.toggle('missing', isTrace && !src);
    el.style.width = `${it.w}px`;
    el.style.height = `${it.h}px`;
    el.style.transform = `translate3d(${it.x}px, ${it.y}px, 0) rotate(${tiltOf(it)}deg)`;
    el.style.opacity = it.opacity != null ? String(it.opacity) : '';
    el.style.filter = it.blur ? `blur(${it.blur}px)` : '';
    paper.style.background = it.customBg || pal.bg;
    paper.style.color = pal.ink;
    if (paper.dataset.paper !== it.id) {
      paper.style.clipPath = paperClip(it.id);
      paper.dataset.paper = it.id;
    }
    el.classList.toggle('selected', selection.has(it.id));
    const textEl = el.querySelector('.note-text');
    const inkSvg = el.querySelector('.trace-ink');
    const strokeSrc = Boolean(isTrace && src && src.type === 'stroke' && Array.isArray(src.points) && src.points.length > 1);
    if (isTrace) {
      textEl.style.fontSize = '';
      textEl.style.fontWeight = '';
      textEl.style.fontStyle = '';
      textEl.style.textDecoration = '';
      textEl.style.textAlign = '';
      textEl.style.color = pal.ink;
    } else {
      textEl.style.fontSize = it.fontSize ? `${it.fontSize}px` : '';
      textEl.style.fontWeight = it.fontWeight ? String(it.fontWeight) : '';
      textEl.style.fontStyle = it.fontStyle || '';
      textEl.style.textDecoration = it.underline ? 'underline' : '';
      textEl.style.textAlign = it.align || '';
      textEl.style.color = it.ink || '';
    }
    const shown = isTrace
      ? (src ? src.text ?? src.label ?? '' : 'source gone')
      : it.text || '';
    if (!strokeSrc && document.activeElement !== textEl && textEl.textContent !== shown) {
      textEl.textContent = shown;
    }
    if (strokeSrc) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [x, y] of src.points) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
      inkSvg.setAttribute('viewBox', `${minX} ${minY} ${Math.max(1, maxX - minX)} ${Math.max(1, maxY - minY)}`);
      inkSvg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      const inkPath = inkSvg.querySelector('path');
      inkPath.setAttribute('d', src.points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' '));
      inkPath.setAttribute('stroke', src.color || '#23262d');
      inkPath.setAttribute('stroke-width', String(src.width || 2.5));
      inkPath.setAttribute('vector-effect', 'non-scaling-stroke');
      inkPath.setAttribute('stroke-linecap', 'round');
      inkPath.setAttribute('stroke-linejoin', 'round');
      inkSvg.style.display = 'block';
      textEl.style.display = 'none';
    } else {
      inkSvg.style.display = 'none';
      textEl.style.display = '';
    }
    if (isTrace && !strokeSrc) {
      let size = 17;
      textEl.style.fontSize = `${size}px`;
      let guard = 0;
      while (textEl.scrollHeight > textEl.clientHeight + 1 && size > 7 && guard < 22) {
        size -= 1;
        textEl.style.fontSize = `${size}px`;
        guard += 1;
      }
    }
  }
  for (const [id, el] of noteEls) {
    if (!live.has(id)) {
      el.remove();
      noteEls.delete(id);
    }
  }
}

// Writing straight on the board: a marker line with no paper under it.
function inkFor(surface) {
  if (surface === 'black') return '#f4efe3';
  if (surface === 'cork') return '#2c1b06';
  return '#23262d';
}

function drawTexts(b) {
  const live = new Set();
  const ink = inkFor(b.surface);
  const toMeasure = [];
  for (const it of b.items) {
    if (it.type !== 'text') continue;
    live.add(it.id);
    let el = textEls.get(it.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'loose';
      el.dataset.id = it.id;
      el.spellcheck = false;
      el.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        const item = itemById(el.dataset.id);
        if (item) beginLooseEdit(el, item);
      });
      sheetWorld(layerOf(it)).texts.appendChild(el);
      textEls.set(it.id, el);
    }
    el.style.transform = `translate3d(${it.x}px, ${it.y}px, 0)`;
    // A text item remembers the width it was given, so long headings can stay
    // on one line instead of every piece of writing wrapping at the CSS cap.
    el.style.maxWidth = it.w ? `${Math.max(160, Math.min(2000, it.w))}px` : '';
    if (it.size) el.style.fontSize = `${it.size}px`;
    el.style.fontWeight = it.fontWeight ? String(it.fontWeight) : '';
    el.style.fontStyle = it.fontStyle || '';
    el.style.textDecoration = it.underline ? 'underline' : '';
    el.style.textAlign = it.align || '';
    el.style.color = it.ink || ink;
    el.classList.toggle('selected', selection.has(it.id));
    if (document.activeElement !== el && el.textContent !== (it.text || '')) el.textContent = it.text || '';
    const mKey = `${it.text || ''}|${it.size || ''}|${it.fontWeight || ''}|${it.fontStyle || ''}`;
    if (el.dataset.mKey !== mKey || !it.w) {
      el.dataset.mKey = mKey;
      toMeasure.push([el, it]);
    }
  }
  // Batch layout reads in a second pass after DOM writes to prevent layout thrashing
  for (let i = 0; i < toMeasure.length; i += 1) {
    const [el, it] = toMeasure[i];
    const w = Math.round(el.offsetWidth);
    const h = Math.round(el.offsetHeight);
    if (w && (it.w !== w || it.h !== h)) {
      it.w = w;
      it.h = h;
    }
  }
  for (const [id, el] of textEls) {
    if (!live.has(id)) {
      el.remove();
      textEls.delete(id);
    }
  }
}

function strokePath(points) {
  return (points || []).map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
}

function lineSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < String(text).length; i += 1) {
    h ^= String(text).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 4294967295) * Math.PI * 2;
}

// A drawn line's points, styled. Straight keeps the clicked points, elbow adds
// right-angle corners, squiggle walks each span with a steady hand wobble and
// round samples a smooth Catmull-Rom curve through them. The board, the SVG
// export and the PNG export all draw this same route.
function lineRoute(style, points, seed = '') {
  const pts = (points || []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts.length < 2) return pts;
  if (style === 'elbow') {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i += 1) {
      const from = out[out.length - 1];
      const to = pts[i];
      if (Math.abs(to[0] - from[0]) > 0.5 && Math.abs(to[1] - from[1]) > 0.5) out.push([to[0], from[1]]);
      out.push([to[0], to[1]]);
    }
    return out;
  }
  if (style === 'round') {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let step = 1; step <= 14; step += 1) {
        const t = step / 14;
        const t2 = t * t;
        const t3 = t2 * t;
        out.push([
          round1(0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)),
          round1(0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)),
        ]);
      }
    }
    return out;
  }
  if (style === 'squiggle') {
    const phase = lineSeed(seed);
    const out = [pts[0]];
    let travelled = 0;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.round(len / 9));
      for (let s = 1; s <= steps; s += 1) {
        if (s === steps) {
          out.push([x2, y2]);
          break;
        }
        const t = s / steps;
        const along = travelled + len * t;
        const wobble = Math.sin(along * 0.09 + phase) * 1.6 + Math.sin(along * 0.23 + phase * 2.1) * 0.9;
        out.push([
          round1(x1 + dx * t - (dy / (len || 1)) * wobble),
          round1(y1 + dy * t + (dx / (len || 1)) * wobble),
        ]);
      }
      travelled += len;
    }
    return out;
  }
  return pts;
}

function drawInk(b) {
  const live = new Set();
  for (const it of b.items) {
    if (it.type !== 'stroke' || !it.points || it.points.length < 2) continue;
    live.add(it.id);
    let path = inkEls.get(it.id);
    if (!path) {
      path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('opacity', '0.9');
      sheetWorld(layerOf(it)).ink.appendChild(path);
      inkEls.set(it.id, path);
    }
    const pts = it.points;
    const last = pts[pts.length - 1];
    const sig = `${pts.length}|${pts[0][0]},${pts[0][1]}|${last[0]},${last[1]}|${it.kind || ''}|${it.line || ''}|${it.color || ''}|${it.width || ''}|${it.opacity ?? ''}`;
    if (path.dataset.sig !== sig) {
      path.setAttribute('d', strokePath(it.kind === 'line' ? lineRoute(it.line, pts, it.id) : pts));
      path.setAttribute('stroke', it.color);
      path.setAttribute('stroke-width', it.width || 3);
      path.setAttribute('opacity', String(it.opacity ?? (it.kind === 'line' ? 1 : 0.9)));
      path.setAttribute('stroke-linecap', it.kind === 'highlighter' ? 'butt' : 'round');
      path.style.filter = it.kind === 'smudge' ? 'blur(5px)' : '';
      path.dataset.sig = sig;
    }
  }
  for (const [id, path] of inkEls) {
    if (!live.has(id)) {
      path.remove();
      inkEls.delete(id);
    }
  }
}

// Box outlines are drawn by hand into their own layer: two passes of a wobbly
// line, so a box reads as a marker loop rather than a border.
// One <g> per box, drawn at its own origin, so moving the box is a transform.
const FLOW_SHAPES = ALL_SHAPES;

// Where a badge sits on an object, as a fraction of its width and height.
// 0..1 is inside the object; below 0 or above 1 is outside it. A point on the
// edge is half in and half out: the badge is centred on the point.
// A badge may name a type ("type:router") instead of holding a picture. The
// picture is drawn from that shape: line art on a small disc, so it reads on
// any fill. Short strings on the tile; the picture is made while drawing.
const badgeIcons = new Map();
function badgeImage(badge) {
  if (!badge) return '';
  if (!badge.startsWith('type:')) return badge;
  const type = badge.slice(5);
  if (!badgeIcons.has(type)) {
    // The drawn set first; a shape outside it keeps the stencil line art.
    let svg = badgeSvg(type);
    if (!svg) {
      const ink = '#2f3a35';
      const d = visioFlowPath(type, 40, 40);
      svg = '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">'
        + '<g transform="translate(4 4)" fill="none" stroke-linejoin="round" stroke-linecap="round">'
        + `<path d="${d}" stroke="#ffffff" stroke-opacity="0.96" stroke-width="7.5"/>`
        + `<path d="${d}" stroke="${ink}" stroke-width="3"/></g></svg>`;
    }
    badgeIcons.set(type, `data:image/svg+xml,${encodeURIComponent(svg)}`);
  }
  return badgeIcons.get(type);
}

// The spots live in the geometry kit, so a badge, a port table and a glue point
// on a port square all use the same numbers.
const BADGE_SPOTS = SPOTS;

function flowPath(shape, w, h) {
  return visioFlowPath(shape, w, h);
}

// The inside of a shape is smaller than its box, so the label gets that inner
// space as padding (in pixels, from the shape itself) and then takes the largest
// type size that still fits it. Resizing or a longer label re-runs the fit, so
// words stay inside at every scale instead of being clipped.
function fitBoxLabel(label, it) {
  if (!label) return;
  if (it.shape) {
    const pad = shapeLabelInsets(it.shape, it.w, it.h);
    label.style.padding = `${pad.top}px ${pad.right}px ${pad.bottom}px ${pad.left}px`;
  } else {
    label.style.padding = '';
  }
  const fixed = Number(it.fontSize) || 0;
  const cap = it.shape
    ? Math.min(56, Math.max(10, Math.min(it.w, it.h) * 0.28))
    : Math.min(44, Math.max(9, Math.min(it.w, it.h) * 0.24));
  let hi = fixed ? Math.min(fixed, 72) : cap;
  const overflows = (size) => {
    label.style.fontSize = `${size}px`;
    return label.scrollHeight > label.clientHeight + 1 || label.scrollWidth > label.clientWidth + 1;
  };
  if (!overflows(hi)) {
    label.style.fontSize = `${hi}px`;
    return;
  }
  let lo = 6;
  for (let guard = 0; guard < 9 && hi - lo > 0.5; guard += 1) {
    const mid = (lo + hi) / 2;
    if (overflows(mid)) hi = mid;
    else lo = mid;
  }
  label.style.fontSize = `${Math.max(6, Math.floor(lo * 2) / 2)}px`;
}

// A picture behind a shape's label. The shape path is the clip, and the fit
// modes are the usual ones: stretch, fill (cover), whole (contain), tile,
// or its own size in the middle. Used by the board and the SVG export.
function shapeImageSvg(it, d) {
  if (!it.img || !d) return '';
  const nw = Math.max(1, Number(it.imgW) || it.w || 1);
  const nh = Math.max(1, Number(it.imgH) || it.h || 1);
  const fit = ['stretch', 'fill', 'whole', 'tile', 'centre'].includes(it.imgFit) ? it.imgFit : 'fill';
  const id = `im-${String(it.id).replace(/[^A-Za-z0-9_-]/g, '')}`;
  const href = svgEscape(it.img);
  const clip = `<clipPath id="clip-${id}"><path d="${d}"/></clipPath>`;
  if (fit === 'tile') {
    const scale = Math.min(1, 140 / Math.max(nw, nh));
    const tw = Math.max(8, Math.round(nw * scale));
    const th = Math.max(8, Math.round(nh * scale));
    return `<defs>${clip}<pattern id="pat-${id}" width="${tw}" height="${th}" patternUnits="userSpaceOnUse">`
      + `<image href="${href}" width="${tw}" height="${th}" preserveAspectRatio="xMidYMid slice"/>`
      + `</pattern></defs><g clip-path="url(#clip-${id})"><rect width="${it.w}" height="${it.h}" fill="url(#pat-${id})"/></g>`;
  }
  let x = 0;
  let y = 0;
  let w = it.w;
  let h = it.h;
  let par = 'xMidYMid slice';
  if (fit === 'stretch') par = 'none';
  else if (fit === 'whole') par = 'xMidYMid meet';
  else if (fit === 'centre') {
    const s = Math.min(1, it.w / nw, it.h / nh);
    w = nw * s;
    h = nh * s;
    x = (it.w - w) / 2;
    y = (it.h - h) / 2;
    par = 'xMidYMid meet';
  }
  return `<defs>${clip}</defs><g clip-path="url(#clip-${id})">`
    + `<image href="${href}" x="${round1(x)}" y="${round1(y)}" width="${round1(w)}" height="${round1(h)}" preserveAspectRatio="${par}"/>`
    + `</g>`;
}

function boxShapeMarkup(it, stroke) {
  if (it.material) {
    return `<path class="sel" d="${pointsPath(roughRectPoints(-7, -7, it.w + 14, it.h + 14, `${it.id}-sel`, 34))}" fill="none" stroke="#0078d4" stroke-width="3" stroke-linejoin="round" opacity="0.85"${selection.has(it.id) ? '' : ' style="display:none"'}/>`;
  }
  const isTransparent = it.fill === 'transparent' || it.fill === 'none';
  const fill = isTransparent ? 'none' : (it.fill || (it.color ? palette(it.color).bg : 'none'));
  const line = it.stroke || stroke;
  const width = Number(it.strokeWidth) || 2.4;
  const opacity = (!isTransparent && it.fillOpacity != null) ? ` fill-opacity="${it.fillOpacity}"` : '';
  const dash = it.container ? ' stroke-dasharray="7 5"' : '';
  const isBlackBoard = board()?.surface === 'black';
  const traceColor = isBlackBoard ? 'rgba(255,255,255,0.52)' : 'rgba(18,18,18,0.38)';
  const hasColor = Boolean((!isTransparent && (it.fill || it.color)) || it.stroke);
  const traceW = round1(width + 1.8);

  if (it.shape && FLOW_SHAPES[it.shape]) {
    const d = flowPath(it.shape, it.w, it.h);
    const halo = hasColor
      ? `<path d="${d}" fill="none" stroke="${traceColor}" stroke-width="${traceW}" stroke-linejoin="round"${dash}/>`
      : '';
    return halo
      + shapeImageSvg(it, d)
      + `<path d="${d}" fill="${it.img ? 'none' : fill}"${opacity} stroke="${line}" stroke-width="${width}" stroke-linejoin="round"${dash}/>`
      + `<path class="sel" d="${pointsPath(roughRectPoints(-7, -7, it.w + 14, it.h + 14, `${it.id}-sel`, 34))}" fill="none" stroke="#0078d4" stroke-width="3" stroke-linejoin="round" opacity="0.85"${selection.has(it.id) ? '' : ' style="display:none"'}/>`;
  }
  const dMain = pointsPath(roughRectPoints(0, 0, it.w, it.h, it.id));
  const halo = hasColor
    ? `<path d="${dMain}" fill="none" stroke="${traceColor}" stroke-width="${traceW}" stroke-linejoin="round"${dash}/>`
    : '';
  return halo
    + shapeImageSvg(it, dMain)
    + `<path d="${dMain}" fill="${it.img ? 'none' : fill}"${opacity} stroke="${line}" stroke-width="${width}" stroke-linejoin="round"${dash}/>`
    + `<path d="${pointsPath(roughRectPoints(1.2, -1.4, it.w, it.h, `${it.id}-b`))}" fill="none" stroke="${line}" stroke-width="1.2" opacity="0.45"/>`
    + `<path class="sel" d="${pointsPath(roughRectPoints(-7, -7, it.w + 14, it.h + 14, `${it.id}-sel`, 34))}" fill="none" stroke="#0078d4" stroke-width="3" stroke-linejoin="round" opacity="0.85"${selection.has(it.id) ? '' : ' style="display:none"'}/>`;
}

function drawShapes(b) {
  const stroke = boxStroke(b.surface);
  const live = new Set();
  for (const it of b.items) {
    if (it.type !== 'box' || it.w < 20 || it.h < 20) continue;
    live.add(it.id);
    let g = shapeEls.get(it.id);
    if (!g) {
      g = document.createElementNS(SVG_NS, 'g');
      sheetWorld(layerOf(it)).shapes.appendChild(g);
      shapeEls.set(it.id, g);
    }
    const angle = Number(it.angle) || 0;
    g.setAttribute('transform', angle
      ? `translate(${it.x} ${it.y}) rotate(${angle} ${it.w / 2} ${it.h / 2})`
      : `translate(${it.x} ${it.y})`);
    g.style.opacity = it.opacity != null ? String(it.opacity) : '';
    g.style.filter = it.blur ? `blur(${it.blur}px)` : '';
    const sig = `${it.material || ''}|${it.shape || ''}|${it.w}|${it.h}|${it.fill || ''}|${it.color || ''}|${it.stroke || ''}|${it.strokeWidth || ''}|${it.fillOpacity ?? ''}|${it.container ? 1 : 0}|${stroke}|${it.img ? `${it.img.length}:${it.img.slice(-24)}` : 0}:${it.imgFit || ''}:${it.imgW || ''}x${it.imgH || ''}`;
    if (g.dataset.sig !== sig) {
      g.innerHTML = boxShapeMarkup(it, stroke);
      g.dataset.sig = sig;
    } else {
      const selPath = g.querySelector('.sel');
      if (selPath) selPath.style.display = selection.has(it.id) ? '' : 'none';
    }
  }
  for (const [id, g] of shapeEls) {
    if (!live.has(id)) {
      g.remove();
      shapeEls.delete(id);
    }
  }
}

function redrawBoxShape(it) {
  if (it.w < 20 || it.h < 20) return;
  let g = shapeEls.get(it.id);
  if (!g) {
    g = document.createElementNS(SVG_NS, 'g');
    shapesSvg.appendChild(g);
    shapeEls.set(it.id, g);
  }
  const angle = Number(it.angle) || 0;
  g.setAttribute('transform', angle
    ? `translate(${it.x} ${it.y}) rotate(${angle} ${it.w / 2} ${it.h / 2})`
    : `translate(${it.x} ${it.y})`);
  g.innerHTML = boxShapeMarkup(it, boxStroke(board().surface));
    if (!g.parentNode) sheetWorld(layerOf(it)).shapes.appendChild(g);
}

function selectedLinks() {
  return [...selection].map(itemById).filter((it) => it && it.type === 'arrow');
}

// Links are SVG and have no DOM item of their own, so a click on the line, the
// label pill or an invisible connection's hit line selects the arrow here.
function selectLink(id) {
  const it = itemById(id);
  if (!it || it.type !== 'arrow') return;
  selection = new Set([id]);
  applySelection();
  updateStatus();
  setStatus(it.label
    ? `Link “${it.label}” selected — Links ▾ styles it, double-click for a new label.`
    : 'Link selected — Links ▾ styles it; double-click it for a label or symbol.');
}

async function editLinkLabel(id) {
  const it = itemById(id);
  if (!it || it.type !== 'arrow') return;
  const next = await askText('Link label', it.label || '', {
    hint: 'A word, a size or a symbol: Yes, 3×, ✦, ⚡, ⛔. Empty takes the label away.',
  });
  if (next === null) return;
  const trimmed = next.trim();
  if (trimmed === (it.label || '')) return;
  pushUndo();
  if (trimmed) it.label = trimmed;
  else delete it.label;
  save();
  render();
}

// Symbols are just labels: a check mark on an invisible connection means "yes"
// without drawing a line for it.
function setLinkLabel(text) {
  const links = selectedLinks();
  if (!links.length) return setStatus('Select a link first.');
  pushUndo();
  const value = String(text || '').trim();
  for (const it of links) {
    if (value) it.label = value;
    else delete it.label;
  }
  save();
  render();
  const n = links.length;
  setStatus(value
    ? `Label “${value}” on ${n} link${n === 1 ? '' : 's'}.`
    : `Cleared the label on ${n} link${n === 1 ? '' : 's'}.`);
}

// A size that fits the words and the symbol stays legible: the pill grows with
// the type instead of clipping it, and pills that would land on top of a label
// already placed this render are nudged clear.
function updateLinkLabelEl(parts, it, look, placed = null) {
  if (!parts.labelG) return;
  const text = (it.label || '').trim();
  if (!text || !look.mid) {
    parts.labelG.style.display = 'none';
    return;
  }
  const size = Math.max(6, Math.min(72, Number(it.labelSize) || 11));
  parts.labelG.style.display = '';
  parts.labelTxt.setAttribute('font-size', String(size));
  parts.labelTxt.setAttribute('font-weight', size >= 20 ? '700' : '600');
  if (parts.labelTxt.textContent !== text) parts.labelTxt.textContent = text;
  let w = Math.max(size * 1.6, text.length * size * 0.62 + size * 0.9);
  let h = Math.max(20, size + 9);
  try {
    const box = parts.labelTxt.getBBox();
    if (box && box.width > 0) {
      w = Math.max(size * 1.6, box.width + size * 0.9);
      h = Math.max(20, box.height + size * 0.55);
    }
  } catch { /* not laid out yet — the estimate holds until the next render */ }
  let lx = look.mid.x;
  let ly = look.mid.y;
  if (Array.isArray(placed)) {
    const collides = (x, y) => placed.some((p) => Math.abs(x - p.x) < (w + p.w) / 2 + 4 && Math.abs(y - p.y) < (h + p.h) / 2 + 3);
    if (collides(lx, ly)) {
      const offsets = [[0, -24], [0, 24], [38, 0], [-38, 0], [38, -24], [38, 24], [-38, -24], [-38, 24], [0, -48], [0, 48]];
      for (const [dx, dy] of offsets) {
        if (!collides(lx + dx, ly + dy)) {
          lx += dx;
          ly += dy;
          break;
        }
      }
    }
    placed.push({ x: lx, y: ly, w, h });
  }
  parts.labelG.setAttribute('transform', `translate(${round1(lx)} ${round1(ly)})`);
  parts.labelBg.setAttribute('x', round1(-w / 2));
  parts.labelBg.setAttribute('y', round1(-h / 2));
  parts.labelBg.setAttribute('width', round1(w));
  parts.labelBg.setAttribute('height', round1(h));
  parts.labelBg.setAttribute('rx', round1(Math.min(9, h / 2)));
  parts.labelBg.setAttribute('stroke', look.color);
  parts.labelBg.setAttribute('stroke-opacity', look.hidden ? '0' : '1');
}

// Links are two paths per arrow + interactive hit target & optional label pill,
// kept in a map so a drag can rewrite just their attributes without re-parsing.
function drawLinks(b) {
  const live = new Set();
  const placedLabels = [];
  const drawn = [];
  for (const it of b.items) {
    if (it.type !== 'arrow') continue;
    const ends = arrowEnds(it);
    if (!ends) continue;
    live.add(it.id);
    let parts = linkEls.get(it.id);
    if (!parts) {
      const host = sheetWorld(layerOf(it)).links;
      const curve = document.createElementNS(SVG_NS, 'path');
      curve.setAttribute('fill', 'none');
      curve.setAttribute('stroke-width', '2.4');
      curve.setAttribute('stroke-linecap', 'round');
      host.appendChild(curve);
      const head = document.createElementNS(SVG_NS, 'path');
      head.setAttribute('fill', 'none');
      head.setAttribute('stroke-width', '2.4');
      head.setAttribute('stroke-linecap', 'round');
      head.setAttribute('stroke-linejoin', 'round');
      host.appendChild(head);
      const dot = document.createElementNS(SVG_NS, 'circle');
      host.appendChild(dot);
      const hit = document.createElementNS(SVG_NS, 'path');
      hit.setAttribute('fill', 'none');
      hit.setAttribute('stroke', 'transparent');
      hit.setAttribute('stroke-width', '14');
      hit.style.pointerEvents = 'stroke';
      hit.style.cursor = 'pointer';
      hit.dataset.link = it.id;
      hit.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.stopPropagation();
        selectLink(it.id);
      });
      // Two presses on the line split it at that spot: the line now has a
      // bend of its own. The label pill still opens the words.
      hit.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        addBendAt(it.id, toWorld(ev));
      });
      host.appendChild(hit);
      const labelG = document.createElementNS(SVG_NS, 'g');
      labelG.setAttribute('class', 'link-label-g');
      labelG.style.pointerEvents = 'all';
      labelG.style.cursor = 'pointer';
      labelG.dataset.link = it.id;
      labelG.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.stopPropagation();
        selectLink(it.id);
      });
      const labelBg = document.createElementNS(SVG_NS, 'rect');
      labelBg.setAttribute('rx', '6');
      labelBg.setAttribute('fill', '#ffffff');
      labelBg.setAttribute('stroke-width', '1.2');
      const labelTxt = document.createElementNS(SVG_NS, 'text');
      labelTxt.setAttribute('text-anchor', 'middle');
      labelTxt.setAttribute('dominant-baseline', 'central');
      labelTxt.setAttribute('font-size', '11');
      labelTxt.setAttribute('font-weight', '600');
      labelTxt.setAttribute('fill', '#201f1e');
      labelG.appendChild(labelBg);
      labelG.appendChild(labelTxt);
      labelG.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        editLinkLabel(it.id);
      });
      host.appendChild(labelG);
      // The bend handles sit above the line: one small square per point.
      const bends = document.createElementNS(SVG_NS, 'g');
      bends.setAttribute('class', 'link-bends');
      host.appendChild(bends);
      parts = { curve, head, dot, hit, labelG, labelBg, labelTxt, bends };
      linkEls.set(it.id, parts);
    }
    drawn.push({ it, parts, look: arrowShape(it, ends) });
  }
  // Every line is known now, so a crossing can become a hop. The flatter line of
  // the two takes the upside-down U, and both keep their own path.
  linkSegCache = new Map();
  for (const one of drawn) {
    if (one.look.points) {
      linkSegCache.set(one.it.id, { segs: lineSegments(one.look.points), layer: layerOf(one.it) });
    }
  }
  for (const one of drawn) {
    const hops = hopsFor(one.it.id, one.look, layerOf(one.it));
    if (hops.length) one.look.curve = polylineWithHops(one.look.points, hops);
  }
  for (const { it, parts, look } of drawn) {
    // A hidden connection is drawn with no stroke at all: the hit path stays so
    // it still selects, and the label is what shows.
    parts.curve.setAttribute('stroke', look.hidden ? 'none' : look.color);
    parts.curve.setAttribute('stroke-width', look.width);
    parts.curve.setAttribute('stroke-dasharray', look.dashArray);
    parts.curve.setAttribute('d', look.curve);
    parts.hit.setAttribute('d', look.curve);
    parts.head.setAttribute('stroke', look.hidden ? 'none' : look.color);
    parts.head.setAttribute('stroke-width', look.width);
    parts.head.setAttribute('d', look.heads || '');
    if (look.dot) {
      parts.dot.setAttribute('cx', look.dot.x);
      parts.dot.setAttribute('cy', look.dot.y);
      parts.dot.setAttribute('r', look.dot.r);
      parts.dot.setAttribute('fill', look.color);
      parts.dot.style.display = '';
    } else {
      parts.dot.style.display = 'none';
    }
    updateLinkLabelEl(parts, it, look, placedLabels);
    drawBendDots(it, parts);
  }
  for (const [id, parts] of linkEls) {
    if (!live.has(id)) {
      parts.curve.remove();
      parts.head.remove();
      parts.dot.remove();
      if (parts.hit) parts.hit.remove();
      if (parts.labelG) parts.labelG.remove();
      // The bend handles go with the line, or they stay on the board as dots
      // with no line to belong to.
      if (parts.bends) parts.bends.remove();
      linkEls.delete(id);
    }
  }
}

function refreshLinkPositions(movedIds = null) {
  const b = board();
  // The label of every link on this pass, so two labels never land on each
  // other. Each link's label is placed against the ones before it.
  const placedLabels = [];
  let arrows = movedIds ? boardIndex.linksFor(b, movedIds) : b.items;
  // A line can pass through a cable point it is not glued to. When such a
  // point moves, its lines must move too.
  if (movedIds) {
    const set = movedIds instanceof Set ? movedIds : new Set(movedIds);
    const extra = b.items.filter((it) => it.type === 'arrow' && Array.isArray(it.points)
      && it.points.some((p) => p && p.obj && set.has(p.obj)));
    if (extra.length) arrows = [...new Set([...arrows, ...extra])];
  }
  for (const it of arrows) {
    if (it.type !== 'arrow') continue;
    const parts = linkEls.get(it.id);
    if (!parts) continue;
    const ends = arrowEnds(it);
    if (!ends) continue;
    const look = arrowShape(it, ends);
    if (look.points) linkSegCache.set(it.id, { segs: lineSegments(look.points), layer: layerOf(it) });
    const hops = hopsFor(it.id, look, layerOf(it));
    if (hops.length) look.curve = polylineWithHops(look.points, hops);
    parts.curve.setAttribute('d', look.curve);
    parts.curve.setAttribute('stroke-dasharray', look.dashArray);
    parts.curve.setAttribute('stroke-width', look.width);
    parts.curve.setAttribute('stroke', look.hidden ? 'none' : look.color);
    if (parts.hit) parts.hit.setAttribute('d', look.curve);
    parts.head.setAttribute('d', look.heads || '');
    parts.head.setAttribute('stroke', look.hidden ? 'none' : look.color);
    if (look.dot) {
      parts.dot.setAttribute('cx', look.dot.x);
      parts.dot.setAttribute('cy', look.dot.y);
      parts.dot.setAttribute('r', look.dot.r);
      parts.dot.setAttribute('fill', look.color);
      parts.dot.style.display = '';
    }
    updateLinkLabelEl(parts, it, look, placedLabels);
    drawBendDots(it, parts);
  }
}

// -------------------------------------------------- bends on a connector
// A link can go where a person wants: each bend is one point the line must
// pass. The two ends stay on their objects, so the ends stay elastic and the
// bends stay where they were put. Double-click the line to add a point, drag
// the point to move it, double-click the point to take it away.
function bendPointsOf(it) {
  const out = [];
  const list = Array.isArray(it && it.points) ? it.points : [];
  for (let i = 0; i < list.length; i += 1) {
    const p = list[i];
    if (!p) continue;
    const bound = p.obj ? itemById(p.obj) : null;
    const at = bound ? centre(bound) : (Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null);
    if (at) out.push({ i, x: at.x, y: at.y, bound: Boolean(bound) });
  }
  return out;
}

// Where a new point belongs in the run: on the segment nearest the pointer.
function bendIndexFor(it, at) {
  const ends = arrowEnds(it);
  if (!ends) return 0;
  const pts = [ends.p1, ...bendPointsOf(it), ends.p2];
  let best = 0;
  let bestD = Infinity;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const bb = pts[i];
    const len2 = ((bb.x - a.x) ** 2) + ((bb.y - a.y) ** 2) || 1;
    const t = Math.max(0, Math.min(1, ((at.x - a.x) * (bb.x - a.x) + (at.y - a.y) * (bb.y - a.y)) / len2));
    const px = a.x + (bb.x - a.x) * t;
    const py = a.y + (bb.y - a.y) * t;
    const d = Math.hypot(at.x - px, at.y - py);
    if (d < bestD) { bestD = d; best = i - 1; }
  }
  return Math.max(0, best);
}

function addBendAt(id, at) {
  const it = itemById(id);
  if (!it || it.type !== 'arrow' || !at) return false;
  const points = (Array.isArray(it.points) ? it.points : []).map((p) => ({ ...p }));
  const index = bendIndexFor(it, at);
  points.splice(index, 0, { x: Math.round(at.x), y: Math.round(at.y) });
  try { window.CraftBoard.run('update', { id, points, line: 'routed' }); } catch (e) { return setStatus(`Could not split the line: ${e.message}`); }
  refreshLinkPositions();
  setStatus(`Bend ${index + 1} added. Drag it to move it; press it twice to take it away.`);
  return true;
}

function removeBend(id, index) {
  const it = itemById(id);
  if (!it || it.type !== 'arrow' || !Array.isArray(it.points)) return false;
  const points = it.points.map((p) => ({ ...p }));
  if (index < 0 || index >= points.length) return false;
  points.splice(index, 1);
  try { window.CraftBoard.run('update', { id, points, line: 'routed' }); } catch { return false; }
  refreshLinkPositions();
  setStatus(points.length ? 'That bend is gone. The rest of the line stays.' : 'Bends gone. The line snaps to the two objects again.');
  return true;
}

function clearBends(id) {
  const it = itemById(id);
  if (!it || it.type !== 'arrow') return false;
  const had = Array.isArray(it.points) ? it.points.length : 0;
  if (!had) { setStatus('That line has no bends.'); return false; }
  try { window.CraftBoard.run('update', { id, points: [] }); } catch (e) { return setStatus(`Could not clear the line: ${e.message}`); }
  refreshLinkPositions();
  setStatus('Bends gone. The line snaps to the two objects again.');
  return true;
}

// The line must pass through an object: a cable point, a tray, a bundle.
// The point follows the object, so the run stays true when the object moves.
function routeThrough(id, objId) {
  const it = itemById(id);
  const obj = itemById(objId);
  if (!it || it.type !== 'arrow' || !obj || obj.id === it.from || obj.id === it.to) return false;
  const at = centre(obj);
  const points = (Array.isArray(it.points) ? it.points : []).map((p) => ({ ...p }));
  points.splice(bendIndexFor(it, at), 0, { x: Math.round(at.x), y: Math.round(at.y), obj: obj.id });
  try { window.CraftBoard.run('update', { id, points, line: 'routed' }); } catch (e) { return setStatus(`Could not route the line: ${e.message}`); }
  refreshLinkPositions();
  setStatus(`The line now passes through ${obj.title || obj.label || 'that point'}. Move that object and the line follows.`);
  return true;
}

let lastBendTap = { key: '', at: 0 };

function drawBendDots(it, parts) {
  const g = parts && parts.bends;
  if (!g) return;
  const list = bendPointsOf(it);
  const keep = new Set();
  for (const b of list) {
    const key = String(b.i);
    keep.add(key);
    let dot = null;
    for (const child of g.children) if (child.getAttribute('data-bend') === key) { dot = child; break; }
    if (!dot) {
      dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('data-bend', key);
      dot.setAttribute('r', '4.5');
      dot.setAttribute('stroke-width', '2');
      dot.setAttribute('stroke', '#2f6f4f');
      dot.style.cursor = 'move';
      dot.style.pointerEvents = 'all';
      // A press on the handle starts a drag, so the browser's own double-click
      // never arrives. Two quick presses are read here instead.
      dot.addEventListener('pointerdown', (ev) => {
        const key = `${it.id}:${b.i}`;
        const now = Date.now();
        if (lastBendTap.key === key && now - lastBendTap.at < 420) {
          lastBendTap = { key: '', at: 0 };
          ev.preventDefault();
          ev.stopPropagation();
          removeBend(it.id, b.i);
          return;
        }
        lastBendTap = { key, at: now };
        startBendDrag(ev, it.id, b.i);
      });
      g.appendChild(dot);
    }
    dot.setAttribute('cx', String(Math.round(b.x)));
    dot.setAttribute('cy', String(Math.round(b.y)));
    dot.setAttribute('fill', b.bound ? '#2f6f4f' : '#ffffff');
  }
  for (const dot of [...g.children]) if (!keep.has(dot.getAttribute('data-bend'))) dot.remove();
}

function startBendDrag(ev, id, index) {
  if (ev.button !== 0) return;
  ev.preventDefault();
  ev.stopPropagation();
  const dot = ev.currentTarget;
  const it = itemById(id);
  if (!it || !Array.isArray(it.points) || !it.points[index]) return;
  pushUndo();
  try { dot.setPointerCapture(ev.pointerId); } catch { /* no capture */ }
  let moved = false;
  const move = (e) => {
    const at = toWorld(e);
    // A point a person drags is theirs: it no longer follows a cable point.
    it.points[index] = { x: Math.round(at.x), y: Math.round(at.y) };
    moved = true;
    refreshLinkPositions();
  };
  const up = () => {
    dot.removeEventListener('pointermove', move);
    dot.removeEventListener('pointerup', up);
    dot.removeEventListener('pointercancel', up);
    if (moved) { save(); render(); }
  };
  dot.addEventListener('pointermove', move);
  dot.addEventListener('pointerup', up);
  dot.addEventListener('pointercancel', up);
}

// NetCraft and scripts take the same path as a click on the line.
function bendApi() {
  return {
    add: addBendAt,
    remove: removeBend,
    clear: clearBends,
    routeThrough,
    of: (id) => { const it = itemById(id); return it && it.type === 'arrow' ? bendPointsOf(it) : []; },
  };
}

function setLiveBadge(mode) {
  const el = $('#live');
  if (!el) return;
  el.dataset.state = mode;
  el.textContent = mode === 'live' ? 'live' : mode === 'offline' ? 'sync…' : 'local';
  el.title = mode === 'live'
    ? 'Live: this board is shared with the server, the CLI and agents'
    : mode === 'offline'
      ? 'Server unreachable — edits are saved in this browser and will retry'
      : 'Local only — run node server.js to share this board';
}

function setStatus(text) {
  statusEl.textContent = text;
}

function updateStatus() {
  const b = board();
  if (!b) return;
  refreshHistory();
  const notes = b.items.filter((i) => i.type === 'note').length;
  const boxes = b.items.filter((i) => i.type === 'box').length;
  const writing = b.items.filter((i) => i.type === 'text').length;
  const onSheet = activeLayer() === 'base' ? '' : ` · on the ${sheetName(activeLayer())}`;
  const hints = {
    select: `Drag empty space to select · drag notes to move them · right-click for everything${onSheet}`,
    note: 'Click the board to drop a note, or double-click one to write',
    write: 'Click anywhere to write straight on the board, no note',
    box: 'Drag a box, then drop notes inside it',
    link: 'Drag from one note to another',
    rule: 'Click to place line points · double-click or Enter finishes · the ▾ beside the tool picks the style',
    pen: `Drawing with the ${(PENS[penType] || PENS.pen).name.toLowerCase()} · loop around notes to select them`,
    eraser: 'Drag across ink to lift it',
    pan: 'Drag to move the board',
  };
  const selected = selection.size ? ` · ${selection.size} selected` : '';
  setStatus(`${hints[tool] || ''} · ${notes} notes · ${writing} writing · ${boxes} boxes${selected}`);
}

// ------------------------------------------------------------------- tools

function setTool(next) {
  if (next !== 'rule' && ruleDraft) cancelRule();
  tool = next;
  document.body.dataset.tool = next;
  for (const btn of document.querySelectorAll('.tool[data-tool]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.tool === next));
  }
  if (proTools) proTools.syncToolButtons();
  updateStatus();
}

function makeText(x, y, text = '') {
  return {
    id: uid(), type: 'text', x: Math.round(x), y: Math.round(y), w: 120, h: 42, text, size: 26,
  };
}

function makeNote(x, y, text = '', color = noteColor) {
  return {
    id: uid(),
    type: 'note',
    x: Math.round(x),
    y: Math.round(y),
    w: NOTE_W,
    h: NOTE_H,
    text,
    color,
    rot: Math.round((Math.random() * 3.4 - 1.7) * 10) / 10,
    boxId: null,
  };
}

function deleteSelection() {
  if (!selection.size) return setStatus('Nothing selected to delete.');
  pushUndo();
  const b = board();
  const ids = new Set(selection);
  b.items = b.items.filter((it) => !ids.has(it.id) && !(it.type === 'arrow' && (ids.has(it.from) || ids.has(it.to))));
  for (const it of b.items) {
    if (it.type === 'note' && ids.has(it.boxId)) it.boxId = null;
  }
  selection.clear();
  save();
  render();
}

function combine() {
  const b = board();
  const notes = b.items.filter((i) => i.type === 'note' && selection.has(i.id));
  if (notes.length < 2) return setStatus('Select two or more notes, then press G to combine them.');

  pushUndo();
  const pad = 28;
  const minX = Math.min(...notes.map((n) => n.x)) - pad;
  const minY = Math.min(...notes.map((n) => n.y)) - pad - 10;
  const maxX = Math.max(...notes.map((n) => n.x + n.w)) + pad;
  const maxY = Math.max(...notes.map((n) => n.y + n.h)) + pad;
  const box = {
    id: uid(), type: 'box', x: Math.round(minX), y: Math.round(minY),
    w: Math.round(maxX - minX), h: Math.round(maxY - minY), label: 'group',
  };
  if (activeLayer() !== 'base') box.layer = activeLayer();
  b.items.unshift(box);
  for (const n of notes) n.boxId = box.id;
  selection = new Set([box.id]);
  save();
  render();
  setStatus(`Combined ${notes.length} notes into one box.`);
}

// A box is a merge of notes: uncombine frees them again and lifts the box.
function boxedNotes() {
  const b = board();
  const boxes = new Set(
    b.items
      .filter((i) => i.type === 'box' && layerOf(i) === activeLayer() && selection.has(i.id))
      .map((i) => i.id),
  );
  for (const it of b.items) {
    if (it.type === 'note' && it.boxId && selection.has(it.id)) boxes.add(it.boxId);
  }
  return b.items.filter((i) => i.type === 'note' && i.boxId && boxes.has(i.boxId) && layerOf(i) === activeLayer());
}

function uncombine() {
  const b = board();
  const notes = boxedNotes();
  if (!notes.length) return setStatus('Select a box, or a note inside one, to uncombine it into free items.');
  const boxIds = new Set(notes.map((n) => n.boxId));
  pushUndo();
  for (const n of notes) n.boxId = null;
  b.items = b.items.filter((i) => {
    if (i.type === 'box' && boxIds.has(i.id)) return false;
    if (i.type === 'arrow' && (boxIds.has(i.from) || boxIds.has(i.to))) return false;
    return true;
  });
  selection = new Set(notes.map((n) => n.id));
  save();
  render();
  setStatus(`Uncombined ${notes.length} note${notes.length === 1 ? '' : 's'} — they are free items again.`);
}

function tidy() {
  const b = board();
  const notes = b.items.filter((i) => i.type === 'note' && layerOf(i) === activeLayer() && (selection.size ? selection.has(i.id) : true));
  if (notes.length < 2) return setStatus('Select a few notes (or add more) before tidying.');

  pushUndo();
  notes.sort((a, c) => String(a.text || '').localeCompare(String(c.text || '')));
  const gap = 18;
  const cols = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(notes.length))));
  const x0 = Math.min(...notes.map((n) => n.x));
  const y0 = Math.min(...notes.map((n) => n.y));
  notes.forEach((n, i) => {
    n.x = Math.round(x0 + (i % cols) * (NOTE_W + gap));
    n.y = Math.round(y0 + Math.floor(i / cols) * (NOTE_H + gap));
  });
  save();
  render();
  setStatus(`Sorted and lined up ${notes.length} notes.`);
}

function traceBox(src) {
  if (src.type === 'stroke' && Array.isArray(src.points) && src.points.length) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of src.points) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    return { x: minX, y: minY, w: Math.max(80, maxX - minX), h: Math.max(70, maxY - minY) };
  }
  return { x: src.x || 0, y: src.y || 0, w: Math.max(80, src.w || 190), h: Math.max(70, src.h || 150) };
}

function traceSelection() {
  const sources = [...selection].map(itemById).filter(Boolean);
  if (!sources.length) return setStatus('Select something to trace.');
  pushUndo();
  const made = [];
  for (const src of sources) {
    const box = traceBox(src);
    const w = Math.max(80, box.w);
    const h = Math.max(70, box.h);
    const trace = addItem({
      id: uid(),
      type: 'trace',
      of: { board: board().id, item: src.id },
      x: Math.round(box.x),
      y: Math.round(box.y + box.h + 20),
      w,
      h,
    });
    made.push(trace);
  }
  selection = new Set(made.map((t) => t.id));
  save();
  render();
  setStatus(made.length === 1 ? 'Tracing it — edit the original and this follows.' : `Tracing ${made.length} items.`);
}

function duplicate() {
  if (!selection.size) return setStatus('Nothing selected to copy.');
  pushUndo();
  const b = board();
  const map = new Map();
  for (const it of [...b.items]) {
    if (!selection.has(it.id)) continue;
    if (it.type === 'note' || it.type === 'box' || it.type === 'text' || it.type === 'image' || it.type === 'trace') {
      const copy = { ...it, id: uid(), x: it.x + 28, y: it.y + 28 };
      map.set(it.id, copy.id);
      b.items.push(copy);
    }
  }
  for (const [oldId, newId] of map) {
    const original = b.items.find((i) => i.id === oldId);
    const copy = b.items.find((i) => i.id === newId);
    if (original.type === 'note' && original.boxId && map.has(original.boxId)) {
      copy.boxId = map.get(original.boxId);
    }
  }
  for (const it of [...b.items]) {
    if (it.type !== 'arrow' || !selection.has(it.id)) continue;
    if (map.has(it.from) && map.has(it.to)) {
      b.items.push({ ...it, id: uid(), from: map.get(it.from), to: map.get(it.to) });
    }
  }
  selection = new Set(map.values());
  save();
  render();
  setStatus(`Copied ${map.size} item${map.size === 1 ? '' : 's'}.`);
}

function applyColor(id) {
  noteColor = id;
  colorDot.style.background = palette(id).bg;
  if (colorName) colorName.textContent = palette(id).name;
  closeColorPop();
  const items = board().items.filter((i) => (i.type === 'note' || i.type === 'box') && selection.has(i.id));
  if (items.length) {
    pushUndo();
    for (const it of items) {
      it.color = id;
      delete it.fill; // an imported fill would otherwise win over the palette
    }
    save();
    render();
    setStatus(`Colour ${palette(id).name.toLowerCase()} applied to ${items.length} item${items.length === 1 ? '' : 's'}.`);
  }
  syncColourSwatches(id);
}

function syncColourSwatches(id) {
  for (const swatch of document.querySelectorAll('.swatch')) {
    swatch.setAttribute('aria-pressed', String(swatch.dataset.color === id));
  }
}

// What the right-click menu shows beside Colour…: the one selected item's
// current palette colour, when it has one we can name.
function colourHint() {
  const picked = [...selection].map(itemById).filter((i) => i && (i.type === 'note' || i.type === 'box'));
  if (picked.length !== 1) return '';
  const it = picked[0];
  return it.color && !it.fill ? palette(it.color).name : '';
}

function openColourForSelection() {
  const picked = [...selection].map(itemById).filter((i) => i && (i.type === 'note' || i.type === 'box'));
  if (!picked.length) return setStatus('Select a note or a shape first, then pick a colour.');
  openColorPop(menuPoint ? { left: menuPoint.x - 10, bottom: menuPoint.y } : null);
}

// -------------------------------------------------------------------- view

function zoomAt(clientX, clientY, factor) {
  const b = board();
  const r = stage.getBoundingClientRect();
  const mx = clientX - r.left;
  const my = clientY - r.top;
  const wx = (mx - b.view.x) / b.view.scale;
  const wy = (my - b.view.y) / b.view.scale;
  const next = clampZoom(b.view.scale * factor);
  b.view.scale = next;
  b.view.x = mx - wx * next;
  b.view.y = my - wy * next;
  applyView();
  save();
}

// The room a fit uses: the stage less the dock, the sliders and the top line.
function fitArea() {
  const r = stage.getBoundingClientRect();
  const dockEl = $('#fc-stencil-dock');
  const leftInset = (dockEl && !dockEl.hidden && !dockEl.classList.contains('collapsed') && !dockEl.dataset.floating && window.innerWidth > 640)
    ? Math.round(dockEl.getBoundingClientRect().width + 24)
    : 24;
  const edgeEl = $('#fc-edge-sliders');
  const rightInset = (edgeEl && !edgeEl.hidden && !edgeEl.classList.contains('collapsed') && window.innerWidth > 640) ? 58 : 16;
  const topInset = 24;
  return {
    leftInset,
    rightInset,
    topInset,
    usableW: Math.max(180, r.width - leftInset - rightInset),
    usableH: Math.max(160, r.height - topInset),
  };
}

function fitMarginPct() {
  try { return localStorage.getItem('netcraft.fitMargin') === '0' ? 0 : 5; } catch { return 5; }
}

// A thin frame shows the empty edge a fit keeps. It comes back for a moment
// after each Fit, then fades. A permanent border says nothing new, so it does
// not stay on the map.
let fitFrameTimer = 0;

function fitFrame() {
  let frame = $('#fit-margin');
  if (!frame) {
    frame = document.createElement('div');
    frame.id = 'fit-margin';
    frame.setAttribute('aria-hidden', 'true');
    stage.append(frame);
  }
  return frame;
}

function placeFitFrame() {
  const frame = $('#fit-margin');
  if (!frame || frame.hidden) return;
  const { leftInset, topInset, usableW, usableH } = fitArea();
  const pct = fitMarginPct();
  const px = (usableW * pct) / 100;
  const py = (usableH * pct) / 100;
  frame.style.left = `${Math.round(leftInset + px)}px`;
  frame.style.top = `${Math.round(topInset + py)}px`;
  frame.style.width = `${Math.round(Math.max(0, usableW - px * 2))}px`;
  frame.style.height = `${Math.round(Math.max(0, usableH - py * 2))}px`;
}

// Keep the frame in place while it is on screen (a resize, a dock change).
function drawFitMargin() {
  placeFitFrame();
}

// Show the frame for a moment after a fit, then fade it away.
function flashFitFrame() {
  const frame = fitFrame();
  clearTimeout(fitFrameTimer);
  if (!fitMarginPct()) {
    frame.hidden = true;
    frame.classList.remove('on');
    return;
  }
  frame.hidden = false;
  placeFitFrame();
  frame.classList.remove('on');
  void frame.offsetWidth;
  frame.classList.add('on');
  fitFrameTimer = setTimeout(() => { frame.classList.remove('on'); }, 1600);
}

function fitView() {
  const b = board();
  const { leftInset, topInset, usableW, usableH } = fitArea();
  const bounds = contentBounds();
  if (!bounds) {
    const pageW = 1056;
    const pageH = 816;
    const sc = clamp(Math.min((usableW - 48) / pageW, (usableH - 48) / pageH), 0.35, 1);
    b.view = {
      x: Math.round(leftInset + Math.max(24, (usableW - pageW * sc) / 2)),
      y: Math.round(topInset + Math.max(20, (usableH - pageH * sc) / 2)),
      scale: Math.round(sc * 100) / 100,
      fitted: true,
    };
    render();
    save();
    return;
  }
  // A fit leaves a margin on each side: 5% of that side, or none.
  const marginPct = fitMarginPct();
  const padX = (usableW * marginPct) / 100;
  const padY = (usableH * marginPct) / 100;
  const scale = clamp(
    Math.min((usableW - padX * 2) / Math.max(bounds.w, 1), (usableH - padY * 2) / Math.max(bounds.h, 1)),
    ZOOM_MIN,
    1.0,
  );
  // Below 20% a whole percent is too coarse to show the margin: keep a tenth.
  b.view.scale = scale < 0.2 ? Math.round(scale * 1000) / 1000 : Math.round(scale * 100) / 100;
  b.view.x = Math.round(leftInset + (usableW - bounds.w * b.view.scale) / 2 - bounds.x * b.view.scale);
  b.view.y = Math.round(topInset + (usableH - bounds.h * b.view.scale) / 2 - bounds.y * b.view.scale);
  b.view.fitted = true;
  render();
  save();
  flashFitFrame();
}

// ------------------------------------------------------------- text editing

function placeCaretEnd(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function beginEdit(el, item) {
  if (!el || !item) return;
  const textEl = el.querySelector('.note-text');
  editState = { item, el: textEl, before: item.text || '', snap: snapshot() };
  textEl.contentEditable = 'true';
  textEl.focus();
  placeCaretEnd(textEl);
  textEl.addEventListener('blur', endEdit, { once: true });
  textEl.addEventListener('keydown', inlineEditKeys);
  showInlineRte(item, textEl, item.text || '');
}

function endEdit() {
  if (!editState) return;
  const { item, el, before, snap } = editState;
  editState = null;
  hideInlineRte();
  el.contentEditable = 'false';
  const text = el.textContent.replace(/\u00a0/g, ' ').trim();
  item.text = text;
  if (text !== before) pushUndo(snap);
  save();
  render();
}

// ------------------------------------------------- formatting where you type
// Double-clicking text opens the same basics the dialog offers, right above
// the words: bold, italic, underline, alignment and ink.

function inlineItem() {
  return inlineEdit ? board().items.find((i) => i.id === inlineEdit.item.id) || null : null;
}

function syncInlineRte(item) {
  if (!inlineRte || !item) return;
  const selected = inlineEdit && selectionInside(inlineEdit.el);
  const state = selected ? selectionStyle(inlineEdit.el) : null;
  for (const btn of inlineRte.querySelectorAll('[data-inline]')) {
    const kind = btn.dataset.inline;
    const on = state
      ? state[kind]
      : kind === 'bold' ? Number(item.fontWeight) >= 600
        : kind === 'italic' ? item.fontStyle === 'italic'
          : Boolean(item.underline);
    btn.setAttribute('aria-pressed', String(on));
  }
  const align = ['left', 'center', 'right'].includes(item.align) ? item.align : 'left';
  for (const btn of inlineRte.querySelectorAll('[data-inline-align]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.inlineAlign === align));
  }
  for (const btn of inlineRte.querySelectorAll('.rte-ink')) {
    btn.setAttribute('aria-pressed', String((btn.dataset.ink || '') === (item.ink || '')));
  }
}

function positionInlineRte() {
  if (!inlineRte || inlineRte.hidden || !inlineEdit) return;
  // Docked in a panel: the page places it, not the words.
  if (inlineRte.closest('#nc-panel')) return;
  const r = inlineEdit.el.getBoundingClientRect();
  const w = inlineRte.offsetWidth;
  const h = inlineRte.offsetHeight;
  let left = r.left + r.width / 2 - w / 2;
  let top = r.top - h - 8;
  if (top < 8) top = r.bottom + 8;
  if (top + h > window.innerHeight - 8) top = Math.max(8, window.innerHeight - h - 8);
  inlineRte.style.left = `${Math.max(8, Math.min(left, window.innerWidth - w - 8))}px`;
  inlineRte.style.top = `${top}px`;
}

function showInlineRte(item, el, before) {
  if (!inlineRte || !el || !item) return;
  inlineEdit = { item, el, before };
  inlineRte.hidden = false;
  syncInlineRte(item);
  positionInlineRte();
}

function hideInlineRte() {
  inlineEdit = null;
  if (inlineRte) inlineRte.hidden = true;
}

function applyInlineFormat(kind, value) {
  const item = inlineItem();
  if (!item || !inlineEdit) return;
  const el = inlineEdit.el;
  // With words selected, format just those words. With a bare caret, the
  // buttons keep their old job of styling the whole box.
  if (['bold', 'italic', 'underline', 'ink'].includes(kind) && formatSelection(el, kind, value)) {
    pushUndo();
    const runs = trimRuns(richFromEditor(el, item));
    const text = runsText(runs);
    item.label = text;
    const clean = cleanRich(runs, text);
    if (clean.length) item.rich = clean;
    else delete item.rich;
    save();
    syncInlineRte(item);
    return;
  }
  const patch = {};
  if (kind === 'bold') patch.fontWeight = Number(item.fontWeight) >= 600 ? null : 700;
  else if (kind === 'italic') patch.fontStyle = item.fontStyle === 'italic' ? null : 'italic';
  else if (kind === 'underline') patch.underline = item.underline ? null : true;
  else if (kind === 'align') patch.align = value === 'left' ? null : value;
  else if (kind === 'ink') patch.ink = value || null;
  pushUndo();
  for (const [key, next] of Object.entries(patch)) setItemField(item, key, next);
  if ('fontWeight' in patch) el.style.fontWeight = patch.fontWeight ? '700' : '';
  if ('fontStyle' in patch) el.style.fontStyle = patch.fontStyle || '';
  if ('underline' in patch) el.style.textDecoration = patch.underline ? 'underline' : '';
  if ('align' in patch) el.style.textAlign = patch.align || 'left';
  if ('ink' in patch) el.style.color = patch.ink || '';
  save();
  syncInlineRte(item);
  positionInlineRte();
}

function inlineFormatKeys(e) {
  if (!(e.metaKey || e.ctrlKey)) return false;
  const key = e.key.toLowerCase();
  if (key !== 'b' && key !== 'i' && key !== 'u') return false;
  e.preventDefault();
  e.stopPropagation();
  applyInlineFormat(key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'underline');
  return true;
}

function inlineEditKeys(e) {
  if (inlineFormatKeys(e)) return;
  if (e.key === 'Escape' && inlineEdit) {
    e.preventDefault();
    e.stopPropagation();
    const { el, before } = inlineEdit;
    el.textContent = before;
    el.blur();
  }
}

// ------------------------------------------------------------ edit dialog

function itemWords(item) {
  if (!item) return '';
  return item.type === 'box' ? item.label || '' : item.text || '';
}

// A box label is plain text with one entry per line; list markers are added
// only when it is shown, so the stored label stays clean for editing and sync.
function boxLabelText(item) {
  return listLines(item.label || '', item.list).join('\n');
}

function boxBase(item) {
  return {
    bold: Number(item.fontWeight) >= 600,
    italic: item.fontStyle === 'italic',
    underline: Boolean(item.underline),
    ink: item.ink || '',
  };
}

// Read a contenteditable back into runs. Styles are compared with the box's
// own style, so only the words that were actually changed carry formatting.
function richFromEditor(root, item) {
  const base = boxBase(item);
  const rootColor = getComputedStyle(root).color;
  const baseColor = base.ink || rootColor;
  const styled = new WeakMap();
  const styleOf = (el) => {
    if (styled.has(el)) return styled.get(el);
    const cs = getComputedStyle(el);
    const st = {
      b: Number(cs.fontWeight) >= 600,
      i: cs.fontStyle === 'italic',
      u: `${cs.textDecorationLine || cs.textDecoration || ''}`.includes('underline'),
      c: cs.color,
    };
    styled.set(el, st);
    return st;
  };
  const flat = [];
  let atLineStart = true;
  const add = (text, st) => {
    const value = String(text || '').replace(/\u00a0/g, ' ').replace(/\r\n?/g, '\n');
    if (!value) return;
    const prev = flat[flat.length - 1];
    if (prev && prev.b === st.b && prev.i === st.i && prev.u === st.u && prev.c === st.c) prev.t += value;
    else flat.push({ t: value, ...st });
    atLineStart = value.endsWith('\n');
  };
  const walk = (node, st) => {
    if (node.nodeType === 3) {
      add(node.nodeValue, st);
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.tagName === 'BR') {
      add('\n', st);
      return;
    }
    const own = styleOf(node);
    const block = /^(DIV|P|LI|BLOCKQUOTE|PRE)$/.test(node.tagName);
    if (block && !atLineStart) add('\n', st);
    for (const child of node.childNodes) walk(child, own);
    if (block && !atLineStart) add('\n', own);
  };
  walk(root, styleOf(root));
  const runs = [];
  for (const run of flat) {
    const out = { t: run.t };
    if (run.b !== base.bold) out.b = run.b ? 1 : 0;
    if (run.i !== base.italic) out.i = run.i ? 1 : 0;
    if (run.u !== base.underline) out.u = run.u ? 1 : 0;
    if (run.c !== baseColor && run.c !== rootColor) out.c = run.c;
    const prev = runs[runs.length - 1];
    if (prev && prev.b === out.b && prev.i === out.i && prev.u === out.u && prev.c === out.c) prev.t += out.t;
    else runs.push(out);
  }
  return normalizeRuns(runs);
}

function selectionInside(el) {
  const sel = window.getSelection();
  return Boolean(sel && sel.rangeCount && !sel.isCollapsed
    && el.contains(sel.anchorNode) && el.contains(sel.focusNode));
}

function selectionStyle(el) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return { bold: false, italic: false, underline: false };
  const node = sel.anchorNode;
  const host = node && node.nodeType === 1 ? node : node && node.parentElement;
  if (!host || !el.contains(host)) return { bold: false, italic: false, underline: false };
  const cs = getComputedStyle(host);
  return {
    bold: Number(cs.fontWeight) >= 600,
    italic: cs.fontStyle === 'italic',
    underline: `${cs.textDecorationLine || cs.textDecoration || ''}`.includes('underline'),
  };
}

// Wrap just the selected words in a span. execCommand is unreliable across
// browsers (and needs focus), so the range is wrapped directly; the spans are
// read back into runs when editing ends and are never stored as HTML.
function formatSelection(el, kind, value) {
  if (!selectionInside(el)) return false;
  const sel = window.getSelection();
  const range = sel.getRangeAt(0);
  const span = document.createElement('span');
  if (kind === 'bold') {
    span.style.fontWeight = selectionStyle(el).bold ? '400' : '700';
  } else if (kind === 'italic') {
    span.style.fontStyle = selectionStyle(el).italic ? 'normal' : 'italic';
  } else if (kind === 'underline') {
    span.style.textDecoration = selectionStyle(el).underline ? 'none' : 'underline';
  } else if (kind === 'ink') {
    span.style.color = value || getComputedStyle(el).color;
  } else {
    return false;
  }
  try {
    range.surroundContents(span);
  } catch {
    const frag = range.extractContents();
    span.appendChild(frag);
    range.insertNode(span);
  }
  const back = document.createRange();
  back.selectNodeContents(span);
  sel.removeAllRanges();
  sel.addRange(back);
  return true;
}

function setItemField(item, key, value) {
  if (value === undefined || value === null || value === '' || value === false) delete item[key];
  else item[key] = value;
}

function dialogRich() {
  return editTarget && editTarget.type === 'box' && editDialog.open ? editRich : null;
}

function selectRichAll(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function syncDialogRte() {
  if (!dialogRich()) return;
  const state = selectionStyle(editRich);
  for (const kind of ['bold', 'italic', 'underline']) {
    const btn = $(`#rte-${kind}`);
    if (btn) btn.setAttribute('aria-pressed', String(state[kind]));
  }
}

function selectRteInk(colour) {
  if (!rteInks) return;
  for (const btn of rteInks.querySelectorAll('.rte-ink')) {
    btn.setAttribute('aria-pressed', String((btn.dataset.ink || '') === colour));
  }
  editDialog.dataset.ink = colour;
  const rich = dialogRich();
  if (rich) {
    // A bare caret means the whole label, as it did before rich text.
    if (!selectionInside(rich)) selectRichAll(rich);
    formatSelection(rich, 'ink', colour);
  }
}

function buildRteInks(item) {
  if (!rteInks) return;
  rteInks.textContent = '';
  const auto = document.createElement('button');
  auto.type = 'button';
  auto.className = 'rte-ink auto';
  auto.dataset.ink = '';
  auto.textContent = 'Auto';
  auto.title = 'Use the paper\u2019s own ink';
  auto.addEventListener('click', () => selectRteInk(''));
  rteInks.appendChild(auto);
  for (const ink of INKS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rte-ink';
    btn.dataset.ink = ink.color;
    btn.title = ink.name;
    btn.style.background = ink.color;
    btn.addEventListener('click', () => selectRteInk(ink.color));
    rteInks.appendChild(btn);
  }
  for (const btn of rteInks.querySelectorAll('.rte-ink')) {
    btn.setAttribute('aria-pressed', String((btn.dataset.ink || '') === (item.ink || '')));
  }
}

function syncAlignButtons(align) {
  editDialog.dataset.align = align;
  for (const btn of document.querySelectorAll('[data-align]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.align === align));
  }
}

function renderShapeFillRow(item) {
  const can = item?.type === 'box' && !item.material;
  shapeFillRow.hidden = !can;
  if (!can) return;
  shapeFillThumb.style.backgroundImage = dialogFill?.img ? `url("${dialogFill.img}")` : '';
  shapeFillNote.textContent = dialogFill?.img
    ? `Image ${dialogFill.imgW || '?'}×${dialogFill.imgH || '?'} px behind the label.`
    : 'No image behind this label.';
  shapeFillFit.value = dialogFill?.fit || 'fill';
  shapeFillFit.disabled = !dialogFill?.img;
  shapeFillClear.disabled = !dialogFill?.img;
}

function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

async function useShapeImageFile(file) {
  if (!file || !String(file.type).startsWith('image/')) return setStatus('That file is not an image.');
  let meta;
  try {
    meta = await normaliseImage(await readImageFile(file));
  } catch {
    return setStatus('That image could not be read.');
  }
  if (editDialog.open && shapeImageOwner === 'dialog' && editTarget) {
    dialogFill = { img: meta.src, imgW: meta.w, imgH: meta.h, fit: dialogFill?.fit || 'fill' };
    dialogFillDirty = true;
    renderShapeFillRow(editTarget);
    return;
  }
  const it = itemById(shapeImageOwner);
  if (!it || it.type !== 'box' || it.material) return;
  pushUndo();
  it.img = meta.src;
  it.imgW = meta.w;
  it.imgH = meta.h;
  it.imgFit = it.imgFit || 'fill';
  save();
  render();
  setStatus('Image placed behind the shape — right-click to stretch, tile or fit it.');
}

function chooseShapeImage(owner) {
  shapeImageOwner = owner;
  shapeImageInput.value = '';
  shapeImageInput.click();
}

function setShapeImageFit(it, fit) {
  if (!it?.img) return;
  pushUndo();
  it.imgFit = fit;
  save();
  render();
  setStatus(`Shape image set to ${fit === 'fill' ? 'fill (crop)' : fit === 'whole' ? 'whole image' : fit === 'centre' ? 'centre at size' : fit}.`);
}

function clearShapeImage(it) {
  if (!it?.img) return;
  pushUndo();
  delete it.img;
  delete it.imgW;
  delete it.imgH;
  delete it.imgFit;
  save();
  render();
  setStatus('Shape image removed.');
}

function openEditDialog(item) {
  if (!item || !['note', 'box', 'text'].includes(item.type)) return;
  editTarget = item;
  editWhat.textContent = item.type === 'box'
    ? (item.shape ? `Shape label · ${FLOW_SHAPES[item.shape] || 'shape'}` : 'Box label')
    : item.type === 'note' ? 'Note text — the look applies to the whole note' : 'Writing straight on the board';
  const richMode = item.type === 'box';
  editText.style.display = richMode ? 'none' : '';
  editRich.style.display = richMode ? '' : 'none';
  if (richMode) {
    const runs = cleanRich(item.rich, item.label || '');
    editRich.innerHTML = runsToHtml(runs.length ? runs : [{ t: item.label || '' }], boxBase(item));
    // The editor starts from the box's own style, so selecting words shows and
    // toggles the styles that are actually on the board.
    editRich.style.fontWeight = item.fontWeight ? String(item.fontWeight) : '';
    editRich.style.fontStyle = item.fontStyle || '';
    editRich.style.textDecoration = item.underline ? 'underline' : '';
    editRich.style.color = item.ink || '';
    editRich.dataset.placeholder = 'Write the label\u2026';
  } else {
    editText.value = itemWords(item);
    editText.placeholder = item.type === 'note' ? 'Write it here\u2026' : 'Write it here\u2026';
  }

  $('#rte-bold').setAttribute('aria-pressed', String(Number(item.fontWeight) >= 600));
  $('#rte-italic').setAttribute('aria-pressed', String(item.fontStyle === 'italic'));
  $('#rte-underline').setAttribute('aria-pressed', String(Boolean(item.underline)));
  const align = ['left', 'center', 'right'].includes(item.align) ? item.align : 'left';
  syncAlignButtons(align);

  const sizes = item.type === 'text'
    ? [12, 14, 17, 20, 26, 32, 40, 52, 64]
    : item.type === 'box' ? [9, 11, 13, 15, 17, 20, 24, 28, 32] : [10, 12, 14, 17, 20, 24, 30, 36];
  const base = item.type === 'text' ? 26 : item.type === 'box' ? (item.shape ? 15 : 16) : 17;
  const current = Math.round(Number(item.type === 'text' ? item.size : item.fontSize) || base);
  rteSize.textContent = '';
  for (const size of [...new Set([...sizes, current])].sort((a, b) => a - b)) {
    const opt = document.createElement('option');
    opt.value = String(size);
    opt.textContent = `${size} px`;
    rteSize.appendChild(opt);
  }
  rteSize.value = String(current);
  rteListWrap.style.display = item.type === 'box' ? '' : 'none';
  if (!rteList.options.length) {
    for (const [id, name] of LIST_STYLES) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = name;
      rteList.appendChild(opt);
    }
  }
  rteList.value = item.type === 'box' && item.list ? item.list : '';
  rteList.disabled = item.type !== 'box';
  editDialog.dataset.ink = item.ink || '';
  buildRteInks(item);
  dialogFill = item.type === 'box' && !item.material && item.img
    ? { img: item.img, imgW: item.imgW, imgH: item.imgH, fit: item.imgFit || 'fill' }
    : null;
  dialogFillDirty = false;
  renderShapeFillRow(item);
  editDialog.showModal();
  if (richMode) {
    editRich.focus();
    placeCaretEnd(editRich);
  } else {
    editText.focus();
    editText.setSelectionRange(editText.value.length, editText.value.length);
  }
}

function applyEditDialog() {
  // Live sync can replace the item objects while the dialog is open, so find
  // the item again by id instead of writing to the copy the menu handed over.
  const wanted = editTarget;
  editTarget = null;
  const item = wanted ? board().items.find((i) => i.id === wanted.id) : null;
  if (!item) return;
  const type = item.type;
  let richRuns = [];
  let words = editText.value;
  if (type === 'box') {
    const runs = trimRuns(richFromEditor(editRich, item));
    words = runsText(runs);
    richRuns = cleanRich(runs, words);
  }
  const bold = $('#rte-bold').getAttribute('aria-pressed') === 'true';
  const italic = $('#rte-italic').getAttribute('aria-pressed') === 'true';
  const underline = $('#rte-underline').getAttribute('aria-pressed') === 'true';
  const align = editDialog.dataset.align || 'left';
  const ink = editDialog.dataset.ink || '';
  const base = type === 'text' ? 26 : type === 'box' ? (item.shape ? 15 : 16) : 17;
  const size = Math.round(Number(rteSize.value) || base);

  pushUndo();
  if (type !== 'box') {
    setItemField(item, 'fontWeight', bold ? 700 : null);
    setItemField(item, 'fontStyle', italic ? 'italic' : null);
    setItemField(item, 'underline', underline ? true : null);
    setItemField(item, 'ink', ink || null);
  }
  setItemField(item, 'align', align === 'left' ? null : align);
  if (type === 'text') {
    item.size = size;
    item.text = words;
  } else if (type === 'note') {
    item.text = words;
    setItemField(item, 'fontSize', size === 17 ? null : size);
  } else {
    item.label = words;
    if (richRuns.length) item.rich = richRuns;
    else delete item.rich;
    setItemField(item, 'list', type === 'box' ? (rteList.value || null) : null);
    setItemField(item, 'fontSize', size === base ? null : size);
    if (!item.material && dialogFillDirty) {
      if (dialogFill?.img) {
        item.img = dialogFill.img;
        item.imgW = dialogFill.imgW;
        item.imgH = dialogFill.imgH;
        item.imgFit = dialogFill.fit || 'fill';
      } else {
        delete item.img;
        delete item.imgW;
        delete item.imgH;
        delete item.imgFit;
      }
    }
  }
  if (type === 'text' && !words.trim()) {
    board().items = board().items.filter((i) => i.id !== item.id);
    selection.delete(item.id);
  }
  save();
  render();
  setStatus(`Saved the ${type === 'box' ? 'label' : type === 'note' ? 'note' : 'writing'}.`);
}

function beginLabelEdit(el, item) {
  const label = el.querySelector('.box-label');
  const before = item.label || '';
  const snap = snapshot();
  // Edit the raw words (and their runs), not the list markers.
  const rich = cleanRich(item.rich, before);
  const beforeRich = rich;
  label.innerHTML = runsToHtml(rich.length ? rich : [{ t: before }], boxBase(item));
  label.contentEditable = 'true';
  label.focus();
  placeCaretEnd(label);
  showInlineRte(item, label, before);
  const done = () => {
    hideInlineRte();
    label.contentEditable = 'false';
    // The board can go away while a label is being edited; don't render it back.
    if (!board().items.some((x) => x.id === item.id)) return;
    const runs = trimRuns(richFromEditor(label, item));
    const text = runsText(runs);
    item.label = text;
    const clean = cleanRich(runs, text);
    if (clean.length) item.rich = clean;
    else delete item.rich;
    if (text !== before || !runsEqual(clean, beforeRich)) pushUndo(snap);
    save();
    render();
  };
  label.addEventListener('blur', done, { once: true });
  label.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (inlineFormatKeys(ev)) return;
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (ev.shiftKey) document.execCommand('insertText', false, '\n');
      else label.blur();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      label.textContent = before;
      label.blur();
    }
  });
}

// -------------------------------------------------------------- interaction

function startPan(e) {
  drag = {
    mode: 'pan',
    startClient: { x: e.clientX, y: e.clientY },
    view: { x: board().view.x, y: board().view.y },
  };
  document.body.classList.add('panning');
}

function selectDown(e, itemEl) {
  const b = board();
  if (itemEl) {
    const id = itemEl.dataset.id;
    if (e.shiftKey) {
      if (selection.has(id)) selection.delete(id);
      else selection.add(id);
    } else if (!selection.has(id)) {
      selection.clear();
      selection.add(id);
    }
    applySelection();
    if (selection.has(id)) startMove(e);
    return;
  }
  if (!e.shiftKey) selection.clear();
  startMarquee(e);
  applySelection();
  if (b.items.length === 0) setStatus('Empty board — press N and click to start writing.');
}

function startMove(e) {
  const b = board();
  const ids = new Set(selection);
  const carried = new Set();
  for (const it of b.items) {
    if (it.type !== 'box' || !ids.has(it.id)) continue;
    const isHolder = Boolean((it.container || it.shape === 'swimlane') && it.holdInside !== false);
    for (const child of b.items) {
      if (ids.has(child.id) || child.type === 'arrow' || child.type === 'stroke') continue;
      if (it.holdInside !== false && child.boxId === it.id) {
        ids.add(child.id);
        carried.add(child.id);
      } else if (isHolder && child.w != null && child.h != null && layerOf(child) === layerOf(it)) {
        const cx = child.x + child.w / 2;
        const cy = child.y + child.h / 2;
        if (cx >= it.x && cx <= it.x + it.w && cy >= it.y && cy <= it.y + it.h) {
          ids.add(child.id);
          carried.add(child.id);
        }
      }
    }
  }
  drag = {
    mode: 'move',
    start: toWorld(e),
    ids: [...ids],
    carried,
    origin: new Map(),
    pushed: false,
    moved: false,
  };
  for (const id of ids) {
    const it = itemById(id);
    if (it && it.type !== 'arrow' && it.type !== 'stroke') {
      drag.origin.set(id, { x: it.x, y: it.y, w: it.w || 0, h: it.h || 0 });
    }
  }
  document.body.classList.add('dragging');
}

function drawSnapGuides(guides) {
  if (!guides || !guides.length) {
    previewSvg.innerHTML = '';
    return;
  }
  const strokeW = Math.max(1, 1.4 / board().view.scale);
  const dash = `${round1(5 / board().view.scale)} ${round1(4 / board().view.scale)}`;
  previewSvg.innerHTML = guides.map((g) => (
    g.axis === 'x'
      ? `<line x1="${round1(g.pos)}" y1="${round1(g.start)}" x2="${round1(g.pos)}" y2="${round1(g.end)}" stroke="#0078d4" stroke-width="${strokeW}" stroke-dasharray="${dash}" opacity="0.85"/>`
      : `<line x1="${round1(g.start)}" y1="${round1(g.pos)}" x2="${round1(g.end)}" y2="${round1(g.pos)}" stroke="#0078d4" stroke-width="${strokeW}" stroke-dasharray="${dash}" opacity="0.85"/>`
  )).join('');
}

function moveDrag(e) {
  if (!drag.pushed) {
    pushUndo();
    drag.pushed = true;
  }
  const p = toWorld(e);
  let dx = p.x - drag.start.x;
  let dy = p.y - drag.start.y;
  if (Math.abs(dx) + Math.abs(dy) > 1) drag.moved = true;

  // Smart alignment guides against neighbor edges/centers (hold Alt to free-place)
  const threshold = 8 / board().view.scale;
  let snappedX = false;
  let snappedY = false;
  if (!e.altKey) {
    const snap = computeSnapGuides(drag.ids, drag.origin, dx, dy, board().items, layerOf, activeLayer(), threshold);
    dx = snap.dx;
    dy = snap.dy;
    snappedX = snap.snappedX;
    snappedY = snap.snappedY;
    drawSnapGuides(snap.guides);
  } else {
    previewSvg.innerHTML = '';
  }

  // Fallback to pin-dot grid snap on axes that didn't align to a neighbor guide
  const first = drag.origin.values().next().value;
  if (first && !e.altKey) {
    if (!snappedX) {
      const snapX = Math.round((first.x + dx) / SNAP) * SNAP;
      if (Math.abs(snapX - (first.x + dx)) < threshold) dx = snapX - first.x;
    }
    if (!snappedY) {
      const snapY = Math.round((first.y + dy) / SNAP) * SNAP;
      if (Math.abs(snapY - (first.y + dy)) < threshold) dy = snapY - first.y;
    }
  }
  for (const [id, from] of drag.origin) {
    const it = itemById(id);
    if (!it) continue;
    it.x = Math.round(from.x + dx);
    it.y = Math.round(from.y + dy);
  }
  // only the items being carried and the links touching them are touched
  applyPositions(drag.ids);
}

function startResize(e, noteEl) {
  const it = itemById(noteEl.dataset.id);
  if (!it) return;
  // A locked size stays: the corner does nothing.
  if (it.sizeLocked) return setStatus('The size of this object is locked. Unlock it in its menu.');
  drag = { mode: 'resize', item: it, start: toWorld(e), w: it.w, h: it.h, pushed: false };
}

function resizeDrag(e) {
  if (!drag.pushed) {
    pushUndo();
    drag.pushed = true;
    // A hand that drags the corner chose this size, so NetCraft keeps it and a
    // poll does not put the panel default back over it.
    if (drag.item.type === 'box') drag.item.sizePicked = true;
  }
  const p = toWorld(e);
  const it = drag.item;
  it.w = Math.max(110, Math.round(drag.w + (p.x - drag.start.x)));
  it.h = Math.max(80, Math.round(drag.h + (p.y - drag.start.y)));
  const el = noteEls.get(it.id) || boxEls.get(it.id) || imageEls.get(it.id);
  if (el) {
    el.style.width = `${it.w}px`;
    el.style.height = `${it.h}px`;
    el.style.transform = `translate3d(${it.x}px, ${it.y}px, 0) rotate(${tiltOf(it)}deg)`;
  }
  if (it.type === 'box') drawShapes(board());
  refreshLinkPositions();
}

// Preset steps for people who would rather not drag a corner, and for touch.
function resizeSelection(factor) {
  const b = board();
  const items = b.items.filter((i) => selection.has(i.id) && (i.type === 'note' || i.type === 'box' || i.type === 'image'));
  if (!items.length) return setStatus('Select a note, a box or a picture to change its size.');
  pushUndo();
  for (const it of items) {
    if (it.sizeLocked) continue;
    const minW = it.type === 'note' ? 110 : 48;
    const minH = it.type === 'note' ? 80 : 48;
    const cx = it.x + it.w / 2;
    const cy = it.y + it.h / 2;
    it.w = Math.max(minW, Math.round(it.w * factor));
    it.h = Math.max(minH, Math.round(it.h * factor));
    it.x = Math.round(cx - it.w / 2);
    it.y = Math.round(cy - it.h / 2);
    // A size set by hand stays: NetCraft does not put the default back.
    if (it.type === 'box') it.sizePicked = true;
  }
  save();
  render();
  setStatus(factor > 1 ? 'Made bigger — drag the corner for anything in between.' : 'Made smaller — drag the corner for anything in between.');
}

// ------------------------------------------------------------------- stack

// Painting goes by kind — pictures, boxes, notes, writing, ink, links — so an
// item can only be reordered among its own kind. That is the pile it sits in:
// a note behind the other notes, a box under the notes it holds.
const STACK_KINDS = ['image', 'box', 'note', 'text', 'stroke', 'arrow'];

function restack(container, els) {
  if (!container || !els.length) return;
  const now = [...container.children];
  if (now.length === els.length && now.every((el, i) => el === els[i])) return;
  for (const el of els) container.appendChild(el);
}

function applyStackOrder(b) {
  const byKind = (type, elsMap) => {
    const buckets = new Map();
    for (const it of b.items) {
      if (it.type !== type) continue;
      const el = elsMap.get(it.id);
      if (!el) continue;
      const layer = layerOf(it);
      if (!buckets.has(layer)) buckets.set(layer, []);
      buckets.get(layer).push(el);
    }
    return buckets;
  };
  for (const [type, elsMap, key] of [
    ['image', imageEls, 'images'],
    ['box', boxEls, 'boxes'],
    ['note', noteEls, 'notes'],
    ['text', textEls, 'texts'],
    ['stroke', inkEls, 'ink'],
  ]) {
    for (const [layer, els] of byKind(type, elsMap)) restack(sheetWorld(layer)[key], els);
  }
  // boxes draw as a shape too, in the same pile as the box element
  for (const [layer, els] of byKind('box', shapeEls)) restack(sheetWorld(layer).shapes, els);
  const links = new Map();
  for (const it of b.items) {
    if (it.type !== 'arrow') continue;
    const parts = linkEls.get(it.id);
    if (!parts) continue;
    const layer = layerOf(it);
    if (!links.has(layer)) links.set(layer, []);
    links.get(layer).push(parts.curve, parts.head);
  }
  for (const [layer, els] of links) restack(sheetWorld(layer).links, els);
}

// The restack itself, by id, so the menu, the keyboard and window.CraftBoard all
// take the same path.
function restackItems(ids, mode) {
  const set = ids instanceof Set ? ids : new Set(ids);
  const items = board().items;
  if (!set.size) return { moved: false, reason: 'empty' };
  if (!items.some((it) => set.has(it.id))) return { moved: false, reason: 'missing' };
  const nextItems = items.slice();
  for (const type of STACK_KINDS) {
    const slots = [];
    items.forEach((it, i) => { if (it.type === type) slots.push(i); });
    const seq = slots.map((i) => items[i]);
    if (!seq.some((it) => set.has(it.id))) continue;
    const next = seq.slice();
    if (mode === 'front' || mode === 'back') {
      const picked = next.filter((it) => set.has(it.id));
      const rest = next.filter((it) => !set.has(it.id));
      next.splice(0, next.length, ...(mode === 'front' ? [...rest, ...picked] : [...picked, ...rest]));
    } else if (mode === 'forward') {
      for (let i = next.length - 2; i >= 0; i -= 1) {
        if (set.has(next[i].id) && !set.has(next[i + 1].id)) [next[i], next[i + 1]] = [next[i + 1], next[i]];
      }
    } else {
      for (let i = 1; i < next.length; i += 1) {
        if (set.has(next[i].id) && !set.has(next[i - 1].id)) [next[i], next[i - 1]] = [next[i - 1], next[i]];
      }
    }
    slots.forEach((slot, k) => { nextItems[slot] = next[k]; });
  }
  if (nextItems.every((it, i) => it === items[i])) {
    return { moved: false, reason: 'end' };
  }
  pushUndo();
  board().items = nextItems;
  save();
  render();
  return { moved: true };
}

function reorderSelection(mode) {
  if (!selection.size) return setStatus('Select something to move in the stack.');
  const res = restackItems(selection, mode);
  if (!res.moved) {
    return setStatus(res.reason === 'end'
      ? (mode === 'front' || mode === 'forward' ? 'Already at the front.' : 'Already at the back.')
      : 'Nothing here to restack.');
  }
  setStatus({
    front: 'Brought to the front of its stack.',
    forward: 'Brought forward one step.',
    backward: 'Sent back one step.',
    back: 'Sent to the back, just above the board.',
  }[mode]);
}

// Used by window.CraftBoard: a selection made by id, not by pointer.
function selectIds(ids) {
  selection = new Set((ids || []).filter((id) => itemById(id)));
  applySelection();
}

// Drop an item's elements so the next render builds them again — needed when an
// item moves between the board and a sheet, because they live in different DOM.
function forgetItem(id) {
  for (const map of [noteEls, boxEls, textEls, imageEls, inkEls, shapeEls]) {
    const el = map.get(id);
    if (!el) continue;
    el.remove();
    map.delete(id);
  }
  const parts = linkEls.get(id);
  if (parts) {
    parts.curve.remove();
    parts.head.remove();
    if (parts.dot) parts.dot.remove();
    if (parts.hit) parts.hit.remove();
    if (parts.labelG) parts.labelG.remove();
    linkEls.delete(id);
  }
}

function setItemLayer(it, layer) {
  if (!sheetOf(board(), layer)) throw new Error('no sheet with that id');
  if (layer === 'base') delete it.layer;
  else it.layer = layer;
  forgetItem(it.id);
}

// Right-click → make a note (or anything selected) part of the tracing paper or
// clear film. The sheet is switched on so the item does not just disappear.
function copySelectionToSheet(layer, side = 'front') {
  const b = board();
  const sheet = sheetOf(b, layer);
  if (!sheet) return;
  const bundle = bundleSelection();
  if (!bundle || !bundle.items.length) return;
  const raw = b.items.filter((it) => bundle.rawIds.has(it.id));
  const idMap = new Map(raw.map((it) => [it.id, uid()]));
  const targetSide = layer === 'base' ? 'front' : (side === 'back' ? 'back' : 'front');
  pushUndo();
  const created = [];
  for (const orig of raw) {
    const copy = JSON.parse(JSON.stringify(orig));
    copy.id = idMap.get(orig.id);
    if (layer === 'base') {
      delete copy.layer;
      delete copy.side;
    } else {
      copy.layer = layer;
      if (targetSide === 'back') copy.side = 'back';
      else delete copy.side;
    }
    if (copy.boxId && idMap.has(copy.boxId)) copy.boxId = idMap.get(copy.boxId);
    if (copy.type === 'arrow') {
      if (copy.from && idMap.has(copy.from)) copy.from = idMap.get(copy.from);
      if (copy.to && idMap.has(copy.to)) copy.to = idMap.get(copy.to);
    }
    b.items.push(copy);
    boardIndex.onAdd(b, copy);
    created.push(copy.id);
  }
  if (layer !== 'base') {
    if (!sheet.shown) sheet.shown = true;
    sheet.side = targetSide;
    b.sheet = layer;
  }
  selection = new Set(created);
  save();
  render();
  const sideLabel = layer !== 'base' && targetSide === 'back' ? ' (Back side — Front stays locked)' : '';
  const targetLabel = layer === 'base' ? 'the board' : `${sheet.name.toLowerCase()}${sideLabel}`;
  setStatus(`Copied ${created.length} item${created.length === 1 ? '' : 's'} to ${targetLabel}.`);
}

function commitSheetToBoard(fromLayer, move = false) {
  const b = board();
  if (!fromLayer || fromLayer === 'base') return;
  const srcItems = b.items.filter((it) => layerOf(it) === fromLayer);
  if (!srcItems.length) return setStatus(`Nothing on ${sheetName(fromLayer)} yet.`);
  pushUndo();
  if (move) {
    for (const it of srcItems) {
      delete it.layer;
      forgetItem(it.id);
    }
    setStatus(`Moved ${srcItems.length} item${srcItems.length === 1 ? '' : 's'} from ${sheetName(fromLayer)} to the board.`);
  } else {
    const idMap = new Map(srcItems.map((it) => [it.id, uid()]));
    for (const orig of srcItems) {
      const copy = JSON.parse(JSON.stringify(orig));
      copy.id = idMap.get(orig.id);
      delete copy.layer;
      if (copy.boxId && idMap.has(copy.boxId)) copy.boxId = idMap.get(copy.boxId);
      if (copy.type === 'arrow') {
        if (copy.from && idMap.has(copy.from)) copy.from = idMap.get(copy.from);
        if (copy.to && idMap.has(copy.to)) copy.to = idMap.get(copy.to);
      }
      b.items.push(copy);
      boardIndex.onAdd(b, copy);
    }
    setStatus(`Copied ${srcItems.length} item${srcItems.length === 1 ? '' : 's'} from ${sheetName(fromLayer)} to the board.`);
  }
  save();
  render();
}

// Turn a set of marks into one transparent picture object. This is the "merge"
// step: a sheet or a selection can keep its look but stop being loose items.
// With layer "base" the picture is permanent on the board; keeping the sheet's
// id leaves it as an overlay that can still be switched on and off.
async function flattenItems(ids, options = {}) {
  const b = board();
  const wanted = [...new Set(ids || [])].filter((id) => itemById(id));
  if (!wanted.length) {
    setStatus('Nothing to merge here yet.');
    return null;
  }
  const layer = options.layer && sheetOf(b, options.layer) ? options.layer : 'base';
  let png;
  try {
    png = await itemsPng(wanted, { pad: 26 });
  } catch {
    setStatus('Could not merge these items into a picture.');
    return null;
  }
  pushUndo();
  if (options.remove !== false) {
    const drop = new Set(wanted);
    b.items = b.items.filter((it) => !drop.has(it.id));
    for (const id of drop) forgetItem(id);
  }
  const image = {
    id: uid(),
    type: 'image',
    src: png.dataUrl,
    x: png.x,
    y: png.y,
    w: png.width,
    h: png.height,
    origin: { board: b.id, at: new Date().toISOString(), by: authorName() },
  };
  if (layer !== 'base') {
    image.layer = layer;
    if (sheetOf(b, layer)?.side === 'back') image.side = 'back';
  }
  b.items.push(image);
  boardIndex.onAdd(b, image);
  selection = new Set([image.id]);
  save();
  render();
  const where = layer === 'base' ? 'the board' : sheetName(layer);
  setStatus(`Merged ${png.count} item${png.count === 1 ? '' : 's'} into one picture on ${where}.`);
  return image;
}

// The paper becomes real marks on the board; the sheet itself is hidden after.
function makeSheetPermanent(layer = activeLayer()) {
  const b = board();
  if (!layer || layer === 'base') {
    return setStatus('Pick the Tracing paper or Clear film tab first — that sheet is what becomes permanent.');
  }
  const sheet = sheetOf(b, layer);
  const count = b.items.filter((it) => layerOf(it) === layer).length;
  if (!sheet || !count) return setStatus(`Nothing on ${sheetName(layer)} to make permanent yet.`);
  commitSheetToBoard(layer, true);
  sheet.shown = false;
  b.sheet = 'base';
  selection.clear();
  save();
  render();
  setStatus(`Made ${count} item${count === 1 ? '' : 's'} from ${sheet.name} permanent on the board — the sheet is hidden.`);
}

// One picture of the whole sheet. On the board it is permanent; on the sheet it
// is an overlay that the sheet toggle still hides and shows.
async function flattenSheet(layer = activeLayer(), options = {}) {
  const b = board();
  if (!layer || layer === 'base') {
    return setStatus('Pick the Tracing paper or Clear film tab first — that sheet is what gets merged.');
  }
  const sheet = sheetOf(b, layer);
  const items = b.items.filter((it) => layerOf(it) === layer);
  if (!sheet || !items.length) return setStatus(`Nothing on ${sheetName(layer)} to merge yet.`);
  const toBoard = Boolean(options.toBoard);
  const merged = await flattenItems(items.map((it) => it.id), { layer: toBoard ? 'base' : layer });
  if (!merged) return;
  sheet.shown = !toBoard;
  b.sheet = toBoard ? 'base' : layer;
  save();
  render();
  setStatus(toBoard
    ? `Merged ${sheet.name} into one permanent picture on the board — the sheet is hidden.`
    : `Merged ${sheet.name} into one picture overlay — switch the sheet off to hide it.`);
}

function mergeAllSheets() {
  const b = board();
  const moving = b.items.filter((it) => layerOf(it) !== 'base');
  if (!moving.length) return setStatus('The sheets are empty — there is nothing to merge into the board.');
  pushUndo();
  for (const it of moving) {
    delete it.layer;
    delete it.side;
    forgetItem(it.id);
  }
  for (const sheet of b.sheets) if (sheet.kind !== 'board') sheet.shown = false;
  b.sheet = 'base';
  selection.clear();
  save();
  render();
  setStatus(`Merged ${moving.length} item${moving.length === 1 ? '' : 's'} from every sheet onto the board.`);
}

async function flattenSelection() {
  if (!selection.size) return setStatus('Select the section you want to merge first.');
  const count = selection.size;
  const merged = await flattenItems([...selection], { layer: 'base' });
  if (merged) setStatus(`Merged ${count} selected item${count === 1 ? '' : 's'} into one picture on the board.`);
}

function carrySheetToHolder(layer) {
  const b = board();
  const sheetItems = b.items.filter((it) => layerOf(it) === layer);
  if (!sheetItems.length) return setStatus(`Nothing on ${sheetName(layer)} to carry.`);
  selection = new Set(sheetItems.map((it) => it.id));
  if (studioDock) {
    studioDock.copyToHolder();
    setStatus(`Saved ${sheetName(layer)} (${sheetItems.length} items) to Holder — switch to any board and pull it back!`);
  }
}

function moveSelectionToSheet(layer, side = 'front') {
  const b = board();
  const sheet = sheetOf(b, layer);
  if (!sheet) return;
  const items = [...selection].map(itemById).filter(Boolean);
  if (!items.length) return;
  const targetSide = layer === 'base' ? 'front' : (side === 'back' ? 'back' : 'front');
  pushUndo();
  for (const it of items) {
    setItemLayer(it, layer);
    if (layer !== 'base' && targetSide === 'back') it.side = 'back';
    else delete it.side;
  }
  if (layer !== 'base') {
    if (!sheet.shown) sheet.shown = true;
    sheet.side = targetSide;
    b.sheet = layer;
  }
  save();
  render();
  if (layer === 'base') {
    setStatus(items.length === 1 ? 'Put it back on the board.' : `Put ${items.length} items back on the board.`);
  } else {
    const name = sheet.name.toLowerCase();
    const sideHint = targetSide === 'back' ? ' (Back side — Front layout stays locked)' : '';
    setStatus(items.length === 1
      ? `Moved it to ${name}${sideHint}.`
      : `Moved ${items.length} items to ${name}${sideHint}.`);
  }
}

function flipSheetSide(layer, side) {
  const b = board();
  const targetId = layer && layer !== 'base' ? layer : (b.sheet !== 'base' ? b.sheet : 'tracing');
  const sheet = sheetOf(b, targetId);
  if (!sheet || sheet.kind === 'board') return;
  const nextSide = side === 'front' || side === 'back' ? side : (sheet.side === 'back' ? 'front' : 'back');
  sheet.side = nextSide;
  sheet.shown = true;
  b.sheet = sheet.id;
  selection.clear();
  save();
  render();
  setStatus(nextSide === 'back'
    ? `Flipped ${sheet.name} to Back side — Front layout stays locked & visible through the sheet.`
    : `Flipped ${sheet.name} to Front side — Back marks stay locked underneath.`);
}

function startBox(e) {
  const p = toWorld(e);
  pushUndo();
  const box = {
    id: uid(), type: 'box', x: Math.round(p.x), y: Math.round(p.y), w: 1, h: 1, label: 'group',
  };
  addItem(box);
  selection = new Set([box.id]);
  drag = { mode: 'box', start: p, box, moved: false };
  render();
}

function boxDrag(e) {
  const p = toWorld(e);
  const { box, start } = drag;
  box.x = Math.round(Math.min(p.x, start.x));
  box.y = Math.round(Math.min(p.y, start.y));
  box.w = Math.round(Math.abs(p.x - start.x));
  box.h = Math.round(Math.abs(p.y - start.y));
  drag.moved = box.w > 30 && box.h > 30;
  applyBoxPosition(box);
  const el = boxEls.get(box.id);
  if (el) {
    el.style.width = `${box.w}px`;
    el.style.height = `${box.h}px`;
  }
  redrawBoxShape(box);
  refreshLinkPositions();
}

function snapRect(box) {
  // Keep the pull local to each finer step; a wide threshold would make every
  // position snap once the step is halved.
  const threshold = SNAP / 3;
  const snap = (v) => {
    const s = Math.round(v / SNAP) * SNAP;
    return Math.abs(s - v) < threshold ? s : v;
  };
  box.x = snap(box.x);
  box.y = snap(box.y);
  box.w = Math.max(SNAP * 4, snap(box.w));
  box.h = Math.max(SNAP * 4, snap(box.h));
}

function startMarquee(e) {
  const r = stage.getBoundingClientRect();
  marquee = {
    startClient: { x: e.clientX, y: e.clientY },
    base: new Set(selection),
    moved: false,
  };
  marqueeEl.hidden = false;
  marqueeEl.style.left = `${e.clientX - r.left}px`;
  marqueeEl.style.top = `${e.clientY - r.top}px`;
  marqueeEl.style.width = '0px';
  marqueeEl.style.height = '0px';
}

function marqueeMove(e) {
  const r = stage.getBoundingClientRect();
  const x = Math.min(marquee.startClient.x, e.clientX) - r.left;
  const y = Math.min(marquee.startClient.y, e.clientY) - r.top;
  const w = Math.abs(e.clientX - marquee.startClient.x);
  const h = Math.abs(e.clientY - marquee.startClient.y);
  marqueeEl.style.left = `${x}px`;
  marqueeEl.style.top = `${y}px`;
  marqueeEl.style.width = `${w}px`;
  marqueeEl.style.height = `${h}px`;
  marquee.moved = w + h > 3;

  const v = board().view;
  const wx = (x - v.x) / v.scale;
  const wy = (y - v.y) / v.scale;
  const ww = w / v.scale;
  const wh = h / v.scale;
  selection = new Set(marquee.base);
  for (const it of board().items) {
    if (layerOf(it) !== activeLayer()) continue;
    if (it.type !== 'note' && it.type !== 'box' && it.type !== 'text' && it.type !== 'image') continue;
    const hit = it.x + it.w >= wx && it.x <= wx + ww && it.y + it.h >= wy && it.y <= wy + wh;
    if (hit) selection.add(it.id);
  }
  applySelection();
}

function renderPortDots(it, activePortId) {
  if (!it) return '';
  const r = Math.max(4, 5 / board().view.scale);
  let out = shapePorts(it).map((pt) => {
    const on = pt.id === activePortId;
    return `<circle cx="${round1(pt.x)}" cy="${round1(pt.y)}" r="${on ? round1(r * 1.35) : round1(r)}" fill="${on ? '#0078d4' : '#ffffff'}" stroke="#0078d4" stroke-width="${round1(Math.max(1.5, 1.8 / board().view.scale))}"/>`;
  }).join('');
  // A line end on a port square marks that square.
  if (portCellIndex(activePortId) >= 0) {
    const pt = portPoint(it, activePortId);
    if (pt) {
      out += `<circle cx="${round1(pt.x)}" cy="${round1(pt.y)}" r="${round1(r * 1.2)}" fill="#0078d4" stroke="#ffffff" stroke-width="${round1(Math.max(1.2, 1.4 / board().view.scale))}"/>`;
    }
  }
  return out;
}

function startLink(e, itemEl) {
  const p = toWorld(e);
  const fromId = itemEl ? itemEl.dataset.id : null;
  const fromItem = fromId ? itemById(fromId) : null;
  const port = fromItem ? nearestLinkPort(fromItem, p) : null;
  linking = {
    from: fromId,
    fromPort: port ? port.id : null,
    fromPoint: port || p,
    to: p,
    toId: null,
    toPort: null,
  };
  previewSvg.innerHTML = renderPortDots(fromItem, linking.fromPort);
}

// The object under the pointer. A link line lies over a tile, and a port square
// sits over both, so a plain hit test can land on a wire. Take the first object
// in the stack, so a line can end on any square of a port table.
function linkTargetAt(x, y) {
  const stack = document.elementsFromPoint(x, y) || [];
  for (const el of stack) {
    const box = el.closest ? el.closest('.note, .box, .loose') : null;
    if (box) return box;
  }
  return null;
}

function linkingMove(e) {
  linking.to = toWorld(e);
  const from = linking.from ? itemById(linking.from) : null;
  const targetEl = linkTargetAt(e.clientX, e.clientY);
  const toId = targetEl && targetEl.dataset.id !== linking.from ? targetEl.dataset.id : null;
  const toItem = toId ? itemById(toId) : null;
  const toPort = toItem ? nearestLinkPort(toItem, linking.to) : null;
  linking.toId = toId;
  linking.toPort = toPort ? toPort.id : null;

  const startRaw = (from && linking.fromPort && portPoint(from, linking.fromPort))
    || (from ? edgePoint(from, toPort || linking.to) : linking.fromPoint);
  const endRaw = toPort || linking.to;
  const start = aimCell(startRaw, from, endRaw);
  const end = aimCell(endRaw, toItem, startRaw);
  const isOrtho = Boolean(from?.shape || toItem?.shape);

  let lineMarkup;
  if (isOrtho && start && end) {
    const mid = routeOrthogonal(start, end, itemRect(from), itemRect(toItem));
    const pts = [start, ...mid, end];
    const d = pts.map((pt, i) => `${i ? 'L' : 'M'}${round1(pt.x)} ${round1(pt.y)}`).join(' ');
    lineMarkup = `<path d="${d}" fill="none" stroke="#0078d4" stroke-width="2.2" stroke-dasharray="7 5"/>`;
  } else {
    lineMarkup = `<line x1="${round1(start.x)}" y1="${round1(start.y)}" x2="${round1(end.x)}" y2="${round1(end.y)}" stroke="#0078d4" stroke-width="2" stroke-dasharray="7 5"/>`;
  }
  previewSvg.innerHTML = lineMarkup
    + renderPortDots(from, linking.fromPort)
    + renderPortDots(toItem, linking.toPort);
}

function finishLink(e) {
  const targetEl = linkTargetAt(e.clientX, e.clientY);
  const toId = targetEl?.dataset.id || linking.toId || null;
  const { from, fromPort, fromPoint, to, toPort } = linking;
  const fromItem = from ? itemById(from) : null;
  const toItem = toId ? itemById(toId) : null;
  const isOrtho = Boolean(fromItem?.shape || toItem?.shape);
  previewSvg.innerHTML = '';
  linking = null;

  if (toId && toId !== from) {
    pushUndo();
    const resolvedToPort = toPort || (toItem ? nearestLinkPort(toItem, to)?.id : null);
    addItem({
      id: uid(),
      type: 'arrow',
      from,
      to: toId,
      ...(fromPort ? { fromPort } : {}),
      ...(resolvedToPort ? { toPort: resolvedToPort } : {}),
      ...(isOrtho ? { line: 'orthogonal' } : {}),
    });
    save();
    render();
    return;
  }
  if (from) {
    pushUndo();
    addItem({
      id: uid(),
      type: 'arrow',
      from,
      ...(fromPort ? { fromPort } : {}),
      ...(isOrtho ? { line: 'orthogonal' } : {}),
      x2: Math.round(to.x),
      y2: Math.round(to.y),
    });
    save();
    render();
    return;
  }
  if (Math.hypot(to.x - fromPoint.x, to.y - fromPoint.y) > 24) {
    pushUndo();
    addItem({
      id: uid(),
      type: 'arrow',
      x1: Math.round(fromPoint.x),
      y1: Math.round(fromPoint.y),
      x2: Math.round(to.x),
      y2: Math.round(to.y),
    });
    save();
  }
  render();
}

function startStroke(e, isSmudge = false) {
  const p = toWorld(e);
  pushUndo();
  const kind = isSmudge ? 'smudge' : penType;
  const color = kind === 'highlighter' && activeColor.toLowerCase() === '#ffffff' ? '#f2d24b' : activeColor;
  const width = isSmudge ? Math.max(14, brushSize * 2.4) : brushSize;
  const opacity = isSmudge ? Math.min(0.35, brushOpacity * 0.42) : brushOpacity;
  const stroke = {
    id: uid(),
    type: 'stroke',
    kind,
    points: [[round1(p.x), round1(p.y)]],
    color,
    width,
    opacity,
  };
  addItem(stroke);
  drag = { mode: 'pen', stroke };
  render();
}

function applyFillAt(e, itemEl) {
  const it = itemEl ? itemById(itemEl.dataset.id) : null;
  if (!it) {
    setStatus('Tap any shape, Post-it note, or card to flood-fill it with the active colour.');
    return;
  }
  pushUndo();
  if (it.type === 'box') {
    it.fill = activeColor;
    if (it.material) delete it.material;
  } else if (it.type === 'note') {
    it.customBg = activeColor;
  } else if (it.type === 'text') {
    it.ink = activeColor;
  }
  save();
  render();
  setStatus(`Filled with ${activeColor}.`);
}

function sampleColorAt(e, itemEl) {
  let sampled = null;
  const it = itemEl ? itemById(itemEl.dataset.id) : null;
  if (it) {
    if (it.type === 'box') sampled = it.fill || (it.color ? palette(it.color).bg : null) || it.stroke;
    else if (it.type === 'note') sampled = it.customBg || palette(it.color).bg;
    else if (it.type === 'text') sampled = it.ink || inkFor(board().surface);
  } else {
    const st = strokeAtPoint(toWorld(e));
    if (st && st.color) sampled = st.color;
    else sampled = SURFACES[board().surface]?.bg || '#f7f4ed';
  }
  if (sampled && /^#[0-9a-f]{3,8}$/i.test(sampled)) {
    activeColor = sampled;
    ruleInk = sampled;
    if (proTools) proTools.syncColor();
    setStatus(`Eyedropper sampled ${sampled}.`);
  } else {
    setStatus('No solid colour found there.');
  }
}

function startLasso(e) {
  const p = toWorld(e);
  lasso = { points: [[round1(p.x), round1(p.y)]] };
  previewSvg.innerHTML = '';
}

function moveLasso(e) {
  if (!lasso) return;
  const p = toWorld(e);
  const last = lasso.points[lasso.points.length - 1];
  if (Math.hypot(p.x - last[0], p.y - last[1]) < 3) return;
  lasso.points.push([round1(p.x), round1(p.y)]);
  const d = strokePath(lasso.points) + ' Z';
  previewSvg.innerHTML = `<path d="${d}" fill="rgba(0,120,212,0.1)" stroke="#0078d4" stroke-width="${Math.max(1.5, 2 / board().view.scale)}" stroke-dasharray="6 4"/>`;
}

function finishLasso() {
  if (!lasso) return;
  const pts = lasso.points;
  lasso = null;
  previewSvg.innerHTML = '';
  if (pts.length < 3) return;
  const inside = board().items.filter((it) => (
    layerOf(it) === activeLayer()
    && ['note', 'box', 'text', 'image'].includes(it.type)
    && pointInPolygon(centre(it), pts)
  ));
  selection = new Set(inside.map((it) => it.id));
  applySelection();
  setStatus(inside.length ? `Lasso selected ${inside.length} item${inside.length === 1 ? '' : 's'}.` : 'Nothing inside lasso loop.');
}

// The eraser lifts whole strokes it touches; one stroke of the eraser is one undo.
function startErase(e) {
  drag = { mode: 'erase', snap: snapshot(), pushed: false };
  eraseAt(toWorld(e));
}

function eraseAt(p) {
  const b = board();
  const radius = 16 / b.view.scale;
  const hit = (it) => it.type === 'stroke'
    && it.points.some(([x, y]) => Math.hypot(x - p.x, y - p.y) < radius + (it.width || 3) / 2);
  if (!b.items.some(hit)) return;
  if (!drag.pushed) {
    pushUndo(drag.snap);
    drag.pushed = true;
  }
  b.items = b.items.filter((it) => !hit(it));
  drawInk(b);
  save();
}

function penMove(e) {
  const p = toWorld(e);
  const points = drag.stroke.points;
  const [lx, ly] = points[points.length - 1];
  if (Math.hypot(p.x - lx, p.y - ly) < 1.5) return;
  points.push([round1(p.x), round1(p.y)]);
  const path = inkEls.get(drag.stroke.id);
  if (path) path.setAttribute('d', strokePath(points));
  else render();
}

function finishStroke(e) {
  const stroke = drag.stroke;
  const points = stroke.points;
  if (e && e.type === 'pointerup' && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
    const p = toWorld(e);
    const [lx, ly] = points[points.length - 1];
    if (Math.hypot(p.x - lx, p.y - ly) > 1) {
      points.push([round1(p.x), round1(p.y)]);
    }
  }
  let totalLen = 0;
  for (let i = 1; i < points.length; i += 1) {
    totalLen += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  if (points.length < 2 || totalLen < 3) {
    board().items = board().items.filter((i) => i.id !== stroke.id);
    boardIndex.invalidate();
  } else if (points.length > 12 && stroke.kind !== 'highlighter' && stroke.kind !== 'smudge') {
    const [fx, fy] = points[0];
    const [lx, ly] = points[points.length - 1];
    const closed = Math.hypot(lx - fx, ly - fy) < 40 / board().view.scale;
    if (closed) {
      const inside = board().items.filter((it) => layerOf(it) === activeLayer() && (it.type === 'note' || it.type === 'text') && pointInPolygon(centre(it), points));
      if (inside.length) {
        selection = new Set(inside.map((it) => it.id));
        setStatus(`Circled ${inside.length} note${inside.length === 1 ? '' : 's'} — G boxes them, or drag them anywhere.`);
      }
    }
  }
  save();
}

function assignBoxes(ids) {
  if (!ids.length) return;
  const b = board();
  const moved = new Set(ids);
  const boxes = b.items.filter((it) => it.type === 'box' && !moved.has(it.id) && layerOf(it) === activeLayer());
  for (const it of b.items) {
    if (it.type !== 'note' || !moved.has(it.id)) continue;
    const c = centre(it);
    let best = null;
    for (const box of boxes) {
      const inside = c.x >= box.x && c.x <= box.x + box.w && c.y >= box.y && c.y <= box.y + box.h;
      if (inside && (!best || box.w * box.h < best.w * best.h)) best = box;
    }
    it.boxId = best ? best.id : null;
  }
}

function onDown(e) {
  if (e.target.closest('dialog, #fc-stencil-dock, #fc-edge-sliders, #fc-layers-pop, #fc-adjust-pop')) return;
  if (e.target.isContentEditable) return;
  if (e.button === 2) return; // right-click opens the menu
  if (pointers.size >= 2) return; // a pinch owns the gesture
  const itemEl = e.target.closest('.note, .box, .loose, .image-item');
  if (itemEl && e.target.classList.contains('image-handle')) {
    e.preventDefault();
    startImageResize(e, itemEl);
    return;
  }

  if (e.button === 1) return; // the middle button is the hand tool, on mouse events
  if (spaceDown) {
    e.preventDefault();
    startPan(e);
    return;
  }
  if (itemEl && e.target.classList.contains('note-handle')) {
    e.preventDefault();
    startResize(e, itemEl);
    return;
  }

  switch (tool) {
    case 'note': {
      if (itemEl && itemEl.classList.contains('note')) {
        beginEdit(noteEls.get(itemEl.dataset.id), itemById(itemEl.dataset.id));
        return;
      }
      const p = toWorld(e);
      pushUndo();
      const note = makeNote(p.x - NOTE_W / 2, p.y - NOTE_H / 2);
      addItem(note);
      selection = new Set([note.id]);
      save();
      render();
      beginEdit(noteEls.get(note.id), note);
      return;
    }
    case 'write': {
      if (itemEl && itemEl.classList.contains('loose')) {
        startLooseEditing(itemEl, itemById(itemEl.dataset.id));
        return;
      }
      createTextAt(toWorld(e), true);
      return;
    }
    case 'box':
      startBox(e);
      return;
    case 'link':
      startLink(e, itemEl || linkTargetAt(e.clientX, e.clientY));
      return;
    case 'pen':
      startStroke(e, false);
      return;
    case 'smudge':
      startStroke(e, true);
      return;
    case 'fill':
      applyFillAt(e, itemEl);
      return;
    case 'eyedropper':
      sampleColorAt(e, itemEl);
      return;
    case 'lasso':
      startLasso(e);
      return;
    case 'eraser':
      startErase(e);
      return;
    case 'pan':
      startPan(e);
      return;
    case 'rule':
      startRulePoint(e);
      return;
    default: {
      // Ink layers ignore pointer events, so hit-test the drawn paths: a click
      // near a stroke selects it, which lets a drawn line be restyled.
      const ink = !itemEl ? strokeAtPoint(toWorld(e)) : null;
      if (ink) {
        if (e.shiftKey) selection.add(ink.id);
        else selection = new Set([ink.id]);
        applySelection();
        setStatus(ink.kind === 'line'
          ? 'Line selected — open the ▾ beside the line tool to change its style, ink or width.'
          : 'Ink selected — Delete lifts it.');
        return;
      }
      selectDown(e, itemEl);
    }
  }
}

function strokeAtPoint(p) {
  const slack = 9 / board().view.scale;
  let best = null;
  let bestDist = Infinity;
  for (const [id, path] of inkEls) {
    const it = itemById(id);
    if (!it || layerOf(it) !== activeLayer()) continue;
    const reach = slack + (Number(it.width) || 3) / 2;
    const total = path.getTotalLength ? path.getTotalLength() : 0;
    if (!total) continue;
    const step = Math.max(1, total / 160);
    for (let at = 0; at <= total; at += step) {
      const q = path.getPointAtLength(at);
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= reach && d < bestDist) {
        bestDist = d;
        best = it;
      }
    }
  }
  return best;
}

function onMove(e) {
  if (ruleDraft && tool === 'rule') {
    const p = toWorld(e);
    if (drag && drag.mode === 'rule' && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > 6 / board().view.scale) {
      drag.dragged = true;
    }
    drawRulePreview(p);
    return;
  }
  if (drag) {
    if (drag.mode === 'pan') {
      board().view.x = drag.view.x + (e.clientX - drag.startClient.x);
      board().view.y = drag.view.y + (e.clientY - drag.startClient.y);
      applyView();
      return;
    }
    if (drag.mode === 'move') return moveDrag(e);
    if (drag.mode === 'resize') return resizeDrag(e);
    if (drag.mode === 'box') return boxDrag(e);
    if (drag.mode === 'pen') return penMove(e);
    if (drag.mode === 'erase') return eraseAt(toWorld(e));
    if (drag.mode === 'image-resize') return imageResizeDrag(e);
  }
  if (lasso) return moveLasso(e);
  if (marquee) return marqueeMove(e);
  if (linking) return linkingMove(e);
}

function onUp(e) {
  if (drag && drag.mode === 'rule') {
    const wasDragged = drag.dragged;
    drag = null;
    if (wasDragged && ruleDraft) {
      const p = toWorld(e);
      const [lx, ly] = ruleDraft.points[ruleDraft.points.length - 1];
      if (Math.hypot(p.x - lx, p.y - ly) > 2.5) ruleDraft.points.push([round1(p.x), round1(p.y)]);
      finishRule();
    }
    return;
  }
  if (drag) {
    const mode = drag.mode;
    if (mode === 'move') {
      previewSvg.innerHTML = '';
      if (drag.moved) {
        const notesToCheck = drag.ids.filter((id) => !drag.carried.has(id));
        assignBoxes(notesToCheck);
      }
      document.body.classList.remove('dragging');
    } else if (mode === 'box') {
      if (!drag.moved) {
        board().items = board().items.filter((i) => i.id !== drag.box.id);
        selection.clear();
      } else {
        snapRect(drag.box);
        if (!drag.box.label) drag.box.label = 'group';
      }
    } else if (mode === 'pen') {
      finishStroke(e);
    } else if (mode === 'pan') {
      document.body.classList.remove('panning');
    }
    drag = null;
    render();
    save();
    return;
  }
  if (lasso) {
    finishLasso();
    return;
  }
  if (marquee) {
    marqueeEl.hidden = true;
    if (!marquee.moved) {
      selection = new Set();
      render();
    }
    marquee = null;
    return;
  }
  if (linking) finishLink(e);
}

// --------------------------------------------------------- boards and shell

let pressTimer = 0;

// A long press is the touch version of a right-click.
function longPress(e, fn) {
  clearTimeout(pressTimer);
  const { clientX, clientY } = e;
  const el = e.currentTarget;
  const cancel = () => clearTimeout(pressTimer);
  pressTimer = setTimeout(() => {
    cancel();
    fn(clientX, clientY);
  }, 550);
  el?.addEventListener('pointerup', cancel, { once: true });
  el?.addEventListener('pointermove', cancel, { once: true });
  el?.addEventListener('pointercancel', cancel, { once: true });
}

function switchBoard(index) {
  if (index === state.active || !state.boards[index]) return;
  state.active = index;
  selection.clear();
  save();
  render();
  setStatus(`On “${board().name}”.`);
}

function openBoardById(id) {
  const at = state.boards.findIndex((b) => b.id === id);
  if (at < 0) throw new Error(`no board ${id}`);
  switchBoard(at);
  return board();
}

function removeBoardById(id) {
  const at = state.boards.findIndex((b) => b.id === id);
  if (at < 0) throw new Error(`no board ${id}`);
  if (state.boards.length <= 1) throw new Error('the last board cannot be removed');
  state.boards.splice(at, 1);
  state.active = clamp(state.active > at ? state.active - 1 : state.active, 0, state.boards.length - 1);
  selection.clear();
  save();
  render();
}

// A board from JSON: a file, the sample, or window.CraftBoard.
function addBoardFromJson(raw) {
  const doc = normaliseBoard({
    ...raw,
    id: uid(),
    name: String(raw.name || 'Imported board').slice(0, 80),
  });
  state.boards.push(doc);
  state.active = state.boards.length - 1;
  selection.clear();
  save();
  render();
  fitView();
  return doc;
}

function openSheetMenu(id, clientX, clientY) {
  const b = board();
  const sheet = sheetOf(b, id);
  if (!sheet) return;
  if (sheet.kind === 'board') {
    const gone = sheetTrash();
    openMenu(clientX, clientY, [
      [
        { label: 'Merge all layers into the board', ico: '▦', action: mergeAllSheets },
        { label: 'Export complete PNG (all layers)', ico: '▣', action: exportComplete },
        { label: 'Rename board…', ico: '✎', action: renameBoard },
      ],
      gone.length ? [
        ...gone.slice(0, 2).map((t) => ({
          label: `Reopen “${t.sheet.name}”`, ico: '↺', action: () => reopenSheet(t.id),
        })),
        { label: 'Closed sheets…', ico: '▤', action: openSheetTrash },
      ] : [],
    ], sheet.name);
    return;
  }
  openMenu(clientX, clientY, [
    [
      { label: sheet.shown ? 'Hide this sheet' : 'Show this sheet', action: () => toggleSheet(id) },
      { label: 'Make this sheet permanent', hint: 'To board', action: () => makeSheetPermanent(id) },
    ],
    [
      { label: 'Merge this sheet into one picture', hint: 'Overlay', action: () => flattenSheet(id) },
      { label: 'Merge this sheet onto the board', hint: 'Permanent', action: () => flattenSheet(id, { toBoard: true }) },
      { label: 'Catch what is under this sheet', hint: 'Trace', action: () => { setSheet(id); snapshotUnderlay(); } },
      { label: 'Export this sheet as PNG', action: () => exportSheetPng(id) },
    ],
    [
      { label: 'Rename sheet…', ico: '✎', action: () => renameSheet(id) },
      { label: 'Take this sheet off as a board', ico: '⇱', action: () => { setSheet(id); detachSheet(); } },
      { label: 'Copy as a section…', ico: '▤', action: () => openCopyAsSection({ sheetId: id }) },
      { label: 'Close this sheet', ico: '✕', action: () => closeSheet(id) },
    ],
  ], sheet.name);
}

function openTabMenu(index, clientX, clientY) {
  const target = state.boards[index];
  if (!target) return;
  const go = () => {
    state.active = index;
    selection.clear();
    save();
    render();
  };
  openMenu(clientX, clientY, [[
    { label: index === state.active ? 'Current board' : 'Open this board', action: go },
    { label: 'Rename board…', action: () => { go(); renameBoard(); } },
    { label: 'Duplicate board', action: () => duplicateBoard(index) },
    { label: 'Close board', action: () => { go(); deleteBoard(); } },
  ]], target.name);
}

// A board is a section of the map. Copy the picked objects to a new board,
// in the same place and with the same links between them.
async function copySelectionToNewBoard() {
  const src = board();
  const ids = new Set(selection);
  const picked = src.items.filter((it) => ids.has(it.id) && it.type !== 'arrow');
  if (!picked.length) return setStatus('Select the shapes, notes or tiles for the new board first.');
  const ask = await askText('Copy to a new board', `${src.name} — part`, {
    hint: picked.length === 1
      ? 'It keeps its place, its badges and its links.'
      : `${picked.length} objects keep their place, their badges and their links.`,
    tick: { label: 'Fit the new board to the copy', checked: false },
  });
  if (!ask) return;
  const fit = Boolean(ask.tick);
  // A link can leave the selection. Its far end is a tile of its own, so the
  // copy can bring it along and keep the link whole. One level only.
  const touch = src.items.filter((it) => it.type === 'arrow'
    && ((it.from && ids.has(it.from)) || (it.to && ids.has(it.to))));
  const outside = new Set();
  for (const l of touch) {
    for (const end of [l.from, l.to]) if (end && !ids.has(end)) outside.add(end);
  }
  let extra = [];
  if (outside.size) {
    const yes = await askConfirm(
      `${touch.length} link${touch.length === 1 ? ' leaves' : 's leave'} the selection. Copy the ${outside.size} object${outside.size === 1 ? '' : 's'} on the far side too, so the link${touch.length === 1 ? ' stays' : 's stay'} whole?`,
      'Copy them',
    );
    if (yes) extra = src.items.filter((it) => outside.has(it.id) && it.type !== 'arrow');
  }
  const all = [...picked, ...extra];
  const skipped = skippedLinks(src, all);
  const name = String(ask.text || '').trim() || 'Untitled board';
  const copy = placeObjectsOnNewBoard(src, all, name, fit);
  selection.clear();
  save();
  render();
  if (fit) fitView();
  setStatus(`Copied ${all.length} object${all.length === 1 ? '' : 's'} to “${copy.name}”. ${fit
    ? 'Fit to the copy.'
    : 'The same place and the same zoom. Press F to fit.'}${linkNote(skipped)}`);
}

// A link that points at a copied object but did not come along: one end is
// outside the copy. The status line names the count.
function skippedLinks(src, list) {
  const kept = new Set(list.map((it) => it.id));
  return src.items.filter((it) => it.type === 'arrow'
    && (kept.has(it.from) || kept.has(it.to))
    && !(kept.has(it.from) && kept.has(it.to))).length;
}
function linkNote(n) {
  return n ? ` ${n} link${n === 1 ? '' : 's'} stayed behind.` : '';
}

// The group a right-clicked object belongs to, if any.
function groupAt(it) {
  if (!it) return null;
  const b = board();
  const hasKids = (id) => b.items.some((x) => x.boxId === id);
  if (it.type === 'box' && hasKids(it.id)) return it;
  if (it.boxId) {
    const g = itemById(it.boxId);
    if (g && hasKids(g.id)) return g;
  }
  return null;
}

// Every object in a group, including groups inside it.
function groupMembers(groupId) {
  const b = board();
  const ids = new Set([groupId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const it of b.items) {
      if (it.boxId && ids.has(it.boxId) && !ids.has(it.id)) { ids.add(it.id); grew = true; }
    }
  }
  return b.items.filter((it) => ids.has(it.id));
}

// A group as its own section of the map, with the group name as the name.
async function copyGroupToNewBoard(groupId) {
  const src = board();
  const group = itemById(groupId);
  if (!group) return;
  const list = groupMembers(groupId);
  if (!list.length) return setStatus('The group is empty. There is nothing to copy.');
  const plain = String(group.title || group.label || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const ask = await askText('Copy this group to a new board', plain || group.name || 'Group', {
    hint: `${list.length} object${list.length === 1 ? '' : 's'} in this group. The new board is a section of the map.`,
    tick: { label: 'Fit the new board to the copy', checked: false },
  });
  if (!ask) return;
  const skipped = skippedLinks(src, list);
  const name = String(ask.text || '').trim() || 'Group';
  const copy = placeObjectsOnNewBoard(src, list, name, ask.tick);
  selection.clear();
  save();
  render();
  if (ask.tick) fitView();
  setStatus(`Copied ${list.length} object${list.length === 1 ? '' : 's'} from the group to “${copy.name}”. ${ask.tick
    ? 'Fit to the copy.'
    : 'The same place and the same zoom. Press F to fit.'}${linkNote(skipped)}`);
}

// A new board from a list of objects. Links stay when both ends come along.
// With `fit`, the caller fits the map to the new board after the render.
function placeObjectsOnNewBoard(src, list, name, fit) {
  const picks = list.filter((it) => it.type !== 'arrow');
  const map = new Map(picks.map((it) => [it.id, uid()]));
  const copies = picks.map((orig) => {
    const copy = JSON.parse(JSON.stringify(orig));
    copy.id = map.get(orig.id);
    delete copy.layer;
    delete copy.side;
    if (copy.boxId && map.has(copy.boxId)) copy.boxId = map.get(copy.boxId);
    else delete copy.boxId;
    return copy;
  });
  for (const orig of src.items) {
    if (orig.type !== 'arrow' || !map.has(orig.from) || !map.has(orig.to)) continue;
    const copy = JSON.parse(JSON.stringify(orig));
    copy.id = uid();
    copy.from = map.get(orig.from);
    copy.to = map.get(orig.to);
    delete copy.layer;
    delete copy.side;
    copies.push(copy);
  }
  // The copy keeps the place and the zoom of the source board unless the
  // caller asked for a fit. A fit here would move the objects on screen.
  const copy = normaliseBoard({
    name,
    surface: src.surface,
    view: { ...src.view, fitted: !fit },
  });
  copy.items = copies;
  state.boards.push(copy);
  state.active = state.boards.length - 1;
  boardIndex.invalidate();
  return copy;
}

// A whole sheet as a section of the map, with the sheet name as the name.
async function copySheetToNewBoard(sheetId) {
  const src = board();
  const sheet = sheetOf(src, sheetId);
  if (!sheet || sheet.kind === 'board') return;
  const list = src.items.filter((it) => layerOf(it) === sheetId);
  if (!list.length) return setStatus(`“${sheet.name}” is empty. There is nothing to copy.`);
  const ask = await askText('Copy this sheet to a new board', sheet.name, {
    hint: `${list.length} object${list.length === 1 ? '' : 's'} on “${sheet.name}”. The new board is a section of the map.`,
    tick: { label: 'Fit the new board to the copy', checked: false },
  });
  if (!ask) return;
  const skipped = skippedLinks(src, list);
  const name = String(ask.text || '').trim() || sheet.name;
  const copy = placeObjectsOnNewBoard(src, list, name, ask.tick);
  selection.clear();
  save();
  render();
  if (ask.tick) fitView();
  setStatus(`Copied ${list.length} object${list.length === 1 ? '' : 's'} from “${sheet.name}” to “${copy.name}”. ${ask.tick
    ? 'Fit to the copy.'
    : 'The same place and the same zoom. Press F to fit.'}${linkNote(skipped)}`);
}

// A closed sheet and its objects are kept in this browser, so a close can be
// taken back from the board tab menu. The last six stay.
const SHEET_TRASH_KEY = 'flowcraft.sheetTrash';
// A session copy: storage can be full, and a closed sheet must still reopen
// until the page is reloaded.
let memTrash = [];
// The section name: the board name, on the map plate and on the board tab.
function setBoardName(name) {
  const b = board();
  const clean = String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!clean) return setStatus('The section name is empty.');
  if (clean === b.name) return setStatus(`The section is still “${clean}”.`);
  pushUndo(undefined, undefined, undefined, `Rename section · “${clean}”`, { from: b.name, to: clean });
  b.name = clean;
  save();
  render();
  document.dispatchEvent(new CustomEvent('wbcraft:change', { detail: { command: 'board.rename' } }));
  setStatus(`The section is now “${clean}”.`);
  return clean;
}

function sheetTrash() {
  const all = memTrash.map((t) => t);
  try {
    const list = JSON.parse(localStorage.getItem(SHEET_TRASH_KEY) || '[]');
    for (const t of Array.isArray(list) ? list : []) {
      if (!all.some((m) => m.id === t.id)) all.push(t);
    }
  } catch { /* blocked */ }
  return all.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 3);
}
function saveSheetTrash(list) {
  memTrash = list.slice(0, 3);
  try {
    localStorage.setItem(SHEET_TRASH_KEY, JSON.stringify(memTrash));
    return true;
  } catch { return false; }
}

// Harden: an item id that is already on the board would break the renderer, so
// every restored item gets a new id and its links follow.
function freshIds(items) {
  const idMap = new Map(items.map((it) => [it.id, uid()]));
  for (const it of items) {
    it.id = idMap.get(it.id);
    if (it.boxId && idMap.has(it.boxId)) it.boxId = idMap.get(it.boxId);
    if (it.from && idMap.has(it.from)) it.from = idMap.get(it.from);
    if (it.to && idMap.has(it.to)) it.to = idMap.get(it.to);
  }
  return items;
}

// A list of closed sheets: name, board, time and the number of objects.
function openSheetTrash() {
  const list = sheetTrash();
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet-trash';
  const head = document.createElement('h2');
  head.textContent = 'Closed sheets';
  dlg.append(head);
  const note = document.createElement('p');
  note.className = 'muted';
  note.textContent = list.length
    ? `${list.length} of 3 kept. The last three closed sheets stay in this browser. Reopen one to put it back with its objects. A fourth close drops the oldest.`
    : 'No sheet has been closed. A closed sheet goes here first.';
  dlg.append(note);
  const box = document.createElement('div');
  box.className = 'st-list';
  const draw = () => {
    box.replaceChildren();
    const now = sheetTrash();
    if (!now.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'The list is empty.';
      box.append(empty);
      return;
    }
    for (const t of now) {
      const row = document.createElement('div');
      row.className = 'st-row';
      const name = document.createElement('b');
      name.textContent = t.sheet.name;
      const meta = document.createElement('span');
      meta.className = 'st-meta';
      const when = t.at ? new Date(t.at).toLocaleString() : '';
      meta.textContent = `${t.items.length} object${t.items.length === 1 ? '' : 's'}${when ? ` · ${when}` : ''}`;
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'btn';
      back.textContent = 'Reopen';
      back.addEventListener('click', () => {
        reopenSheet(t.id);
        draw();
        note.textContent = `${sheetTrash().length} of 3 kept. A fourth close drops the oldest.`;
      });
      row.append(name, meta, back);
      box.append(row);
    }
  };
  draw();
  dlg.append(box);
  const row = document.createElement('menu');
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'btn ghost';
  clear.textContent = 'Clear the list';
  clear.addEventListener('click', async () => {
    if (!(await askConfirm('Clear the closed sheets? They cannot be reopened after this.', 'Clear'))) return;
    memTrash = [];
    try { localStorage.removeItem(SHEET_TRASH_KEY); } catch { /* blocked */ }
    draw();
  });
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn';
  close.textContent = 'Close';
  close.addEventListener('click', () => { dlg.close(); dlg.remove(); });
  dlg.addEventListener('cancel', () => { dlg.close(); dlg.remove(); });
  row.append(clear, close);
  dlg.append(row);
  document.body.append(dlg);
  dlg.showModal();
}

function reopenSheet(trashId) {
  const list = sheetTrash();
  const entry = list.find((t) => t.id === trashId);
  if (!entry) return setStatus('That sheet is no longer kept.');
  const b = state.boards.find((x) => x.id === entry.boardId);
  if (!b) return setStatus('The board for that sheet is gone.');
  if ((b.sheets || []).some((s) => s.id === entry.sheet.id)) {
    return setStatus('A sheet with that name is already on the board.');
  }
  pushUndo(undefined, undefined, { sheet: entry.sheet, opened: true },
    `Reopen “${entry.sheet.name}” · ${b.name || 'board'}`);
  b.sheets.push(entry.sheet);
  const items = freshIds(JSON.parse(JSON.stringify(entry.items)));
  for (const it of items) {
    b.items.push(it);
    boardIndex.onAdd(b, it);
  }
  saveSheetTrash(list.filter((t) => t.id !== trashId));
  state.active = state.boards.findIndex((x) => x.id === b.id);
  selection.clear();
  boardIndex.invalidate();
  save();
  render();
  setStatus(`Reopened “${entry.sheet.name}” with ${entry.items.length} object${entry.items.length === 1 ? '' : 's'}.`);
}

// Close a sheet: its objects go with it, but a copy is kept for a reopen.
async function closeSheet(id) {
  const b = board();
  const sheet = sheetOf(b, id);
  if (!sheet || sheet.kind === 'board') return;
  const items = b.items.filter((it) => layerOf(it) === id);
  const ok = await askConfirm(
    `Close “${sheet.name}”?${items.length ? ` Its ${items.length} object${items.length === 1 ? ' goes' : 's go'} too.` : ' It is empty.'}`
      + ' You can reopen it from the Board tab menu.',
    'Close sheet',
  );
  if (!ok) return;
  const entry = {
    id: uid(),
    boardId: b.id,
    at: Date.now(),
    sheet: JSON.parse(JSON.stringify(sheet)),
    items: JSON.parse(JSON.stringify(items)),
  };
  const before = sheetTrash();
  const dropped = before.length >= 3 ? before[before.length - 1] : null;
  const stored = saveSheetTrash([entry, ...before]);
  // One normal undo step: the objects go, and undo brings the sheet back.
  // The button says what it will undo, with the board and the time.
  const when = new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  pushUndo(undefined, undefined, entry, `Close “${sheet.name}” · ${b.name || 'board'} · ${when}`);
  for (const it of items) forgetItem(it.id);
  b.items = b.items.filter((it) => layerOf(it) !== id);
  b.sheets = b.sheets.filter((s) => s.id !== id);
  if (b.sheet === id) b.sheet = 'base';
  selection.clear();
  boardIndex.invalidate();
  save();
  render();
  const dropNote = dropped && dropped.sheet.name !== sheet.name
    ? ` “${dropped.sheet.name}” left the kept list (3 of 3 stay).`
    : '';
  setStatus((stored
    ? `Closed “${sheet.name}”. Press Ctrl+Z to reopen it, or use the Board tab menu.`
    : `Closed “${sheet.name}”. Press Ctrl+Z to reopen it before you reload.`) + dropNote);
}

async function duplicateBoard(index) {
  const source = state.boards[index];
  if (!source) return;
  const ask = await askText('Duplicate board', `${source.name} copy`, {
    hint: 'It keeps every object, every sheet and the zoom.',
    tick: { label: 'Fit the new board to the copy', checked: false },
  });
  if (!ask) return;
  const copy = JSON.parse(JSON.stringify(source));
  copy.id = uid();
  copy.name = String(ask.text || '').trim() || `${source.name} copy`;
  const idMap = new Map(copy.items.map((it) => [it.id, uid()]));
  for (const it of copy.items) {
    it.id = idMap.get(it.id);
    if (it.boxId) it.boxId = idMap.get(it.boxId) || null;
    if (it.from) it.from = idMap.get(it.from);
    if (it.to) it.to = idMap.get(it.to);
  }
  state.boards.splice(index + 1, 0, copy);
  state.active = index + 1;
  selection.clear();
  save();
  render();
  if (ask.tick) fitView();
  setStatus(`Copied the board to “${copy.name}”. ${ask.tick ? 'Fit to the copy.' : 'The same zoom and pan.'}`);
}

// ------------------------------------------------------- sample and files

function loadSample() {
  const fresh = sampleBoard();
  const boardDoc = normaliseBoard({ ...fresh, id: uid(), name: fresh.name || 'Sample' });
  // A sample is a fresh start: the paper and film are there, but switched off.
  for (const sheet of boardDoc.sheets) if (sheet.kind !== 'board') sheet.shown = false;
  boardDoc.sheet = 'base';
  state.boards.push(boardDoc);
  state.active = state.boards.length - 1;
  selection.clear();
  save();
  render();
  fitView();
  setStatus('Sample loaded — tracing paper and clear film are off; switch them on under the board when you need them.');
}

function clearBoard() {
  const b = board();
  if (!b.items.length) return setStatus('This board is already clear.');
  pushUndo();
  b.items = [];
  selection.clear();
  save();
  render();
  setStatus('Board cleared — Ctrl/Cmd+Z brings it back.');
}

// One board is the file format: see docs/FORMAT.md for every item shape.
function saveBoardFile() {
  const b = board();
  const doc = { format: 'wbcraft.board', version: 1, savedAt: new Date().toISOString(), board: b };
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `wbcraft-${slug(b.name)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  setStatus(`Saved “${b.name}” as JSON.`);
}

// The share rules for a selection: a self-contained packet copied to the
// clipboard, so it can land in another board or another Craft app.
function shareSelection() {
  try {
    const { packet, dropped } = window.CraftBoard.run('share', { ids: [...selection] });
    const json = JSON.stringify(packet, null, 2);
    const count = packet.items.length;
    const left = dropped ? `, ${dropped} link${dropped === 1 ? '' : 's'} pointing outside left out` : '';
    navigator.clipboard?.writeText(json).then(
      () => setStatus(`Copied ${count} item${count === 1 ? '' : 's'} as JSON${left}. Paste with CraftBoard.run("import", { json }).`),
      () => setStatus('Could not reach the clipboard — CraftBoard.run("share") returns the packet.'),
    );
  } catch (err) {
    setStatus(err.message);
  }
}

// A drawing with several pages asks before it lands: the picker keeps a
// 40-page Visio file from turning into 40 tabs when only two are wanted.
function pickVisioPages(boards) {
  return new Promise((resolve) => {
    const dialog = $('#visio-dialog');
    const list = $('#visio-pages');
    const all = $('#visio-all');
    const summary = $('#visio-summary');
    if (!dialog || !list) return resolve(boards.map((_, i) => i));
    list.textContent = '';
    summary.textContent = `${boards.length} pages in this drawing — choose the ones to import.`;
    for (const [index, board] of boards.entries()) {
      const label = document.createElement('label');
      label.className = 'visio-page';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = true;
      input.value = String(index);
      const name = document.createElement('b');
      name.textContent = board.name || `Page ${index + 1}`;
      const meta = document.createElement('span');
      const boxes = board.items.filter((it) => it.type === 'box').length;
      const links = board.items.filter((it) => it.type === 'arrow').length;
      meta.textContent = `${boxes} shape${boxes === 1 ? '' : 's'}${links ? ` · ${links} link${links === 1 ? '' : 's'}` : ''}`;
      label.append(input, name, meta);
      list.append(label);
    }
    const inputs = () => [...list.querySelectorAll('input[type="checkbox"]')];
    const syncAll = () => {
      const list_ = inputs();
      all.checked = list_.every((input) => input.checked);
      all.indeterminate = !all.checked && list_.some((input) => input.checked);
    };
    const chooseAll = () => {
      for (const input of inputs()) input.checked = all.checked;
      all.indeterminate = false;
    };
    all.addEventListener('change', chooseAll);
    list.addEventListener('change', syncAll);
    all.checked = true;
    all.indeterminate = false;
    dialog.returnValue = 'cancel';
    const finish = () => {
      dialog.removeEventListener('close', finish);
      all.removeEventListener('change', chooseAll);
      list.removeEventListener('change', syncAll);
      if (dialog.returnValue !== 'import') return resolve(null);
      resolve(inputs().filter((input) => input.checked).map((input) => Number(input.value)));
    };
    dialog.addEventListener('close', finish);
    dialog.showModal();
  });
}

async function importVisioFile(file, at) {
  try {
    const { boards } = await parseVisio(await file.arrayBuffer());
    if (!boards.length) return setStatus('That Visio file has no pages to import.');
    const chosen = boards.length > 1 ? await pickVisioPages(boards) : [0];
    if (chosen === null) return setStatus('Visio import cancelled.');
    if (!chosen.length) return setStatus('No Visio pages were selected.');
    const picked = chosen.map((i) => boards[i]).filter(Boolean);
    if (!picked.some((b) => b.items.length)) return setStatus('Those Visio pages have no shapes to import.');
    const start = state.boards.length;
    for (const raw of picked) addBoardFromJson(raw);
    // Land on the first imported page; the rest are tabs beside it.
    state.active = start;
    save();
    render();
    fitView();
    const shapes = picked.reduce((n, b) => n + b.items.filter((it) => it.type === 'box').length, 0);
    const arrows = picked.reduce((n, b) => n + b.items.filter((it) => it.type === 'arrow').length, 0);
    const pages = picked.length === 1 ? '' : ` across ${picked.length} pages`;
    setStatus(`Imported ${shapes} Visio shape${shapes === 1 ? '' : 's'} and ${arrows} connector${arrows === 1 ? '' : 's'}${pages} into ${picked.length === 1 ? `“${picked[0].name}”` : `${picked.length} boards`}.`);
    if (at) fitView();
  } catch (error) {
    setStatus(`Could not import that Visio file: ${error.message}`);
  }
}

function openBoardFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let doc;
    try {
      doc = JSON.parse(String(reader.result));
    } catch {
      return setStatus('That file is not JSON.');
    }
    const raw = doc?.board || (Array.isArray(doc?.boards) ? doc.boards[0] : doc);
    if (!raw || !Array.isArray(raw.items)) return setStatus('That JSON does not hold a WBCraft board.');
    const known = new Set(['note', 'text', 'box', 'image', 'stroke', 'arrow']);
    const items = raw.items.filter((it) => {
      if (!it || typeof it !== 'object' || !known.has(it.type) || typeof it.id !== 'string') return false;
      if (it.type === 'stroke') return Array.isArray(it.points) && it.points.length >= 2;
      if (it.type === 'image') return typeof it.src === 'string' && it.src;
      if (it.type === 'arrow') return Boolean(it.from || it.to) || (Number.isFinite(it.x1) && Number.isFinite(it.y1));
      return true;
    });
    const loaded = addBoardFromJson({ ...raw, items });
    setStatus(`Loaded “${loaded.name}” with ${loaded.items.length} item${loaded.items.length === 1 ? '' : 's'}.`);
  };
  reader.onerror = () => setStatus('Could not read that file.');
  reader.readAsText(file);
}

const layerOf = (it) => it.layer || 'base';
const activeLayer = () => board()?.sheet || 'base';
const sheetShown = (layer) => layer === 'base' || Boolean(sheetOf(board(), layer)?.shown);

// New things land on the sheet you are drawing on, not always on the board.
function authorName() {
  try {
    return localStorage.getItem('wbcraft.by') || 'you';
  } catch {
    return 'you';
  }
}

function addItem(item) {
  const layer = activeLayer();
  if (layer !== 'base') {
    item.layer = layer;
    if (sheetOf(board(), layer)?.side === 'back' && !item.side) item.side = 'back';
  }
  // Where and when this item first appeared; copies keep their maker's origin.
  if (!item.origin) {
    item.origin = { board: board().id, at: new Date().toISOString(), by: authorName() };
  }
  board().items.push(item);
  boardIndex.onAdd(board(), item);
  return item;
}

// Sheets under the pen follow the board; marks on other sheets are visible but
// out of reach until you switch to that sheet.
function applyLayers() {
  const b = board();
  if (!b) return;
  const maps = { note: noteEls, box: boxEls, text: textEls, image: imageEls, stroke: inkEls };
  for (const it of b.items) {
    const layer = layerOf(it);
    const visible = sheetShown(layer);
    const sh = layer !== 'base' ? sheetOf(b, layer) : null;
    const otherSide = Boolean(sh && sh.kind !== 'board' && ((it.side === 'back' ? 'back' : 'front') !== (sh.side === 'back' ? 'back' : 'front')));
    const interactive = visible && !otherSide;
    const el = maps[it.type]?.get(it.id);
    if (el) {
      el.style.display = visible ? '' : 'none';
      el.style.pointerEvents = interactive ? '' : 'none';
      if (otherSide) el.dataset.otherSide = '1';
      else delete el.dataset.otherSide;
    }
    if (it.type === 'box') {
      const g = shapeEls.get(it.id);
      if (g) {
        g.style.display = visible ? '' : 'none';
        if (otherSide) g.dataset.otherSide = '1';
        else delete g.dataset.otherSide;
      }
    }
    if (it.type === 'arrow') {
      const parts = linkEls.get(it.id);
      if (parts) {
        for (const part of [parts.curve, parts.head]) {
          part.style.display = visible ? '' : 'none';
          if (otherSide) part.dataset.otherSide = '1';
          else delete part.dataset.otherSide;
        }
      }
    }
  }
}

function setSheet(next) {
  const b = board();
  const sheet = typeof next === 'string'
    ? (sheetOf(b, next) || b.sheets.find((s) => s.name.toLowerCase() === next.trim().toLowerCase()))
    : null;
  if (!sheet) return;
  b.sheet = sheet.id;
  if (sheet.kind !== 'board') sheet.shown = true;
  selection.clear();
  save();
  render();
  setStatus(sheet.kind === 'board'
    ? 'On the board itself — new notes, ink and pictures land here.'
    : `On the ${sheet.name} — what you add stays on this sheet, and the board shows through.`);
}

function toggleSheet(layer) {
  const b = board();
  const sheet = sheetOf(b, layer);
  if (!sheet || sheet.kind === 'board') return;
  const shown = !sheet.shown;
  sheet.shown = shown;
  if (!shown && b.sheet === layer) b.sheet = 'base';
  save();
  render();
  setStatus(shown
    ? `${sheet.name} over the board — pick its tab to draw on it.`
    : `${sheet.name} hidden. Its notes are still saved.`);
}

// The sheet comes off the board and becomes a board of its own.
function detachSheet() {
  const b = board();
  const layer = activeLayer();
  if (layer === 'base') return setStatus('Pick the tracing paper or clear film first — that sheet becomes the new board.');
  const items = b.items.filter((it) => layerOf(it) === layer);
  if (!items.length) return setStatus('This sheet is empty — draw on it first, then take it off.');
  const copy = normaliseBoard({
    name: `${b.name} — ${sheetName(layer)}`,
    surface: b.surface,
    view: { x: b.view.x, y: b.view.y, scale: b.view.scale },
    items: items.map((it) => {
      const raw = JSON.parse(JSON.stringify(it));
      delete raw.layer;
      return raw;
    }),
  });
  pushUndo(null, JSON.stringify(copy));
  b.items = b.items.filter((it) => layerOf(it) !== layer);
  b.sheet = 'base';
  state.boards.push(copy);
  state.active = state.boards.length - 1;
  selection.clear();
  save();
  render();
  fitView();
  setStatus(`“${copy.name}” is a board of its own now.`);
}

// ------------------------------------------------------------------ pens

function setPenType(next) {
  penType = PENS[next] ? next : 'pen';
  for (const btn of document.querySelectorAll('.pen-type')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.pen === penType));
  }
  setTool('pen');
  closePenPop();
}

function setInkColor(next) {
  inkColor = INKS.some((i) => i.id === next) ? next : 'ink';
  for (const btn of document.querySelectorAll('.ink')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.ink === inkColor));
  }
  setTool('pen');
  closePenPop();
}

function openColorPop(anchor = null) {
  closePenPop();
  // When the selection has one colour, the gallery opens on that colour rather
  // than on the colour new notes would get.
  const picked = [...selection].map(itemById).filter((i) => i && (i.type === 'note' || i.type === 'box'));
  const shared = picked.length && picked.every((it) => it.color === picked[0].color && !it.fill);
  const shown = shared ? picked[0].color : noteColor;
  if (colorName) colorName.textContent = palette(shown).name;
  syncColourSwatches(shown);
  const r = anchor || colorBtn.getBoundingClientRect();
  colorPop.hidden = false;
  colorPop.style.left = `${Math.max(8, Math.min(r.left - 10, window.innerWidth - colorPop.offsetWidth - 8))}px`;
  colorPop.style.top = `${Math.max(8, Math.min(r.bottom + 6, window.innerHeight - colorPop.offsetHeight - 8))}px`;
  colorBtn.setAttribute('aria-expanded', 'true');
}

function closeColorPop() {
  colorPop.hidden = true;
  colorBtn.setAttribute('aria-expanded', 'false');
}

function openPenPop() {
  closeColorPop();
  const btn = $('#pen-caret');
  const r = btn.getBoundingClientRect();
  penPop.hidden = false;
  penPop.style.left = `${Math.max(8, Math.min(r.left - 40, window.innerWidth - penPop.offsetWidth - 8))}px`;
  penPop.style.top = `${r.bottom + 6}px`;
  btn.setAttribute('aria-expanded', 'true');
}

function closePenPop() {
  penPop.hidden = true;
  $('#pen-caret').setAttribute('aria-expanded', 'false');
}

function renderInks() {
  inksEl.innerHTML = '';
  for (const ink of INKS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink';
    btn.dataset.ink = ink.id;
    btn.title = ink.name;
    btn.style.background = ink.color;
    btn.setAttribute('aria-pressed', String(ink.id === inkColor));
    btn.addEventListener('click', () => setInkColor(ink.id));
    inksEl.appendChild(btn);
  }
}

// ---------------------------------------------------------------- pictures

function stageCentreWorld() {
  const r = stage.getBoundingClientRect();
  const v = board().view;
  return { x: (r.width / 2 - v.x) / v.scale, y: (r.height / 2 - v.y) / v.scale };
}

function normaliseImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const max = 1400;
      const s = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round((img.naturalWidth || 1) * s));
      const h = Math.max(1, Math.round((img.naturalHeight || 1) * s));
      const heavy = src.length > 900000 || w * h > 700000;
      if (s === 1 && !heavy) return resolve({ src, w, h });
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      const type = heavy || !/^data:image\/(png|webp|gif|svg)/.test(src) ? 'image/jpeg' : 'image/png';
      resolve({ src: canvas.toDataURL(type, 0.85), w, h });
    };
    img.onerror = () => reject(new Error('bad image'));
    img.src = src;
  });
}

async function addImageFromSrc(src, at) {
  let meta;
  try {
    meta = await normaliseImage(src);
  } catch {
    return setStatus('That image could not be read.');
  }
  pushUndo();
  const width = Math.min(420, meta.w);
  const height = Math.round((width / meta.w) * meta.h);
  const p = at || stageCentreWorld();
  const item = {
    id: uid(), type: 'image', src: meta.src,
    x: Math.round(p.x - width / 2), y: Math.round(p.y - height / 2), w: width, h: height,
  };
  addItem(item);
  selection = new Set([item.id]);
  save();
  render();
  setStatus(`Image added (${meta.w}×${meta.h}).`);
}

function insertImageFile(file, at) {
  if (!file || !String(file.type).startsWith('image/')) return setStatus('That file is not an image.');
  const reader = new FileReader();
  reader.onload = () => addImageFromSrc(String(reader.result), at);
  reader.onerror = () => setStatus('Could not read that file.');
  reader.readAsDataURL(file);
}

async function linkImage() {
  const url = await askText('Image URL', '', { hint: 'A link that starts with https://…', okLabel: 'Add' });
  if (!url || !url.trim()) return;
  await addImageFromSrc(url.trim());
}

function startImageResize(e, el) {
  const it = itemById(el.dataset.id);
  if (!it) return;
  drag = { mode: 'image-resize', item: it, start: toWorld(e), w: it.w, h: it.h, pushed: false };
}

function imageResizeDrag(e) {
  if (!drag.pushed) {
    pushUndo();
    drag.pushed = true;
  }
  const p = toWorld(e);
  const it = drag.item;
  const ratio = drag.w / Math.max(1, drag.h);
  it.w = Math.max(80, Math.round(drag.w + (p.x - drag.start.x)));
  it.h = Math.max(60, Math.round(it.w / ratio));
  const el = imageEls.get(it.id);
  if (el) {
    el.style.width = `${it.w}px`;
    el.style.height = `${it.h}px`;
  }
}

// ------------------------------------------------------- copy between boards

function copySelection() {
  const items = board().items.filter((i) => selection.has(i.id));
  if (!items.length) return setStatus('Select something to copy first.');
  clipboard = JSON.parse(JSON.stringify(items));
  setStatus(`Copied ${items.length} item${items.length === 1 ? '' : 's'}. Switch board and paste.`);
}

function pasteClipboard() {
  if (!clipboard.length) return setStatus('Nothing copied yet — select something and press Ctrl/Cmd+C.');
  pushUndo();
  const b = board();
  const idMap = new Map(clipboard.map((it) => [it.id, uid()]));
  const made = [];
  for (const item of clipboard) {
    if (item.type === 'arrow') continue;
    const copy = JSON.parse(JSON.stringify(item));
    copy.id = idMap.get(item.id);
    copy.x = Math.round(item.x + 26);
    copy.y = Math.round(item.y + 26);
    if (copy.boxId) copy.boxId = idMap.get(copy.boxId) || null;
    addItem(copy);
    made.push(copy.id);
  }
  for (const item of clipboard) {
    if (item.type !== 'arrow') continue;
    const from = idMap.get(item.from) || (itemById(item.from) ? item.from : null);
    const to = idMap.get(item.to) || (itemById(item.to) ? item.to : null);
    if (!from && !to && !Number.isFinite(item.x1)) continue;
    addItem({ ...JSON.parse(JSON.stringify(item)), id: uid(), from: from || undefined, to: to || undefined });
  }
  selection = new Set(made);
  save();
  render();
  setStatus(`Pasted ${made.length} item${made.length === 1 ? '' : 's'} onto “${b.name}”.`);
}

// ------------------------------------------------------------ touch gestures

const pointers = new Map();
let pinch = null;

// Drop whatever gesture just started, so a hold or a second finger can take over.
function abortGesture() {
  const b = board();
  if (drag) {
    if (drag.mode === 'pen') {
      b.items = b.items.filter((i) => i.id !== drag.stroke.id);
      if (history.undoStack.length && history.undoStack[history.undoStack.length - 1].boardId === b.id) history.undoStack.pop();
    } else if (drag.mode === 'box' && !drag.moved) {
      b.items = b.items.filter((i) => i.id !== drag.box.id);
    } else if (drag.mode === 'erase' && drag.pushed) {
      b.items = JSON.parse(drag.snap);
    }
  }
  drag = null;
  if (lasso) {
    finishLasso();
    return;
  }
  if (marquee) {
    marqueeEl.hidden = true;
    marquee = null;
  }
  if (linking) {
    previewSvg.innerHTML = '';
    linking = null;
  }
  document.body.classList.remove('dragging', 'panning');
  render();
}

// Hold still with a finger or pen, then drag: the hand tool, for people with no
// middle mouse button. Letting go without moving still opens the touch menu.
let holdPress = null;

function cancelHold() {
  if (!holdPress) return;
  clearTimeout(holdPress.timer);
  holdPress.panning = false;
  holdPress.moved = true;
  holdPress = null;
  document.body.classList.remove('panning');
}

function holdGesture(e, onMenu) {
  const start = { x: e.clientX, y: e.clientY };
  const state = { id: e.pointerId, timer: 0, held: false, panning: false, moved: false, last: start };
  holdPress = state;
  const finish = () => {
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', up, true);
    if (holdPress === state) holdPress = null;
  };
  const move = (ev) => {
    if (ev.pointerId !== state.id) return;
    if (!state.held) {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) {
        state.moved = true;
        clearTimeout(state.timer);
        finish();
      }
      return;
    }
    state.panning = true;
    const b = board();
    b.view.x += ev.clientX - state.last.x;
    b.view.y += ev.clientY - state.last.y;
    state.last = { x: ev.clientX, y: ev.clientY };
    applyView();
  };
  const up = (ev) => {
    if (ev.pointerId !== state.id) return;
    clearTimeout(state.timer);
    document.body.classList.remove('panning');
    if (state.panning) {
      save();
      updateStatus();
    } else if (state.held && onMenu) {
      onMenu(ev.clientX, ev.clientY);
    }
    finish();
  };
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  state.timer = setTimeout(() => {
    if (holdPress !== state || state.moved) return;
    state.held = true;
    state.last = { x: start.x, y: start.y };
    abortGesture();
    document.body.classList.add('panning');
    setStatus('Move to pan the board · lift for the menu.');
  }, 320);
}

function pinchStart() {
  const pts = [...pointers.values()];
  if (pts.length < 2) return;
  cancelHold();
  if (drag || marquee || linking) abortGesture();
  const [a, b] = pts;
  pinch = {
    d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    mx: (a.x + b.x) / 2,
    my: (a.y + b.y) / 2,
    view: { ...board().view },
  };
}

function pinchMove() {
  const pts = [...pointers.values()];
  if (!pinch || pts.length < 2) return;
  const [a, b] = pts;
  const r = stage.getBoundingClientRect();
  const v = board().view;
  const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const scale = clampZoom(pinch.view.scale * (d / pinch.d));
  const wx = (pinch.mx - r.left - pinch.view.x) / pinch.view.scale;
  const wy = (pinch.my - r.top - pinch.view.y) / pinch.view.scale;
  v.scale = scale;
  v.x = mx - r.left - wx * scale;
  v.y = my - r.top - wy * scale;
  applyView();
}

function openBoardMenuAt(clientX, clientY) {
  const el = document.elementFromPoint(clientX, clientY)?.closest('.note, .box, .loose, .image-item');
  if (el && !selection.has(el.dataset.id)) {
    selection = new Set([el.dataset.id]);
    applySelection();
  } else if (!el && selection.size) {
    selection.clear();
    applySelection();
  }
  const title = !el && selection.size > 1 ? `${selection.size} selected` : null;
  openMenu(clientX, clientY, menuGroupsAt(toWorld({ clientX, clientY }), el), title || menuFeatureTitle);
}

// ----------------------------------------------------------- right-click menu

function selectAll() {
  selection = new Set(board().items
    .filter((i) => layerOf(i) === activeLayer())
    .filter((i) => i.type === 'note' || i.type === 'box' || i.type === 'text' || i.type === 'image')
    .map((i) => i.id));
  applySelection();
  updateStatus();
}

function createTextAt(p, edit = false) {
  pushUndo();
  const item = makeText(p.x, p.y, '');
  addItem(item);
  selection = new Set([item.id]);
  save();
  render();
  if (edit) startLooseEditing(textEls.get(item.id), item);
  return item;
}

// Focus on the next frame: the click that creates the writing is still settling,
// and focusing now would be undone by it (which would blur and delete the empty text).
function startLooseEditing(el, item) {
  if (!el || !item) return;
  requestAnimationFrame(() => {
    if (itemById(item.id)) beginLooseEdit(el, item);
  });
}

function createNoteAt(p) {
  pushUndo();
  const note = makeNote(p.x - NOTE_W / 2, p.y - NOTE_H / 2);
  addItem(note);
  selection = new Set([note.id]);
  save();
  render();
  beginEdit(noteEls.get(note.id), note);
}

function beginLooseEdit(el, item) {
  if (!el || !item) return;
  editState = { item, el, before: item.text || '', snap: snapshot(), loose: true };
  el.contentEditable = 'true';
  el.focus();
  placeCaretEnd(el);
  el.addEventListener('blur', endLooseEdit, { once: true });
  el.addEventListener('keydown', inlineEditKeys);
  showInlineRte(item, el, item.text || '');
}

function endLooseEdit() {
  if (!editState || !editState.loose) return;
  const { item, el, before, snap } = editState;
  editState = null;
  hideInlineRte();
  el.contentEditable = 'false';
  const text = el.textContent.replace(/\u00a0/g, ' ').replace(/[ \t]+$/gm, '').trim();
  item.text = text;
  if (text !== before) pushUndo(snap);
  if (!text) {
    board().items = board().items.filter((i) => i.id !== item.id);
    selection.delete(item.id);
  }
  save();
  render();
}

// Selected writing becomes paper: one note per piece, sized to fit its words.
function makeNotesFromSelection() {
  const b = board();
  const texts = b.items.filter((i) => i.type === 'text' && selection.has(i.id) && String(i.text || '').trim());
  if (!texts.length) return setStatus('Select some writing first — marquee over it, or loop the pen around it.');
  pushUndo();
  const made = [];
  for (const t of texts) {
    const note = makeNote(t.x - 13, t.y - 16, t.text, noteColor);
    note.w = Math.max(NOTE_W, Math.round((t.w || NOTE_W) + 30));
    note.h = Math.max(NOTE_H, Math.round((t.h || NOTE_H) + 34));
    addItem(note);
    made.push(note.id);
  }
  const gone = new Set(texts.map((t) => t.id));
  b.items = b.items.filter((i) => !gone.has(i.id));
  selection = new Set(made);
  save();
  render();
  setStatus(`Made ${made.length} note${made.length === 1 ? '' : 's'} from the writing.`);
}

// Phones and foldables get the menu as a bottom sheet: full width, near the
// thumb, with 48px rows. Larger screens keep a popover near the pointer.
function sheetMenuWanted() {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  return window.innerWidth <= 820 || (coarse && window.innerWidth <= 1024);
}

let menuReturnFocus = null;
let menuPoint = null;

// One door for every copy into a section: the selection, a sheet or a group.
function openCopyAsSection({ target = null, sheetId = '' } = {}) {
  const b = board();
  const rows = [];
  const picked = b.items.filter((it) => selection.has(it.id) && it.type !== 'arrow');
  if (picked.length) {
    rows.push({ label: `The selection (${picked.length} object${picked.length === 1 ? '' : 's'})`, run: () => copySelectionToNewBoard() });
  }
  if (sheetId) {
    const sh = sheetOf(b, sheetId);
    if (sh && sh.kind !== 'board') {
      const n = b.items.filter((it) => layerOf(it) === sheetId).length;
      rows.push({ label: `The sheet “${sh.name}” (${n} object${n === 1 ? '' : 's'})`, run: () => copySheetToNewBoard(sheetId) });
    }
  }
  const grp = groupAt(target) || (selection.size === 1 ? groupAt(itemById([...selection][0])) : null);
  if (grp) {
    const n = groupMembers(grp.id).length;
    rows.push({ label: `The group (${n} object${n === 1 ? '' : 's'})`, run: () => copyGroupToNewBoard(grp.id) });
  }
  const dlg = document.createElement('dialog');
  dlg.className = 'ask';
  const head = document.createElement('h2');
  head.textContent = 'Copy as a section';
  dlg.append(head);
  const note = document.createElement('p');
  note.className = 'muted';
  note.textContent = "The new board is a part of the map. It keeps the place and the zoom of this board.";
  dlg.append(note);
  const list = document.createElement('div');
  list.className = 'cs-list';
  for (const row of rows) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn ghost';
    btn.style.cssText = 'display:block;width:100%;text-align:left;margin:0 0 6px;';
    btn.textContent = row.label;
    btn.addEventListener('click', () => {
      dlg.close();
      dlg.remove();
      row.run();
    });
    list.append(btn);
  }
  // One choice needs no card: go straight there.
  if (rows.length === 1) return rows[0].run();
  if (!rows.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'Pick objects, a sheet or a group first.';
    list.append(empty);
  }
  dlg.append(list);
  const row = document.createElement('menu');
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn';
  close.textContent = 'Cancel';
  close.addEventListener('click', () => { dlg.close(); dlg.remove(); });
  dlg.addEventListener('cancel', () => { dlg.close(); dlg.remove(); });
  row.append(close);
  dlg.append(row);
  document.body.append(dlg);
  dlg.showModal();
}

function openMenu(clientX, clientY, groups, title) {
  menuPoint = { x: clientX, y: clientY };
  const flat = [];
  const body = groups.filter((g) => g && (Array.isArray(g) ? g.length : true)).map((group, gi) => {
    if (!Array.isArray(group) && group.kind === 'quick') {
      const btns = group.items.map((item) => {
        flat.push(item);
        return `<button type="button" role="menuitem" class="fc-mq-btn${item.danger ? ' danger' : ''}" data-m="${flat.length - 1}" title="${escapeHtml(item.label)}"><span class="fc-mq-ico">${item.ico || ''}</span><span>${escapeHtml(item.short || item.label)}</span></button>`;
      }).join('');
      return `${gi ? '<hr role="separator">' : ''}<div class="fc-menu-quick">${btns}</div>`;
    }
    if (!Array.isArray(group) && group.kind === 'swatches') {
      const btns = group.swatches.map((sw) => {
        flat.push(sw);
        const cls = sw.transparent ? 'fc-msw-btn is-none' : 'fc-msw-btn';
        const style = sw.transparent ? '' : ` style="background:${sw.color}"`;
        return `<button type="button" role="menuitem" class="${cls}" data-m="${flat.length - 1}" title="${escapeHtml(sw.label)}" aria-label="${escapeHtml(sw.label)}"${style}>${sw.transparent ? '∅' : ''}</button>`;
      }).join('');
      return `${gi ? '<hr role="separator">' : ''}<div class="fc-menu-sw-row"><span class="fc-menu-sw-lbl">${escapeHtml(group.label)}</span><div class="fc-menu-sw-grid">${btns}</div></div>`;
    }
    const buttons = group.map((item) => {
      flat.push(item);
      const ico = item.ico ? `<span class="fc-m-ico" aria-hidden="true">${escapeHtml(item.ico)}</span>` : '<span class="fc-m-ico" aria-hidden="true"></span>';
      return `<button type="button" role="menuitem" data-m="${flat.length - 1}"${item.disabled ? ' disabled' : ''}>${ico}<span class="fc-m-lbl">${escapeHtml(item.label)}</span>${item.hint ? `<kbd>${escapeHtml(item.hint)}</kbd>` : ''}</button>`;
    }).join('');
    return `${gi ? '<hr role="separator">' : ''}${buttons}`;
  }).join('');

  const sheet = sheetMenuWanted();
  menuEl.classList.toggle('menu-sheet', sheet);
  menuEl.innerHTML = `${sheet ? '<span class="menu-grip" aria-hidden="true"></span>' : ''}${title ? `<div class="menu-title">${escapeHtml(title)}</div>` : ''}${body}`;
  menuEl._flat = flat;
  menuEl.setAttribute('role', 'menu');
  menuEl.setAttribute('aria-label', title || 'Actions');
  menuEl.hidden = false;

  if (sheet) {
    menuEl.style.left = '';
    menuEl.style.top = '';
  } else {
    menuEl.style.left = '0px';
    menuEl.style.top = '0px';
    const r = menuEl.getBoundingClientRect();
    const margin = 12;
    let left = clientX;
    let top = clientY;
    if (left + r.width > window.innerWidth - margin) left = window.innerWidth - r.width - margin;
    if (top + r.height > window.innerHeight - margin) top = clientY - r.height;
    menuEl.style.left = `${Math.max(margin, left)}px`;
    menuEl.style.top = `${Math.max(margin, top)}px`;
  }

  menuReturnFocus = document.activeElement;
  menuEl.querySelector('button:not([disabled])')?.focus({ preventScroll: true });
}

function closeMenu() {
  if (menuEl.hidden) return;
  menuEl.hidden = true;
  menuEl.classList.remove('menu-sheet');
  menuEl.innerHTML = '';
  menuEl._flat = null;
  if (menuReturnFocus && menuReturnFocus.isConnected) menuReturnFocus.focus({ preventScroll: true });
  menuReturnFocus = null;
}

menuEl.addEventListener('keydown', (e) => {
  const buttons = [...menuEl.querySelectorAll('button:not([disabled])')];
  if (!buttons.length) return;
  const at = buttons.indexOf(document.activeElement);
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeMenu();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    e.stopPropagation();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    buttons[(at + step + buttons.length) % buttons.length].focus();
  } else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    e.stopPropagation();
    buttons[e.key === 'Home' ? 0 : buttons.length - 1].focus();
  }
});

// A feature can name the menu from the same event that adds its rows, for
// example "Device · print-3". menuGroupsAt fills this, and the caller passes it
// to openMenu.
let menuFeatureTitle = '';

function menuGroupsAt(p, itemEl) {
  menuFeatureTitle = '';
  const sel = [...selection].map(itemById).filter(Boolean);
  const notes = sel.filter((i) => i.type === 'note');
  const texts = sel.filter((i) => i.type === 'text');
  const target = itemEl ? itemById(itemEl.dataset.id) : null;
  const groups = [];

  // Modern Fabric Quick-Action Bar & Inline Fill/Outline Swatches for Selected Objects
  if (sel.length) {
    const quickItems = [];
    if (target?.type === 'box') quickItems.push({ ico: '✎', short: 'Edit', label: 'Edit label', action: () => beginLabelEdit(boxEls.get(target.id), target) });
    else if (target?.type === 'note') quickItems.push({ ico: '✎', short: 'Edit', label: 'Edit text', action: () => beginEdit(noteEls.get(target.id), target) });
    else if (target?.type === 'text') quickItems.push({ ico: '✎', short: 'Edit', label: 'Edit writing', action: () => beginLooseEdit(textEls.get(target.id), target) });
    quickItems.push({ ico: '⧉', short: 'Dup', label: 'Duplicate', action: duplicate });
    quickItems.push({ ico: '⭐', short: 'Holder', label: 'Copy to Holder', action: () => studioDock?.copyToHolder() });
    quickItems.push({ ico: '📦', short: 'Move', label: 'Move to Holder', action: () => studioDock?.moveToHolder() });
    quickItems.push({ ico: '🗑', short: 'Del', label: 'Delete', danger: true, action: deleteSelection });
    groups.push({ kind: 'quick', items: quickItems });

    // A feature can add rows of its own here. NetCraft adds what a device tile
    // can do: open a port, scan more ports, link to another system.
    const menuDetail = { groups, items: sel, target, point: p, title: '' };
    try {
      document.dispatchEvent(new CustomEvent('craft:menu', { detail: menuDetail }));
    } catch (e) {
      // A feature that throws must not cost the whole menu. Say so in the
      // console, so the fault is not hidden.
      console.warn('craft:menu listener failed:', e);
    }
    if (typeof menuDetail.title === 'string') menuFeatureTitle = menuDetail.title;

    // A selected connection gets its own actions, whether it draws a line or is
    // only a symbol between the two things it joins.
    const linkSel = sel.filter((it) => it.type === 'arrow');
    if (linkSel.length) {
      groups.push([
        { label: 'Edit link label or symbol…', hint: 'Dbl-click', action: () => editLinkLabel(linkSel[0].id) },
        { label: 'Clear link label', action: () => setLinkLabel('') },
      ], [
        { label: 'No line — symbol only', action: () => styleLinks({ dash: 'none' }) },
        { label: 'Solid line', action: () => styleLinks({ dash: 'solid' }) },
        { label: 'Large label (24px)', action: () => styleLinks({ labelSize: 24 }) },
      ]);
    }

    const hasBoxOrNote = sel.some((it) => it.type === 'box' || it.type === 'note');
    if (hasBoxOrNote) {
      const setFillAll = (val, name) => {
        pushUndo();
        for (const it of sel) {
          if (it.type === 'box') {
            if (val === 'transparent') { it.fill = 'transparent'; delete it.color; delete it.material; }
            else { it.fill = val; delete it.material; }
          } else if (it.type === 'note') {
            if (val === 'transparent') it.customBg = 'transparent';
            else it.customBg = val;
          }
        }
        save();
        render();
        setStatus(val === 'transparent' ? 'Set to transparent (outline only).' : `Fill set to ${name}.`);
      };
      const fillSwatches = [
        { transparent: true, label: 'Transparent (Outline Only)', action: () => setFillAll('transparent', 'Transparent') },
        { color: '#fff176', label: 'Fill Yellow', action: () => setFillAll('#fff176', 'Yellow') },
        { color: '#90d5ff', label: 'Fill Blue', action: () => setFillAll('#90d5ff', 'Blue') },
        { color: '#9ee6b8', label: 'Fill Green', action: () => setFillAll('#9ee6b8', 'Green') },
        { color: '#ff9eb5', label: 'Fill Pink', action: () => setFillAll('#ff9eb5', 'Pink') },
        { color: '#ffb87a', label: 'Fill Orange', action: () => setFillAll('#ffb87a', 'Orange') },
        { color: '#cbb7ff', label: 'Fill Lilac', action: () => setFillAll('#cbb7ff', 'Lilac') },
        { color: '#ffffff', label: 'Fill White', action: () => setFillAll('#ffffff', 'White') },
      ];
      groups.push({ kind: 'swatches', label: 'Fill', swatches: fillSwatches });

      if (sel.some((it) => it.type === 'box')) {
        const setOutlineAll = (val, name) => {
          pushUndo();
          for (const it of sel) {
            if (it.type === 'box') it.stroke = val;
          }
          save();
          render();
          setStatus(`Outline colour set to ${name}.`);
        };
        const outSwatches = [
          { color: '#1b1a19', label: 'Outline Charcoal', action: () => setOutlineAll('#1b1a19', 'Charcoal') },
          { color: '#0078d4', label: 'Outline Blue', action: () => setOutlineAll('#0078d4', 'Fabric Blue') },
          { color: '#e81123', label: 'Outline Red', action: () => setOutlineAll('#e81123', 'Crimson') },
          { color: '#107c10', label: 'Outline Green', action: () => setOutlineAll('#107c10', 'Emerald') },
          { color: '#f7630c', label: 'Outline Orange', action: () => setOutlineAll('#f7630c', 'Tangerine') },
          { color: '#8764b8', label: 'Outline Violet', action: () => setOutlineAll('#8764b8', 'Violet') },
          { color: '#00b7c3', label: 'Outline Teal', action: () => setOutlineAll('#00b7c3', 'Teal') },
          { color: '#ffffff', label: 'Outline White', action: () => setOutlineAll('#ffffff', 'White') },
        ];
        groups.push({ kind: 'swatches', label: 'Outline', swatches: outSwatches });
      }
    }
  }

  if (target?.type === 'text') {
    groups.push([
      { label: 'Edit writing', hint: 'Double-click', action: () => beginLooseEdit(textEls.get(target.id), target) },
      { label: 'Edit in dialog…', hint: 'Formatting', action: () => openEditDialog(target) },
      { label: texts.length > 1 ? `Make ${texts.length} notes from the writing` : 'Make it a note', hint: '↩', action: makeNotesFromSelection },
    ]);
  } else if (target?.type === 'note') {
    groups.push([
      { label: 'Edit text', hint: 'Double-click', action: () => beginEdit(noteEls.get(target.id), target) },
      { label: 'Edit in dialog…', hint: 'Formatting', action: () => openEditDialog(target) },
      { label: 'Colour…', hint: colourHint(), action: openColourForSelection },
      {
        label: 'Link from this note',
        hint: 'L',
        action: () => {
          selection = new Set([target.id]);
          applySelection();
          setTool('link');
          setStatus('Drag from that note to another.');
        },
      },
    ]);
  } else if (target?.type === 'box') {
    groups.push([
      { label: 'Edit label', hint: 'Double-click', action: () => beginLabelEdit(boxEls.get(target.id), target) },
      { label: 'Edit in dialog…', hint: 'Formatting', action: () => openEditDialog(target) },
      ...(target.material ? [] : [{
        label: target.img ? 'Change shape image…' : 'Fill shape with image…',
        hint: 'Image',
        action: () => { closeMenu(); chooseShapeImage(target.id); },
      }]),
      {
        label: target.container ? '☑ Hold what’s inside' : '☐ Hold what’s inside',
        hint: 'Group',
        action: () => {
          pushUndo();
          target.container = !target.container;
          save();
          render();
          setStatus(target.container ? 'Shape now holds items inside it when dragged.' : 'Shape no longer holds items inside it.');
        },
      },
      { label: 'Colour…', hint: colourHint(), action: openColourForSelection },
    ]);
    if (target.img && !target.material) {
      groups.push([
        ['fill', 'Image: fill (crop)'],
        ['stretch', 'Image: stretch'],
        ['whole', 'Image: whole image'],
        ['tile', 'Image: tile'],
        ['centre', 'Image: centre at size'],
      ].map(([fit, label]) => ({
        label,
        hint: target.imgFit === fit ? '✓' : '',
        action: () => { closeMenu(); setShapeImageFit(target, fit); },
      })).concat([
        { label: 'Remove shape image', danger: true, action: () => { closeMenu(); clearShapeImage(target); } },
      ]));
    }
  } else {
    groups.push([
      { label: 'Write here', hint: 'W', action: () => createTextAt(p, true) },
      { label: 'New note here', hint: 'N', action: () => createNoteAt(p) },
    ]);
  }

  const actions = [];
  if (texts.length && target?.type !== 'text') {
    actions.push({ label: texts.length > 1 ? `Make ${texts.length} notes from the writing` : 'Make note from writing', action: makeNotesFromSelection });
  }
  if (notes.length >= 2) actions.push({ label: `Combine ${notes.length} notes into a box`, hint: 'G', action: combine });
  if (boxedNotes().length) actions.push({ label: 'Uncombine into free notes', hint: '⇧G', action: uncombine });
  if (notes.length >= 2) actions.push({ label: 'Tidy selection', ico: '☰', hint: 'T', action: tidy });
  if (sel.some((it) => it.kind === 'line')) {
    const box = stage.getBoundingClientRect();
    const view = board().view;
    const at = { x: box.left + view.x + p.x * view.scale, y: box.top + view.y + p.y * view.scale };
    actions.push({ label: 'Line style…', action: () => { closeMenu(); openRulePop(at); } });
  }
  if (target?.type !== 'note' && target?.type !== 'box' && sel.some((it) => it.type === 'note' || it.type === 'box')) {
    actions.push({ label: 'Colour…', ico: '●', hint: colourHint(), action: openColourForSelection });
  }
  if (sel.some((it) => ['note', 'box', 'image'].includes(it.type))) {
    actions.push({ label: 'Make bigger', ico: '＋', action: () => resizeSelection(1.12) });
    actions.push({ label: 'Make smaller', ico: '－', action: () => resizeSelection(1 / 1.12) });
  }
  if (sel.length) {
    actions.push({ label: 'Bring to front', ico: '⤒', hint: 'Alt+Shift+]', action: () => reorderSelection('front') });
    actions.push({ label: 'Bring forward', hint: 'Alt+]', action: () => reorderSelection('forward') });
    actions.push({ label: 'Send backward', hint: 'Alt+[', action: () => reorderSelection('backward') });
    actions.push({ label: 'Send to back', ico: '⤓', hint: 'Alt+Shift+[', action: () => reorderSelection('back') });
  }
  if (sel.length) actions.push({ label: 'Copy', ico: '⧉', hint: '⌘C', action: copySelection });
  if (clipboard.length) actions.push({ label: 'Paste here', ico: '⇩', hint: '⌘V', action: pasteClipboard });
  if (sel.length) actions.push({ label: sel.length > 1 ? `Duplicate ${sel.length} items` : 'Duplicate', ico: '⧉', hint: '⌘D', action: duplicate });
  if (sel.length) actions.push({ label: 'Copy as items (JSON)', action: shareSelection });
  if (sel.length || groupAt(target)) {
    actions.push({ label: 'Copy as a section…', ico: '▤', action: () => openCopyAsSection({ target }) });
  }
  if (sel.length) actions.push({ label: sel.length > 1 ? `Merge ${sel.length} items into one picture` : 'Merge into one picture', ico: '▦', hint: 'Section', action: flattenSelection });
  if (sel.length) actions.push({ label: 'Export selection as PNG', ico: '▣', action: exportSelection });
  if (sel.length) {
    const layers = new Set(sel.map((it) => it.layer || 'base'));
    const one = layers.size === 1 ? [...layers][0] : '';
    if (one !== 'base') {
      actions.push({ label: 'Copy to board', hint: 'Keep overlay', action: () => copySelectionToSheet('base') });
      actions.push({ label: 'Move to board', hint: 'Commit', action: () => moveSelectionToSheet('base') });
    }
    if (one !== 'tracing') {
      actions.push({ label: 'Copy to tracing paper', action: () => copySelectionToSheet('tracing', 'front') });
      actions.push({ label: 'Copy to tracing (Back side)', hint: 'Protect front', action: () => copySelectionToSheet('tracing', 'back') });
      actions.push({ label: 'Move to tracing paper', action: () => moveSelectionToSheet('tracing', 'front') });
    } else {
      const curSide = sel[0]?.side === 'back' ? 'back' : 'front';
      actions.push({ label: curSide === 'back' ? 'Move to Tracing (Front side)' : 'Transfer to Tracing (Back side)', hint: 'Flip side', action: () => moveSelectionToSheet('tracing', curSide === 'back' ? 'front' : 'back') });
    }
    if (one !== 'film') {
      actions.push({ label: 'Copy to clear film', action: () => copySelectionToSheet('film', 'front') });
      actions.push({ label: 'Copy to clear film (Back side)', hint: 'Protect front', action: () => copySelectionToSheet('film', 'back') });
      actions.push({ label: 'Move to clear film', action: () => moveSelectionToSheet('film', 'front') });
    } else {
      const curSide = sel[0]?.side === 'back' ? 'back' : 'front';
      actions.push({ label: curSide === 'back' ? 'Move to Clear Film (Front side)' : 'Transfer to Clear Film (Back side)', hint: 'Flip side', action: () => moveSelectionToSheet('film', curSide === 'back' ? 'front' : 'back') });
    }
  }
  if (sel.length) {
    actions.push({ label: 'Copy to Holder', ico: '★', hint: '⭐', action: () => studioDock?.copyToHolder() });
    actions.push({ label: 'Move to Holder', hint: '📦', action: () => studioDock?.moveToHolder() });
  }
  const held = studioDock?.getEntries?.() || [];
  if (held.length) {
    const top = held[0];
    actions.push({ label: `Copy from Holder: “${top.name}”`, action: () => studioDock.pullFromHolder(top.id, { move: false, at: p }) });
    actions.push({ label: `Move from Holder: “${top.name}”`, action: () => studioDock.pullFromHolder(top.id, { move: true, at: p }) });
  }
  if (sel.length) actions.push({ label: sel.length > 1 ? `Delete ${sel.length} items` : 'Delete', hint: '⌫', action: deleteSelection });
  if (actions.length) groups.push(actions);

  if (target) {
    groups.push([
      { label: 'Write here', hint: 'W', action: () => createTextAt(p, true) },
      { label: 'New note here', hint: 'N', action: () => createNoteAt(p) },
    ]);
  }
  groups.push([
    { label: 'Insert image…', action: () => { closeMenu(); imageInput.click(); } },
    { label: 'Link an image…', action: () => { closeMenu(); linkImage(); } },
  ]);
  groups.push([
    { label: 'Select all on this sheet', hint: '⌘A', action: selectAll },
    { label: 'Fit board', hint: 'F', action: fitView },
    { label: 'Brain dump…', action: () => { closeMenu(); dumpDialog.showModal(); } },
  ]);
  return groups;
}

// ------------------------------------------------------------------ export

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines, align = 'left') {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  let line = '';
  let lines = 0;
  const put = (value, index) => {
    const width = ctx.measureText(value).width;
    const dx = align === 'center' ? (maxWidth - width) / 2 : align === 'right' ? maxWidth - width : 0;
    ctx.fillText(value, x + dx, y + index * lineHeight);
  };
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      put(line, lines);
      lines += 1;
      line = word;
      if (lines >= maxLines) return;
    } else {
      line = test;
    }
  }
  if (line && lines < maxLines) put(line, lines);
}

// Canvas font for an item's formatting, so PNG exports match the board.
function canvasFont(ctx, it, size) {
  ctx.font = `${it.fontStyle === 'italic' ? 'italic ' : ''}${Number(it.fontWeight) >= 600 ? '700 ' : ''}${size}px ${HAND_FONT}`;
}

function drawDots(ctx, bounds, pad, surface) {
  const color = surface === 'black'
    ? 'rgba(255,255,255,0.14)'
    : surface === 'cork'
      ? 'rgba(60,34,8,0.20)'
      : 'rgba(70,58,34,0.18)';
  ctx.save();
  ctx.fillStyle = color;
  let count = 0;
  const startX = Math.ceil((bounds.x - pad) / GRID) * GRID;
  const startY = Math.ceil((bounds.y - pad) / GRID) * GRID;
  for (let x = startX; x < bounds.x + bounds.w + pad && count < 12000; x += GRID) {
    for (let y = startY; y < bounds.y + bounds.h + pad && count < 12000; y += GRID) {
      ctx.beginPath();
      ctx.arc(x, y, 1.1, 0, Math.PI * 2);
      ctx.fill();
      count += 1;
    }
  }
  ctx.restore();
}

function drawCork(ctx, bounds, pad, w, h) {
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 1400; i += 1) {
    const x = bounds.x - pad + rand() * w;
    const y = bounds.y - pad + rand() * h;
    const r = 0.6 + rand() * 1.8;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(112, 72, 30, 0.22)' : 'rgba(255, 232, 190, 0.22)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function slug(text) {
  return String(text || 'board').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'board';
}

// Shared by the PNG export and the sheet snapshot: both paint the same items.
async function loadItemImages(items) {
  const images = new Map();
  for (const it of items) {
    const src = it.type === 'image' ? it.src : it.type === 'box' ? it.img : null;
    if (!src) continue;
    const img = new Image();
    img.src = src;
    try {
      await img.decode();
    } catch {
      /* a broken picture just does not appear */
    }
    images.set(it.id, img);
  }
  return images;
}

function paintImageFit(ctx, img, it) {
  const w = it.w;
  const h = it.h;
  const iw = img.width || 1;
  const ih = img.height || 1;
  const fit = ['stretch', 'fill', 'whole', 'tile', 'centre'].includes(it.imgFit) ? it.imgFit : 'fill';
  if (fit === 'stretch') {
    ctx.drawImage(img, 0, 0, w, h);
  } else if (fit === 'fill' || fit === 'whole') {
    const scale = fit === 'fill' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else if (fit === 'centre') {
    const scale = Math.min(1, w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else {
    const scale = Math.min(1, 140 / Math.max(iw, ih));
    ctx.save();
    ctx.scale(scale, scale);
    ctx.fillStyle = ctx.createPattern(img, 'repeat');
    ctx.fillRect(0, 0, w / scale, h / scale);
    ctx.restore();
  }
}

function paintItems(ctx, b, items, images) {
  for (const it of items) {
    if (it.type !== 'image') continue;
    const img = images.get(it.id);
    if (!img || !img.width) continue;
    ctx.save();
    ctx.shadowColor = 'rgba(20, 14, 4, 0.25)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 8;
    ctx.drawImage(img, it.x, it.y, it.w, it.h);
    ctx.restore();
  }

  for (const it of items) {
    if (it.type !== 'box') continue;
    const stroke = b.surface === 'black' ? 'rgba(235,230,218,0.7)' : b.surface === 'cork' ? 'rgba(58,36,10,0.7)' : 'rgba(58,50,34,0.68)';
    ctx.save();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = stroke;
    ctx.lineJoin = 'round';
    const picture = images.get(it.id);
    if (it.shape) {
      ctx.translate(it.x, it.y);
      const path = new Path2D(flowPath(it.shape, it.w, it.h));
      if (picture && picture.width) {
        ctx.save();
        ctx.clip(path);
        paintImageFit(ctx, picture, it);
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fill(path);
      ctx.stroke(path);
    } else {
      if (picture && picture.width) {
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.beginPath();
        ctx.rect(0, 0, it.w, it.h);
        ctx.clip();
        paintImageFit(ctx, picture, it);
        ctx.restore();
      }
      const outline = roughRectPoints(it.x, it.y, it.w, it.h, it.id);
      ctx.beginPath();
      outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fill();
      ctx.stroke();
      const second = roughRectPoints(it.x + 1.2, it.y - 1.4, it.w, it.h, `${it.id}-b`);
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      second.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();

    if (it.label) {
      ctx.save();
      ctx.translate(it.x + 30, it.y - 8);
      ctx.rotate((-1.4 * Math.PI) / 180);
      const runs = displayRuns(it.label, it.rich, it.list);
      const labelLines = splitRunsLines(runs.length ? runs : [{ t: it.label }]);
      const fontFor = (run) => `${run.i === 1 ? 'italic ' : ''}${run.b === 1 ? '700 ' : ''}13px ${HAND_FONT}`;
      const widths = labelLines.map((line) => {
        let total = 0;
        for (const run of line) {
          ctx.font = fontFor(run);
          total += ctx.measureText(run.t).width;
        }
        return total;
      });
      const textW = Math.max(0, ...widths);
      const lineH = 17;
      ctx.fillStyle = 'rgba(255, 232, 150, 0.94)';
      ctx.fillRect(-7, -12, textW + 14, (labelLines.length - 1) * lineH + 22);
      ctx.textBaseline = 'middle';
      labelLines.forEach((line, i) => {
        let x = 0;
        for (const run of line) {
          ctx.font = fontFor(run);
          ctx.fillStyle = run.c || '#3a2c05';
          ctx.fillText(run.t, x, i * lineH);
          const width = ctx.measureText(run.t).width;
          if (run.u === 1) ctx.fillRect(x, i * lineH + 5, width, 1.2);
          x += width;
        }
      });
      ctx.restore();
    }
  }

  for (const it of items) {
    if (it.type !== 'trace') continue;
    const src = traceSource(it);
    const pal = palette((src && src.color) || 'yellow');
    const words = src ? src.text ?? src.label ?? '' : 'source gone';
    const paper = roughRectPoints(it.x, it.y, it.w, it.h, it.id, 18);
    ctx.save();
    if (!src) ctx.globalAlpha = 0.5;
    ctx.beginPath();
    paper.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = pal.bg;
    ctx.fill();
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = 'rgba(46,42,34,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    paper.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.clip();
    if (src && src.type === 'stroke' && Array.isArray(src.points) && src.points.length > 1) {
      const xs = src.points.map((q) => q[0]);
      const ys = src.points.map((q) => q[1]);
      const bx = Math.min(...xs);
      const by = Math.min(...ys);
      const bw = Math.max(1, Math.max(...xs) - bx);
      const bh = Math.max(1, Math.max(...ys) - by);
      const scale = Math.min((it.w - 28) / bw, (it.h - 28) / bh);
      ctx.save();
      ctx.translate(it.x + (it.w - bw * scale) / 2, it.y + (it.h - bh * scale) / 2);
      ctx.scale(scale, scale);
      ctx.translate(-bx, -by);
      ctx.beginPath();
      src.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = src.color || '#23262d';
      ctx.lineWidth = Math.max(1, (src.width || 2.5) / scale);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = pal.ink;
      ctx.font = `17px ${HAND_FONT}`;
      ctx.textBaseline = 'top';
      wrapText(ctx, words, it.x + 14, it.y + 15, it.w - 28, 23, Math.max(1, Math.floor((it.h - 26) / 23)));
    }
    ctx.fillStyle = 'rgba(255,253,243,0.92)';
    ctx.fillRect(it.x + 6, it.y - 9, 44, 16);
    ctx.fillStyle = '#6b6355';
    ctx.font = `10px ${HAND_FONT}`;
    ctx.fillText('trace', it.x + 10, it.y - 6);
    ctx.restore();
  }

  for (const it of items) {
    if (it.type !== 'note') continue;
    const pal = palette(it.color);
    const rot = (tiltOf(it) * Math.PI) / 180;
    const cx = it.x + it.w / 2;
    const cy = it.y + it.h / 2;
    const paper = roughRectPoints(it.x, it.y, it.w, it.h, it.id, 18);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.translate(-cx, -cy);

    ctx.save();
    ctx.shadowColor = 'rgba(24, 18, 6, 0.24)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 7;
    ctx.beginPath();
    paper.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = pal.bg;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    paper.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.clip();
    const noteSize = Number(it.fontSize) || 17;
    ctx.fillStyle = it.ink || pal.ink;
    canvasFont(ctx, it, noteSize);
    ctx.textBaseline = 'top';
    wrapText(ctx, it.text, it.x + 14, it.y + 15, it.w - 28, Math.round(noteSize * 1.35), Math.max(1, Math.floor((it.h - 26) / Math.round(noteSize * 1.35))), it.align || 'left');
    ctx.restore();

    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    ctx.beginPath();
    ctx.moveTo(it.x + it.w - 16, it.y + it.h);
    ctx.lineTo(it.x + it.w, it.y + it.h - 16);
    ctx.lineTo(it.x + it.w, it.y + it.h);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  // writing sits above the paper, the way marker does on a real board
  for (const it of items) {
    if (it.type !== 'text' || !String(it.text || '').trim()) continue;
    const size = it.size || 26;
    ctx.save();
    ctx.fillStyle = it.ink || (b.surface === 'black' ? '#f4efe3' : b.surface === 'cork' ? '#2c1b06' : '#23262d');
    canvasFont(ctx, it, size);
    ctx.textBaseline = 'top';
    wrapText(ctx, it.text, it.x + 2, it.y + 4, Math.max(140, (it.w || 300) - 6), Math.round(size * 1.28), 60, it.align || 'left');
    ctx.restore();
  }

  for (const it of items) {
    if (it.type !== 'stroke' || !it.points.length) continue;
    const route = it.kind === 'line' ? lineRoute(it.line, it.points, it.id) : it.points;
    ctx.beginPath();
    route.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = it.color;
    ctx.lineWidth = it.width || 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  for (const it of items) {
    if (it.type !== 'arrow') continue;
    const ends = arrowEnds(it);
    if (!ends) continue;
    const look = arrowShape(it, ends);
    ctx.strokeStyle = look.color;
    ctx.lineWidth = look.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(look.dash === 'dashed' ? [11, 7] : look.dash === 'dotted' ? [2, 6] : []);
    ctx.beginPath();
    ctx.moveTo(ends.p1.x, ends.p1.y);
    if (look.line === 'straight') ctx.lineTo(ends.p2.x, ends.p2.y);
    else {
      const mid = { x: (ends.p1.x + ends.p2.x) / 2, y: (ends.p1.y + ends.p2.y) / 2 };
      const bend = arrowSketch(ends.p1, ends.p2, it.id).control;
      ctx.quadraticCurveTo(bend.x, bend.y, ends.p2.x, ends.p2.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    if (look.ends === 'one' || look.ends === 'both') {
      const angle = Math.atan2(ends.p2.y - (look.line === 'straight' ? (ends.p1.y + ends.p2.y) / 2 : arrowSketch(ends.p1, ends.p2, it.id).control.y), ends.p2.x - (look.line === 'straight' ? (ends.p1.x + ends.p2.x) / 2 : arrowSketch(ends.p1, ends.p2, it.id).control.x));
      const head = Math.min(15, 8 + Math.hypot(ends.p2.x - ends.p1.x, ends.p2.y - ends.p1.y) * 0.06);
      ctx.beginPath();
      ctx.moveTo(ends.p2.x - head * Math.cos(angle - 0.5), ends.p2.y - head * Math.sin(angle - 0.5));
      ctx.lineTo(ends.p2.x, ends.p2.y);
      ctx.lineTo(ends.p2.x - head * Math.cos(angle + 0.5), ends.p2.y - head * Math.sin(angle + 0.5));
      ctx.stroke();
      if (look.ends === 'both') {
        const back = Math.atan2(ends.p1.y - (look.line === 'straight' ? (ends.p1.y + ends.p2.y) / 2 : arrowSketch(ends.p1, ends.p2, it.id).control.y), ends.p1.x - (look.line === 'straight' ? (ends.p1.x + ends.p2.x) / 2 : arrowSketch(ends.p1, ends.p2, it.id).control.x));
        ctx.beginPath();
        ctx.moveTo(ends.p1.x - head * Math.cos(back - 0.5), ends.p1.y - head * Math.sin(back - 0.5));
        ctx.lineTo(ends.p1.x, ends.p1.y);
        ctx.lineTo(ends.p1.x - head * Math.cos(back + 0.5), ends.p1.y - head * Math.sin(back + 0.5));
        ctx.stroke();
      }
    }
    if (look.dot) {
      ctx.beginPath();
      ctx.fillStyle = look.color;
      ctx.arc(look.dot.x, look.dot.y, look.dot.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// One picture of the board, as a data URL, for the Export button and for
// window.CraftBoard.run('export').
async function boardPng(ids = null, options = {}) {
  const b = board();
  const only = Array.isArray(ids) && ids.length ? new Set(ids) : null;
  const includeHidden = Boolean(options.includeHidden);
  const bounds = contentBounds(only, includeHidden);
  if (!bounds) throw new Error(only ? 'nothing selected to export' : 'nothing on this board to export yet');

  const pad = 70;
  const w = Math.max(320, Math.round(bounds.w + pad * 2));
  const h = Math.max(240, Math.round(bounds.h + pad * 2));
  // Exports are crisper than the old fixed 2×. Four times is the target, but
  // very large boards drop back so the canvas stays inside a safe pixel budget.
  const dpr = Math.max(1, Math.min(4, Math.sqrt(48e6 / Math.max(1, w * h))));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.translate(-bounds.x + pad, -bounds.y + pad);

  ctx.fillStyle = SURFACES[b.surface].bg;
  ctx.fillRect(bounds.x - pad, bounds.y - pad, w, h);
  drawDots(ctx, bounds, pad, b.surface);
  if (b.surface === 'cork') drawCork(ctx, bounds, pad, w, h);

  // A merged export keeps hidden sheets out, just as they are out of sight.
  // A complete export passes includeHidden so every layer is in the picture.
  const exportItems = b.items.filter((it) => (includeHidden || sheetShown(layerOf(it))) && (!only || only.has(it.id)));

  const imageSources = await loadItemImages(exportItems);
  paintItems(ctx, b, exportItems, imageSources);

  const suffix = only ? '-selection' : includeHidden ? '-complete' : '';
  return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h, name: `${slug(b.name)}${suffix}.png` };
}

// A transparent picture of just some items, with no board surface behind it.
// Flattening a sheet or a selection uses this: the old marks become one image
// object, so they can be moved, hidden or committed as a unit.
async function itemsPng(ids, options = {}) {
  const b = board();
  const only = new Set((ids || []).filter((id) => itemById(id)));
  if (!only.size) throw new Error('nothing selected to merge');
  const bounds = contentBounds(only, true);
  if (!bounds) throw new Error('nothing selected to merge');
  const pad = Math.max(0, Number(options.pad ?? 26));
  const w = Math.max(32, Math.round(bounds.w + pad * 2));
  const h = Math.max(32, Math.round(bounds.h + pad * 2));
  const dpr = Math.min(2, 1600 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.translate(-(bounds.x - pad), -(bounds.y - pad));
  const items = b.items.filter((it) => only.has(it.id));
  paintItems(ctx, b, items, await loadItemImages(items));
  let dataUrl = canvas.toDataURL('image/png');
  // Sync keeps image sources below 4 MB; a very detailed sheet can pass that
  // even at 1600 px, so shrink the pixels rather than truncate the PNG.
  if (dataUrl.length > 3500000) {
    const ratio = Math.sqrt(3500000 / dataUrl.length);
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(canvas.width * ratio));
    small.height = Math.max(1, Math.round(canvas.height * ratio));
    small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
    dataUrl = small.toDataURL('image/png');
  }
  return {
    dataUrl,
    width: w,
    height: h,
    x: Math.round(bounds.x - pad),
    y: Math.round(bounds.y - pad),
    count: items.length,
  };
}

function svgEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  }[ch]));
}

function svgLines(text, max) {
  const lines = [];
  for (const paragraph of String(text || '').split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      if (!line) line = word;
      else if (`${line} ${word}`.length <= max) line += ` ${word}`;
      else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
  }
  return lines;
}

// Paper lines, grids and punch holes for the material sheets, shared by the
// SVG export. The board draws these in CSS; this keeps the export in step.
function materialPaperSvg(it, holeColour) {
  const bits = [];
  const line = (x1, y1, x2, y2, stroke, width, opacity) => bits.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}"/>`);
  const hole = (cx, cy, r) => bits.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${holeColour}" stroke="rgba(40,34,22,0.3)" stroke-width="1.2"/>`);
  if (it.material === 'indexCard') {
    line(0, 28, it.w, 28, '#d9534f', 1.5, 0.65);
    for (let y = 52; y < it.h - 8; y += 24) line(0, y, it.w, y, '#6ea5e1', 1, 0.4);
  } else if (it.material === 'punched3') {
    line(62, 0, 62, it.h, '#d9534f', 1.4, 0.45);
    for (let y = 24; y < it.h; y += 25) line(0, y, it.w, y, '#6ea5e1', 1, 0.35);
    for (const p of [0.22, 0.5, 0.78]) hole(24, it.h * p, 6.5);
  } else if (it.material === 'punched2') {
    for (let y = 26; y < it.h; y += 25) line(0, y, it.w, y, '#6ea5e1', 1, 0.35);
    hole(it.w * 0.34, 20, 6.5);
    hole(it.w * 0.66, 20, 6.5);
  } else if (it.material === 'legalPad') {
    line(54, 0, 54, it.h, '#d9534f', 1.4, 0.5);
    for (let y = 26; y < it.h; y += 26) line(0, y, it.w, y, '#6ea5e1', 1, 0.4);
    bits.push(`<rect x="0" y="0" width="${it.w}" height="13" fill="#cbb27a"/>`);
  } else if (it.material === 'graph') {
    for (let x = 20; x < it.w; x += 20) line(x, 0, x, it.h, '#6ea5e1', x % 100 === 0 ? 1.2 : 0.7, x % 100 === 0 ? 0.5 : 0.3);
    for (let y = 20; y < it.h; y += 20) line(0, y, it.w, y, '#6ea5e1', y % 100 === 0 ? 1.2 : 0.7, y % 100 === 0 ? 0.5 : 0.3);
  } else if (it.material === 'binder') {
    // Dark spine, ruled page and the three rings that hold it.
    bits.push(`<rect x="0" y="0" width="30" height="${round1(it.h)}" fill="#1e2a42"/>`);
    for (let y = 24; y < it.h - 4; y += 24) line(36, y, it.w, y, '#6ea5e1', 1, 0.3);
    for (const p of [0.11, 0.5, 0.89]) {
      const cy = round1(it.h * p);
      bits.push(`<circle cx="25" cy="${cy}" r="8" fill="none" stroke="#cfd4dc" stroke-width="3.2"/>`);
      bits.push(`<circle cx="25" cy="${cy}" r="7.6" fill="none" stroke="#6f7686" stroke-width="0.8"/>`);
    }
  } else if (it.material === 'spiralNotebook') {
    bits.push(`<rect x="0" y="0" width="34" height="${round1(it.h)}" fill="rgba(120,126,138,0.16)"/>`);
    for (let y = 14; y < it.h - 6; y += 24) {
      bits.push(`<circle cx="17" cy="${y}" r="4.6" fill="none" stroke="#8b9099" stroke-width="1.8"/>`);
      line(9, y - 4, 27, y + 4, '#6d737e', 1.4, 0.75);
    }
    for (let y = 24; y < it.h - 4; y += 24) line(38, y, it.w, y, '#6ea5e1', 1, 0.3);
  } else if (it.material === 'tablet') {
    bits.push(`<rect x="0" y="0" width="${round1(it.w)}" height="${round1(it.h)}" rx="16" fill="#16181d"/>`);
    bits.push(`<rect x="9" y="11" width="${round1(it.w - 18)}" height="${round1(it.h - 22)}" rx="9" fill="#fbfbfd" stroke="rgba(0,0,0,0.16)" stroke-width="1"/>`);
    bits.push(`<circle cx="${round1(it.w / 2)}" cy="5" r="2.1" fill="#4d545f"/>`);
  } else if (it.material === 'paperStack') {
    // Sheet edges peeking out under the top page.
    for (const off of [3.5, 7]) {
      line(it.w - off, 0, it.w - off, it.h - off, '#d9d5ca', 1, 0.9);
      line(0, it.h - off, it.w - off, it.h - off, '#d9d5ca', 1, 0.9);
    }
  } else if (it.material === 'notepadStack') {
    bits.push(`<rect x="0" y="0" width="${round1(it.w)}" height="12" fill="#e7e3d9"/>`);
    line(0, 12, it.w, 12, 'rgba(60,56,48,0.24)', 1, 1);
    for (const off of [4]) {
      line(it.w - off, 12, it.w - off, it.h - off, '#e2ded4', 1, 0.9);
      line(0, it.h - off, it.w - off, it.h - off, '#e2ded4', 1, 0.9);
    }
  } else if (it.material === 'binderStack') {
    const bands = [['#2a3a58', '#1e2b44'], ['#39566f', '#2b4257'], ['#4a3b5e', '#352a45']];
    let i = 0;
    for (let y = 0; y < it.h; y += 34, i += 1) {
      const [top, body] = bands[i % bands.length];
      bits.push(`<rect x="0" y="${y}" width="${round1(it.w)}" height="${round1(Math.min(34, it.h - y))}" fill="${body}"/>`);
      line(0, y, it.w, y, top, 4, 1);
    }
  }
  return bits.join('');
}

// A vector version of the board, using the same flowPath geometry the board
// draws. It is deliberately simple: the point is a portable hand-off to
// Illustrator, Inkscape or a slide, not a full SVG SceneGraph.
function boardSvg(only = null, options = {}) {
  const b = board();
  const includeHidden = Boolean(options.includeHidden);
  const bounds = contentBounds(only, includeHidden);
  if (!bounds) return null;
  const pad = 48;
  const x = bounds.x - pad;
  const y = bounds.y - pad;
  const w = Math.max(240, bounds.w + pad * 2);
  const h = Math.max(180, bounds.h + pad * 2);
  const surface = SURFACES[b.surface] || SURFACES.white;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w)}" height="${Math.round(h)}" viewBox="${Math.round(x)} ${Math.round(y)} ${Math.round(w)} ${Math.round(h)}">`,
    `<rect x="${Math.round(x)}" y="${Math.round(y)}" width="${Math.round(w)}" height="${Math.round(h)}" fill="${surface.bg}"/>`,
  ];
  const items = b.items.filter((it) => (includeHidden || sheetShown(layerOf(it))) && (!only || only.has(it.id)));

  for (const it of items) {
    if (it.type === 'box') {
      const angle = Number(it.angle) || 0;
      const isTransparent = it.fill === 'transparent' || it.fill === 'none';
      const fill = it.material === 'tracing'
        ? 'rgba(255,252,238,0.78)'
        : it.material === 'film'
          ? 'rgba(215,238,255,0.26)'
          : it.material === 'indexCard'
            ? '#fffdf8'
            : it.material === 'legalPad'
              ? '#fffbe0'
              : it.material === 'graph'
                ? '#fffdf8'
                : it.material === 'punched2' || it.material === 'punched3'
                  ? '#fffdf8'
                  : it.material === 'binder' || it.material === 'spiralNotebook' || it.material === 'paperStack'
                    ? '#fffdf8'
                    : it.material === 'notepadStack'
                      ? '#ffffff'
                      : it.material === 'tablet'
                        ? '#16181d'
                        : it.material === 'binderStack'
                          ? '#22304c'
                          : (isTransparent ? 'none' : (it.fill || (it.color ? palette(it.color).bg : 'none')));
      const stroke = it.material === 'film'
        ? '#0078d4'
        : it.material === 'tracing'
          ? '#8a7648'
          : it.material === 'tablet'
            ? '#0a0b0e'
            : it.material === 'binderStack'
              ? '#141a24'
              : ['binder', 'spiralNotebook', 'paperStack', 'notepadStack'].includes(it.material)
                ? '#5c564a'
                : (it.stroke || boxStroke(b.surface));
      const width = Number(it.strokeWidth) || (it.material ? 1.5 : 2.4);
      const opacity = (!isTransparent && it.fillOpacity != null) ? ` fill-opacity="${it.fillOpacity}"` : '';
      const gOp = it.opacity != null && it.opacity < 1 ? ` opacity="${it.opacity}"` : '';
      const traceColor = b.surface === 'black' ? 'rgba(255,255,255,0.52)' : 'rgba(18,18,18,0.38)';
      const hasColor = Boolean(!it.material && ((!isTransparent && (it.fill || it.color)) || it.stroke));
      out.push(`<g transform="translate(${it.x} ${it.y})${angle ? ` rotate(${angle} ${it.w / 2} ${it.h / 2})` : ''}"${gOp}>`);
      if (it.shape && FLOW_SHAPES[it.shape]) {
        const d = flowPath(it.shape, it.w, it.h);
        if (hasColor) out.push(`<path d="${d}" fill="none" stroke="${traceColor}" stroke-width="${round1(width + 1.8)}" stroke-linejoin="round"${it.container ? ' stroke-dasharray="7 5"' : ''}/>`);
        out.push(shapeImageSvg(it, d));
        out.push(`<path d="${d}" fill="${it.img ? 'none' : fill}"${opacity} stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"${it.container ? ' stroke-dasharray="7 5"' : ''}/>`);
      } else {
        const dash = (it.container || (it.material === 'tracing' && !it.ripped)) ? ' stroke-dasharray="7 5"' : '';
        if (hasColor) out.push(`<rect x="0" y="0" width="${it.w}" height="${it.h}" rx="4" fill="none" stroke="${traceColor}" stroke-width="${round1(width + 1.8)}"${dash}/>`);
        out.push(shapeImageSvg(it, `M 0 0 H ${it.w} V ${it.h} H 0 Z`));
        out.push(`<rect x="0" y="0" width="${it.w}" height="${it.h}" rx="4" fill="${it.img ? 'none' : fill}"${opacity} stroke="${stroke}" stroke-width="${width}"${dash}/>`);
        if (it.material) out.push(materialPaperSvg(it, surface.bg));
      }
      if (it.label) {
        const pad = it.shape
          ? shapeLabelInsets(it.shape, it.w, it.h)
          : { top: 14, right: 16, bottom: 14, left: 16 };
        const innerW = Math.max(12, it.w - pad.left - pad.right);
        const innerH = Math.max(12, it.h - pad.top - pad.bottom);
        const rich = cleanRich(it.rich, it.label || '');
        const fixed = Number(it.fontSize) || 0;
        const cap = it.shape
          ? Math.min(56, Math.max(10, Math.min(it.w, it.h) * 0.28))
          : Math.min(44, Math.max(9, Math.min(it.w, it.h) * 0.24));
        let size = fixed ? Math.min(fixed, 72) : cap;
        const columns = () => Math.max(4, Math.floor(innerW / (size * 0.55)));
        const layout = () => (rich.length
          ? wrapRuns(displayRuns(it.label, rich, it.list), columns())
          : svgLines(boxLabelText(it), columns()).map((line) => [{ t: line }]));
        let lines = layout();
        while (size > 6 && lines.length * size * 1.25 > innerH) {
          size = Math.max(6, Math.round((size - 0.5) * 2) / 2);
          lines = layout();
        }
        const lh = size * 1.25;
        const startY = it.container ? 12 + size : pad.top + innerH / 2 - ((lines.length - 1) * lh) / 2;
        const align = it.align === 'left' ? 'start' : it.align === 'right' ? 'end' : 'middle';
        const tx = it.container ? 12 : it.align === 'left' ? pad.left : it.align === 'right' ? it.w - pad.right : pad.left + innerW / 2;
        const baseWeight = it.fontWeight || 400;
        const baseFill = it.ink || '#3a2c05';
        lines.forEach((line, i) => {
          const y = startY + i * lh;
          const spans = line.map((run) => {
            const weight = run.b === 1 ? 700 : run.b === 0 ? 400 : baseWeight;
            const slant = run.i === 1 ? 'italic' : run.i === 0 ? 'normal' : (it.fontStyle || 'normal');
            const deco = run.u === 1 ? 'underline' : run.u === 0 ? 'none' : (it.underline ? 'underline' : 'none');
            return `<tspan font-weight="${weight}" font-style="${slant}" text-decoration="${deco}" fill="${run.c || baseFill}">${svgEscape(run.t)}</tspan>`;
          }).join('');
          out.push(`<text x="${tx}" y="${y}" text-anchor="${align}" dominant-baseline="middle" font-family="Segoe Print, Bradley Hand, Comic Sans MS, cursive" font-size="${size}">${spans}</text>`);
        });
      }
      out.push('</g>');
      continue;
    }
    if (it.type === 'note' || it.type === 'trace') {
      const pal = palette(it.color);
      const rot = tiltOf(it);
      const gOp = it.opacity != null && it.opacity < 1 ? ` opacity="${it.opacity}"` : '';
      out.push(`<g transform="translate(${it.x} ${it.y}) rotate(${rot} ${it.w / 2} ${it.h / 2})"${gOp}>`);
      out.push(`<rect width="${it.w}" height="${it.h}" fill="${it.customBg || pal.bg}" rx="2"/>`);
      const size = Number(it.fontSize) || 17;
      const lines = svgLines(it.text || '', Math.max(5, Math.floor(it.w / (size * 0.52))));
      const textAnchor = it.align === 'left' ? 'start' : it.align === 'right' ? 'end' : 'middle';
      const tx = it.align === 'left' ? 14 : it.align === 'right' ? it.w - 14 : it.w / 2;
      const top = it.h / 2 - ((lines.length - 1) * size * 1.3) / 2;
      out.push(`<text x="${tx}" y="${top}" text-anchor="${textAnchor}" dominant-baseline="middle" font-family="Segoe Print, Bradley Hand, Comic Sans MS, cursive" font-size="${size}" font-weight="${it.fontWeight || 400}" font-style="${it.fontStyle || 'normal'}"${it.underline ? ' text-decoration="underline"' : ''} fill="${it.ink || pal.ink}">`);
      lines.forEach((line, i) => out.push(`<tspan x="${tx}" y="${top + i * size * 1.3}">${svgEscape(line)}</tspan>`));
      out.push('</text></g>');
      continue;
    }
    if (it.type === 'text') {
      const lines = String(it.text || '').split('\n');
      const size = Number(it.size) || 19;
      const textAnchor = it.align === 'center' ? 'middle' : it.align === 'right' ? 'end' : 'start';
      const tx = it.align === 'center' ? it.x + (it.w || 0) / 2 : it.align === 'right' ? it.x + (it.w || 0) : it.x;
      out.push(`<text x="${tx}" y="${it.y + size}" text-anchor="${textAnchor}" font-family="Segoe Print, Bradley Hand, Comic Sans MS, cursive" font-size="${size}" font-weight="${it.fontWeight || 400}" font-style="${it.fontStyle || 'normal'}"${it.underline ? ' text-decoration="underline"' : ''} fill="${it.ink || it.color || '#23262d'}">`);
      lines.forEach((line, i) => out.push(`<tspan x="${tx}" y="${it.y + size + i * size * 1.3}">${svgEscape(line)}</tspan>`));
      out.push('</text>');
      continue;
    }
    if (it.type === 'stroke' && Array.isArray(it.points) && it.points.length > 1) {
      const route = it.kind === 'line' ? lineRoute(it.line, it.points, it.id) : it.points;
      const d = strokePath(route);
      out.push(`<path d="${d}" fill="none" stroke="${it.color}" stroke-width="${it.width || 3}" stroke-linecap="round" stroke-linejoin="round" opacity="${it.opacity ?? 1}"/>`);
      continue;
    }
    if (it.type === 'arrow') {
      const ends = arrowEnds(it);
      if (!ends) continue;
      const look = arrowShape(it, ends);
      if (!look.hidden) {
        out.push(`<path d="${look.curve}" fill="none" stroke="${look.color}" stroke-width="${look.width}" stroke-linecap="round" stroke-linejoin="round"${look.dashArray ? ` stroke-dasharray="${look.dashArray}"` : ''}/>`);
        if (look.heads) out.push(`<path d="${look.heads}" fill="none" stroke="${look.color}" stroke-width="${look.width}" stroke-linecap="round" stroke-linejoin="round"/>`);
        if (look.dot) out.push(`<circle cx="${look.dot.x}" cy="${look.dot.y}" r="${look.dot.r}" fill="${look.color}"/>`);
      }
      if (it.label && look.mid) {
        const size = Math.max(6, Math.min(72, Number(it.labelSize) || 11));
        const lw = Math.max(size * 1.6, it.label.length * size * 0.62 + size * 0.9);
        const lh = Math.max(20, size + 9);
        const lr = round1(Math.min(9, lh / 2));
        const border = look.hidden ? '' : ` stroke="${look.color}" stroke-width="1.2"`;
        out.push(`<g transform="translate(${round1(look.mid.x)} ${round1(look.mid.y)})"><rect x="${round1(-lw / 2)}" y="${round1(-lh / 2)}" width="${round1(lw)}" height="${round1(lh)}" rx="${lr}" fill="#ffffff"${border}/><text text-anchor="middle" dominant-baseline="central" font-family="Segoe UI, system-ui, sans-serif" font-size="${size}" font-weight="600" fill="#201f1e">${svgEscape(it.label)}</text></g>`);
      }
    }
  }
  out.push('</svg>');
  return { svg: out.join('\n'), width: Math.round(w), height: Math.round(h), name: `${slug(b.name)}.svg` };
}

function exportSvg() {
  const drawing = boardSvg();
  if (!drawing) return setStatus('Nothing on this board to export yet.');
  const blob = new Blob([drawing.svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `wbcraft-${drawing.name}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  setStatus(`Exported ${drawing.width}×${drawing.height} SVG.`);
}

async function exportPng() {
  let png;
  try {
    png = await boardPng();
  } catch {
    return setStatus('Nothing on this board to export yet.');
  }
  const a = document.createElement('a');
  a.href = png.dataUrl;
  a.download = `wbcraft-${png.name}`;
  a.click();
  setStatus(`Exported ${png.width}×${png.height} PNG.`);
}

async function exportSelection() {
  let png;
  try {
    png = await boardPng([...selection]);
  } catch {
    return setStatus('Select something first — a selection export is just those items.');
  }
  const a = document.createElement('a');
  a.href = png.dataUrl;
  a.download = `wbcraft-${png.name}`;
  a.click();
  setStatus(`Exported ${png.width}×${png.height} PNG of the selection.`);
}

// Complete leaves nothing out, including sheets that are switched off. Merged
// is the normal picture of what is visible; section export is above.
async function exportComplete() {
  let png;
  try {
    png = await boardPng(null, { includeHidden: true });
  } catch {
    return setStatus('Nothing on this board to export yet.');
  }
  const a = document.createElement('a');
  a.href = png.dataUrl;
  a.download = `wbcraft-${png.name}`;
  a.click();
  setStatus(`Exported the complete board — all layers, ${png.width}×${png.height} PNG.`);
}

async function exportSheetPng(layer = activeLayer()) {
  const b = board();
  if (!layer || layer === 'base') {
    return setStatus('Pick the Tracing paper or Clear film tab first — that sheet is what gets exported.');
  }
  const items = b.items.filter((it) => layerOf(it) === layer);
  if (!items.length) return setStatus(`Nothing on ${sheetName(layer)} to export yet.`);
  let png;
  try {
    png = await itemsPng(items.map((it) => it.id), { pad: 26 });
  } catch {
    return setStatus(`Could not export ${sheetName(layer)}.`);
  }
  const a = document.createElement('a');
  a.href = png.dataUrl;
  a.download = `wbcraft-${slug(b.name)}-${slug(sheetName(layer))}.png`;
  a.click();
  setStatus(`Exported ${sheetName(layer)} alone — transparent, ${png.width}×${png.height} PNG.`);
}

// The sheets are transparent, so a snapshot is a picture of what lies under
// the active one. It lands as an image on that sheet: two layers only, and the
// picture travels wherever the sheet goes.
const SNAPSHOT_BELOW = { tracing: ['base'], film: ['base', 'tracing'] };

async function snapshotUnderlay() {
  const b = board();
  const layer = activeLayer();
  if (layer === 'base') {
    return setStatus('Pick the Tracing or Film tab first — the snapshot is what shows through it.');
  }
  const under = b.items.filter((it) => SNAPSHOT_BELOW[layer].includes(layerOf(it)) && sheetShown(layerOf(it)));
  if (!under.length) return setStatus('There is nothing under this sheet to catch yet.');
  // Frame the picture on what is underneath, so the sheet can be empty when it
  // catches the board — that is what makes it useful for tracing.
  const bounds = contentBounds(new Set(under.map((it) => it.id)), true) || layerBounds(layer);
  if (!bounds) return setStatus('There is nothing under this sheet to catch yet.');

  const pad = 26;
  const w = Math.max(80, Math.round(bounds.w + pad * 2));
  const h = Math.max(60, Math.round(bounds.h + pad * 2));
  const dpr = Math.min(2, 1600 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.translate(-(bounds.x - pad), -(bounds.y - pad));
  paintItems(ctx, b, under, await loadItemImages(under));
  let src = canvas.toDataURL('image/png');
  if (src.length > 3000000) {
    const flat = document.createElement('canvas');
    flat.width = canvas.width;
    flat.height = canvas.height;
    const fctx = flat.getContext('2d');
    fctx.fillStyle = '#ffffff';
    fctx.fillRect(0, 0, flat.width, flat.height);
    fctx.drawImage(canvas, 0, 0);
    src = flat.toDataURL('image/jpeg', 0.86);
  }

  pushUndo();
  const item = {
    id: uid(), type: 'image', src,
    x: Math.round(bounds.x - pad), y: Math.round(bounds.y - pad), w, h,
  };
  addItem(item);
  selection = new Set([item.id]);
  save();
  render();
  setStatus(`Caught what is under the ${sheetName(layer)} as one picture on the sheet — make the sheet permanent when you are done.`);
}

// ------------------------------------------------------------------ boards

async function newBoard(presetName) {
  const name = typeof presetName === 'string'
    ? presetName
    : await askText('Name this board', `Board ${state.boards.length + 1}`, { hint: 'It shows on the board tab.' });
  if (name === null) return null;
  const b = normaliseBoard({
    name: name.trim() || 'Untitled board',
    surface: board()?.surface || 'white',
    view: { x: 90, y: 120, scale: 1 },
  });
  state.boards.push(b);
  state.active = state.boards.length - 1;
  boardIndex.invalidate();
  selection.clear();
  save();
  render();
  fitView();
  setStatus('New board ready. Press N and click to write.');
  return b;
}

async function renameBoard() {
  const b = board();
  const name = await askText('Rename this board', b.name);
  if (name === null) return;
  b.name = name.trim() || b.name;
  save();
  render();
}

// A dialog of our own, not window.confirm: browsers ignore confirm() inside a
// sandboxed frame (and after "prevent additional dialogs"), which made Close
// board look like it hung.
function askConfirm(message, okLabel = 'Delete') {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'confirm';
    const text = document.createElement('p');
    text.textContent = message;
    const row = document.createElement('menu');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn ghost';
    cancel.textContent = 'Cancel';
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'btn';
    ok.textContent = okLabel;
    row.append(cancel, ok);
    dlg.append(text, row);
    document.body.append(dlg);
    const finish = (value) => {
      dlg.close();
      dlg.remove();
      resolve(value);
    };
    cancel.addEventListener('click', () => finish(false));
    ok.addEventListener('click', () => finish(true));
    dlg.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(false);
    });
    dlg.showModal();
    ok.focus();
  });
}

// A small dialog of our own for a name or a line of text. Browsers draw
// window.prompt in their own style, and a sandboxed frame can block it.
function askText(title, value = '', opts = {}) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'ask';
    const head = document.createElement('h2');
    head.textContent = title;
    dlg.append(head);
    if (opts.hint) {
      const hint = document.createElement('p');
      hint.className = 'muted';
      hint.textContent = opts.hint;
      dlg.append(hint);
    }
    const field = document.createElement(opts.multiline ? 'textarea' : 'input');
    if (opts.multiline) field.rows = 3;
    else { field.type = 'text'; field.autocomplete = 'off'; }
    field.className = 'ask-field';
    field.value = value || '';
    field.setAttribute('aria-label', title);
    if (opts.placeholder) field.placeholder = opts.placeholder;
    dlg.append(field);
    // A tick beside the name. With a tick the answer is { text, tick }.
    let tickBox = null;
    if (opts.tick) {
      const wrap = document.createElement('label');
      wrap.className = 'ask-tick';
      tickBox = document.createElement('input');
      tickBox.type = 'checkbox';
      tickBox.checked = Boolean(opts.tick.checked);
      wrap.append(tickBox, document.createTextNode(opts.tick.label));
      dlg.append(wrap);
    }
    const answer = () => (opts.tick ? { text: field.value, tick: Boolean(tickBox.checked) } : field.value);
    const row = document.createElement('menu');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn ghost';
    cancel.textContent = 'Cancel';
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'btn';
    ok.textContent = opts.okLabel || 'Save';
    row.append(cancel, ok);
    dlg.append(row);
    document.body.append(dlg);
    const finish = (result) => {
      dlg.close();
      dlg.remove();
      resolve(result);
    };
    cancel.addEventListener('click', () => finish(null));
    ok.addEventListener('click', () => finish(answer()));
    dlg.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(null);
    });
    field.addEventListener('keydown', (event) => {
      const enter = event.key === 'Enter';
      if (!enter) return;
      if (!opts.multiline || event.ctrlKey || event.metaKey) {
        event.preventDefault();
        finish(answer());
      }
    });
    dlg.showModal();
    field.focus();
    field.select();
  });
}
window.askText = askText;

async function deleteBoard() {
  if (state.boards.length === 1) {
    if (!(await askConfirm('This is the only board. Clear everything on it?', 'Clear it'))) return;
    pushUndo();
    board().items = [];
    selection.clear();
    save();
    render();
    setStatus('Board cleared.');
    return;
  }
  if (!(await askConfirm(`Delete “${board().name}”? Other boards stay.`))) return;
  state.boards.splice(state.active, 1);
  state.active = clamp(state.active, 0, state.boards.length - 1);
  selection.clear();
  save();
  render();
}

function setSurface(next) {
  const b = board();
  b.surface = next;
  save();
  render();
}

// -------------------------------------------------------------- brain dump

function makeDumpNotes(lines) {
  pushUndo();
  const b = board();
  const r = stage.getBoundingClientRect();
  const v = b.view;
  const cx = (r.width / 2 - v.x) / v.scale;
  const cy = (r.height / 2 - v.y) / v.scale;
  const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(lines.length))));
  const startX = Math.round(cx - (cols * (NOTE_W + 16)) / 2);
  const startY = Math.round(cy - 100);
  const made = [];
  lines.forEach((line, i) => {
    const note = makeNote(
      startX + (i % cols) * (NOTE_W + 16),
      startY + Math.floor(i / cols) * (NOTE_H + 16),
      line,
      noteColor,
    );
    addItem(note);
    made.push(note.id);
  });
  selection = new Set(made);
  save();
  render();
  setStatus(`${made.length} notes dropped on the board.`);
}

// ------------------------------------------------------------------ wiring

for (const p of PALETTE) {
  const swatch = document.createElement('button');
  swatch.type = 'button';
  swatch.className = 'swatch';
  swatch.dataset.color = p.id;
  swatch.title = p.name;
  swatch.style.background = p.bg;
  swatch.setAttribute('aria-pressed', String(p.id === noteColor));
  swatch.addEventListener('click', () => applyColor(p.id));
  swatch.addEventListener('mouseenter', () => { if (colorName) colorName.textContent = p.name; });
  swatch.addEventListener('focus', () => { if (colorName) colorName.textContent = p.name; });
  colorsEl.appendChild(swatch);
}
colorsEl.addEventListener('mouseleave', () => {
  if (!colorName) return;
  const on = document.querySelector('.swatch[aria-pressed="true"]');
  colorName.textContent = palette(on?.dataset.color || noteColor).name;
});

for (const btn of document.querySelectorAll('.tool[data-tool]')) {
  btn.addEventListener('click', () => setTool(btn.dataset.tool));
}

$('#combine').addEventListener('click', combine);
$('#uncombine').addEventListener('click', uncombine);
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
$('#tidy').addEventListener('click', tidy);
$('#duplicate').addEventListener('click', duplicate);
$('#trace').addEventListener('click', traceSelection);
$('#remove').addEventListener('click', deleteSelection);
$('#zoom-in').addEventListener('click', () => {
  const r = stage.getBoundingClientRect();
  zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.2);
});
$('#zoom-out').addEventListener('click', () => {
  const r = stage.getBoundingClientRect();
  zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1 / 1.2);
});
$('#fit').addEventListener('click', fitView);
$('#export-png').addEventListener('click', exportPng);

function styleLinks(patch) {
  const arrows = [...selection].map(itemById).filter((i) => i && i.type === 'arrow');
  if (!arrows.length) return setStatus('Select a link first.');
  pushUndo();
  arrows.forEach((a) => Object.assign(a, patch));
  save();
  render();
  setStatus(`Styled ${arrows.length} link${arrows.length === 1 ? '' : 's'}.`);
}

// Where a shape lands when it is added without a drop point. A new shape sits
// beside the current selection (so flowcharts and mind maps grow outward),
// and otherwise cascades from the middle instead of covering whatever is
// already there.
function shapeDropSpot(w, h) {
  const rect = stage.getBoundingClientRect();
  const centre = toWorld({ clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 });
  const anchor = [...selection]
    .map(itemById)
    .find((it) => it && (it.type === 'box' || it.type === 'note') && it.w != null && layerOf(it) === activeLayer());
  let x = centre.x - w / 2;
  let y = centre.y - h / 2;
  if (anchor) {
    x = anchor.x + anchor.w + 32;
    y = anchor.y + (anchor.h - h) / 2;
    const viewRight = toWorld({ clientX: rect.right - 12, clientY: rect.top + 12 }).x;
    if (x + w > viewRight) {
      // No room on the right: continue below the anchor instead.
      x = anchor.x + (anchor.w - w) / 2;
      y = anchor.y + anchor.h + 40;
    }
  }
  const others = board().items.filter((it) => it && it !== anchor && it.w != null && it.h != null
    && (it.type === 'box' || it.type === 'note' || it.type === 'image') && layerOf(it) === activeLayer());
  for (let guard = 0; guard < 30; guard += 1) {
    const clash = others.some((it) => x < it.x + it.w + 8 && x + w + 8 > it.x && y < it.y + it.h + 8 && y + h + 8 > it.y);
    if (!clash) break;
    x += 28;
    y += 28;
  }
  return { x, y };
}

function addFlow(shape, at = null) {
  if (!FLOW_SHAPES[shape]) throw new Error('no such shape');
  // A thought bubble needs room for its cloud and the bubbles below it.
  const roomy = shape === 'thoughtBubble' || shape === 'thoughtBubbleRight';
  const w = roomy ? 230 : 180;
  const h = roomy ? 160 : 90;
  const spot = at ? { x: at.x - w / 2, y: at.y - h / 2 } : shapeDropSpot(w, h);
  pushUndo();
  const item = {
    id: uid(),
    type: 'box',
    shape,
    label: FLOW_SHAPES[shape],
    color: noteColor,
    x: Math.round(spot.x),
    y: Math.round(spot.y),
    w,
    h,
  };
  addItem(item);
  selection = new Set([item.id]);
  save();
  render();
  setStatus(`${FLOW_SHAPES[shape]} added — double-click it to write inside.`);
  return item;
}

// -------------------------------------------------------------- drawn lines

const RULE_STYLES = { straight: 'Straight', squiggle: 'Squiggle', round: 'Flowing', elbow: 'Elbow' };

function rulePreviewEl() {
  let el = document.getElementById('rule-preview');
  if (!el) {
    el = document.createElementNS(SVG_NS, 'path');
    el.id = 'rule-preview';
    el.setAttribute('class', 'rule-preview');
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke-linecap', 'round');
    el.setAttribute('stroke-linejoin', 'round');
    inkSvg.appendChild(el);
  }
  return el;
}

function drawRulePreview(pointer) {
  if (!ruleDraft) return;
  const points = pointer ? [...ruleDraft.points, [round1(pointer.x), round1(pointer.y)]] : ruleDraft.points;
  const el = rulePreviewEl();
  el.setAttribute('d', strokePath(lineRoute(ruleStyle, points, 'preview')));
  el.setAttribute('stroke', ruleInk);
  el.setAttribute('stroke-width', String(ruleWidth));
  el.setAttribute('stroke-dasharray', pointer ? '7 5' : '');
  el.setAttribute('opacity', pointer ? '0.75' : '1');
}

function clearRulePreview() {
  document.getElementById('rule-preview')?.remove();
}

function startRulePoint(e) {
  const p = toWorld(e);
  if (!ruleDraft) {
    ruleDraft = { points: [[round1(p.x), round1(p.y)]] };
    drag = { mode: 'rule', start: p, dragged: false };
  } else {
    const [lx, ly] = ruleDraft.points[ruleDraft.points.length - 1];
    if (Math.hypot(p.x - lx, p.y - ly) > 2.5) ruleDraft.points.push([round1(p.x), round1(p.y)]);
  }
  drawRulePreview(p);
  setStatus(`Line: ${ruleDraft.points.length} point${ruleDraft.points.length === 1 ? '' : 's'} · drag to finish or click more points (double-click/Enter to finish, Esc cancels).`);
}

function finishRule() {
  if (!ruleDraft) return;
  const points = ruleDraft.points;
  ruleDraft = null;
  clearRulePreview();
  if (points.length < 2) {
    setStatus('A line needs at least two points.');
    return;
  }
  pushUndo();
  const item = {
    id: uid(), type: 'stroke', kind: 'line', line: ruleStyle,
    points, color: ruleInk, width: ruleWidth, opacity: 1,
  };
  if (activeLayer() !== 'base') item.layer = activeLayer();
  addItem(item);
  save();
  render();
  setStatus(`${RULE_STYLES[ruleStyle] || 'Straight'} line added — pick another style with the ▾ beside the tool.`);
}

function cancelRule() {
  if (!ruleDraft) return;
  ruleDraft = null;
  clearRulePreview();
  setStatus('Line cancelled.');
}

function selectedLineItems() {
  return [...selection].map(itemById).filter((it) => it && it.kind === 'line');
}

// Picking a style, ink or width while lines are selected restyles them in
// place; with nothing selected the choice applies to the next line instead.
function restyleSelectedLines(patch) {
  const lines = selectedLineItems();
  if (!lines.length) return 0;
  pushUndo();
  for (const it of lines) {
    if ('line' in patch) setItemField(it, 'line', patch.line === 'straight' ? null : patch.line);
    if ('color' in patch) it.color = patch.color;
    if ('width' in patch) it.width = patch.width;
  }
  save();
  render();
  return lines.length;
}

function syncRuleMenu() {
  for (const btn of document.querySelectorAll('.rule-style')) btn.setAttribute('aria-pressed', String(btn.dataset.style === ruleStyle));
  for (const btn of document.querySelectorAll('[data-rule-width]')) btn.setAttribute('aria-pressed', String(Number(btn.dataset.ruleWidth) === ruleWidth));
  for (const btn of document.querySelectorAll('.rule-ink')) btn.setAttribute('aria-pressed', String(btn.dataset.ink === ruleInk));
}

function openRulePop(at) {
  if (!rulePop) return;
  const lines = selectedLineItems();
  if (lines.length && !ruleDraft) {
    const first = lines[0];
    ruleStyle = first.line || 'straight';
    if (first.color) ruleInk = first.color;
    if (Number(first.width)) ruleWidth = Number(first.width);
  }
  const r = at ? { left: at.x, bottom: at.y } : $('#rule-caret').getBoundingClientRect();
  rulePop.hidden = false;
  rulePop.style.left = `${Math.max(8, Math.min(r.left - 40, window.innerWidth - rulePop.offsetWidth - 8))}px`;
  rulePop.style.top = `${Math.max(8, Math.min(r.bottom + 6, window.innerHeight - rulePop.offsetHeight - 8))}px`;
  $('#rule-caret').setAttribute('aria-expanded', 'true');
  syncRuleMenu();
}

function closeRulePop() {
  if (!rulePop || rulePop.hidden) return;
  rulePop.hidden = true;
  $('#rule-caret').setAttribute('aria-expanded', 'false');
}

// ------------------------------------------------------------------ stencil

const STENCIL_KEY = 'wbcraft.stencil.favourites';
const stencilPop = $('#stencil-pop');
const stencilGrid = $('#stencil-grid');
const stencilSearch = $('#stencil-search');
let stencilGhost = null;

function stencilFavourites() {
  try {
    const raw = JSON.parse(localStorage.getItem(STENCIL_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter((key) => FLOW_SHAPES[key]) : []);
  } catch {
    return new Set();
  }
}

function saveStencilFavourites(set) {
  try {
    localStorage.setItem(STENCIL_KEY, JSON.stringify([...set]));
  } catch { /* private mode is fine: favourites are a convenience */ }
}

function stencilPreview(shape, width = 54, height = 32) {
  return `<svg viewBox="0 0 60 40" aria-hidden="true" focusable="false"><path d="${flowPath(shape, width, height)}" transform="translate(${(60 - width) / 2} ${(40 - height) / 2})"/></svg>`;
}

function closeStencil() {
  if (!stencilPop || stencilPop.hidden) return;
  stencilPop.hidden = true;
  const button = $('#flow-btn');
  if (button) button.setAttribute('aria-expanded', 'false');
  if (stencilGhost) { stencilGhost.remove(); stencilGhost = null; }
}

function renderStencil(filter = '') {
  if (!stencilGrid) return;
  const favourites = stencilFavourites();
  const needle = filter.trim().toLowerCase();
  const entries = Object.entries(FLOW_SHAPES)
    .filter(([, label]) => !needle || label.toLowerCase().includes(needle) || label.toLowerCase().replace(/[^a-z]/g, '').includes(needle.replace(/[^a-z]/g, '')))
    .sort(([a], [b]) => Number(favourites.has(b)) - Number(favourites.has(a)));
  stencilGrid.textContent = '';
  if (!entries.length) {
    const empty = document.createElement('p');
    empty.className = 'stencil-empty';
    empty.textContent = 'No shape matches that search.';
    stencilGrid.append(empty);
    return;
  }
  for (const [shape, label] of entries) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'stencil-tile';
    tile.dataset.shape = shape;
    tile.setAttribute('aria-label', `${label}: place on the board`);
    tile.innerHTML = `${stencilPreview(shape)}<span>${label}</span><span class="star${favourites.has(shape) ? ' on' : ''}" role="button" tabindex="0" aria-label="${favourites.has(shape) ? 'Remove favourite' : 'Favourite'} ${label}" title="Favourite">${favourites.has(shape) ? '★' : '☆'}</span>`;
    const star = tile.querySelector('.star');
    const toggle = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const next = stencilFavourites();
      if (next.has(shape)) next.delete(shape);
      else next.add(shape);
      saveStencilFavourites(next);
      renderStencil(stencilSearch?.value || '');
    };
    star.addEventListener('pointerdown', (event) => event.stopPropagation());
    star.addEventListener('click', toggle);
    star.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') toggle(event);
    });
    tile.addEventListener('pointerdown', (event) => beginStencilDrag(event, shape));
    tile.addEventListener('click', (event) => {
      // Keyboard activation only: pointer placement is handled on pointerup.
      if (event.detail === 0) {
        addFlow(shape);
        closeStencil();
      }
    });
    stencilGrid.append(tile);
  }
}

function beginStencilDrag(event, shape) {
  if (event.button !== 0) return;
  event.preventDefault();
  if (stencilGhost) stencilGhost.remove();
  const startX = event.clientX;
  const startY = event.clientY;
  let moved = false;
  let ghost = null;

  const move = (ev) => {
    if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 8) return;
    moved = true;
    if (!ghost) {
      ghost = document.createElement('div');
      ghost.className = 'stencil-ghost';
      ghost.innerHTML = stencilPreview(shape, 88, 54);
      document.body.append(ghost);
      stencilGhost = ghost;
    }
    ghost.style.left = `${ev.clientX}px`;
    ghost.style.top = `${ev.clientY}px`;
  };
  const cleanup = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    if (ghost) ghost.remove();
    ghost = null;
    stencilGhost = null;
  };
  const cancel = () => cleanup();
  const up = (ev) => {
    const stageRect = stage.getBoundingClientRect();
    const overBoard = ev.clientX >= stageRect.left && ev.clientX <= stageRect.right
      && ev.clientY >= stageRect.top && ev.clientY <= stageRect.bottom;
    cleanup();
    if (moved) {
      if (overBoard) {
        addFlow(shape, toWorld(ev));
        closeStencil();
      }
      return;
    }
    addFlow(shape);
    closeStencil();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
}

function openStencilPalette(button) {
  if (!stencilPop) return;
  if (!stencilPop.hidden) { closeStencil(); return; }
  stencilPop.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  if (stencilSearch) stencilSearch.value = '';
  renderStencil('');
  if (window.innerWidth > 820) {
    const rect = button.getBoundingClientRect();
    const height = stencilPop.offsetHeight;
    const left = clamp(rect.left, 8, Math.max(8, window.innerWidth - stencilPop.offsetWidth - 8));
    const top = clamp(rect.bottom + 6, 8, Math.max(8, window.innerHeight - height - 8));
    stencilPop.style.left = `${left}px`;
    stencilPop.style.top = `${top}px`;
  } else {
    stencilPop.style.left = '';
    stencilPop.style.top = '';
  }
  if (matchMedia('(pointer: fine)').matches) stencilSearch?.focus();
}

if (stencilSearch) {
  stencilSearch.addEventListener('input', () => renderStencil(stencilSearch.value));
  stencilSearch.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); closeStencil(); $('#flow-btn')?.focus(); }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      stencilGrid?.querySelector('.stencil-tile')?.focus();
    }
  });
}
$('#stencil-close')?.addEventListener('click', closeStencil);
document.addEventListener('pointerdown', (event) => {
  if (stencilPop && !stencilPop.hidden && !stencilPop.contains(event.target) && !event.target.closest('#flow-btn')) closeStencil();
}, true);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && stencilPop && !stencilPop.hidden) {
    closeStencil();
    $('#flow-btn')?.focus();
  }
});

// Symbols people actually put on a connector. They are ordinary labels, so
// they sit at the middle point and survive export like any other text.
const LINK_SYMBOLS = ['✓', '✗', '?', '!', '⚡', '★', '⚙', '🔒', '✉', '☎', '⏱', '⇄', '∞', '→'];

$('#line-btn').addEventListener('click', (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  const first = selectedLinks()[0];
  openMenu(r.left, r.bottom + 6, [
    ['Arrow end', 'Both ends', 'No ends', 'Dot'].map((label) => ({
      label,
      action: () => styleLinks({ ends: { 'Arrow end': 'one', 'Both ends': 'both', 'No ends': 'none', Dot: 'dot' }[label] }),
    })),
    [['Curved', 'curve'], ['Straight', 'straight']].map(([label, line]) => ({
      label, action: () => styleLinks({ line }),
    })),
    [['Solid', 'solid'], ['Dashed', 'dashed'], ['Dotted', 'dotted'], ['No line — symbol only', 'none']].map(([label, dash]) => ({
      label, action: () => styleLinks({ dash }),
    })),
    [['Thin', 1.4], ['Regular', 2.4], ['Bold', 4.5]].map(([label, width]) => ({
      label, action: () => styleLinks({ width }),
    })),
    {
      kind: 'quick',
      items: [
        { ico: '🏷', short: 'Label', label: 'Add or edit this link’s label', action: () => (first ? editLinkLabel(first.id) : setStatus('Select a link first.')) },
        { ico: '⌫', short: 'Clear', label: 'Clear the label', action: () => setLinkLabel('') },
      ],
    },
    {
      kind: 'quick',
      items: [['S', 11], ['M', 16], ['L', 24], ['XL', 36]].map(([short, labelSize]) => ({
        short, label: `Label size ${labelSize}px`, action: () => styleLinks({ labelSize }),
      })),
    },
    {
      kind: 'quick',
      items: LINK_SYMBOLS.map((sym) => ({
        short: sym, label: `Label the link ${sym}`, action: () => setLinkLabel(sym),
      })),
    },
  ], 'Links');
});

$('#flow-btn').addEventListener('click', (e) => {
  openStencilPalette(e.currentTarget);
});

$('#new-board').addEventListener('click', newBoard);
surfaceSelect.addEventListener('change', () => setSurface(surfaceSelect.value));

renderInks();
for (const btn of document.querySelectorAll('.pen-type')) {
  btn.addEventListener('click', () => setPenType(btn.dataset.pen));
}
$('#pen-caret').addEventListener('click', (e) => {
  e.stopPropagation();
  if (penPop.hidden) openPenPop();
  else closePenPop();
});

$('#rule-caret').addEventListener('click', (e) => {
  e.stopPropagation();
  if (rulePop.hidden) openRulePop();
  else closeRulePop();
});
for (const btn of document.querySelectorAll('.rule-style')) {
  btn.addEventListener('click', () => {
    ruleStyle = btn.dataset.style;
    const n = restyleSelectedLines({ line: ruleStyle });
    syncRuleMenu();
    drawRulePreview();
    if (n) setStatus(`${RULE_STYLES[ruleStyle] || 'Straight'} line${n > 1 ? 's' : ''} restyled.`);
  });
}
for (const btn of document.querySelectorAll('[data-rule-width]')) {
  btn.addEventListener('click', () => {
    ruleWidth = Number(btn.dataset.ruleWidth) || 2.6;
    const n = restyleSelectedLines({ width: ruleWidth });
    syncRuleMenu();
    drawRulePreview();
    if (n) setStatus(`Line width set on ${n} line${n > 1 ? 's' : ''}.`);
  });
}
for (const ink of INKS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'rule-ink';
  btn.dataset.ink = ink.color;
  btn.title = ink.name;
  btn.style.background = ink.color;
  btn.addEventListener('click', () => {
    ruleInk = ink.color;
    const n = restyleSelectedLines({ color: ink.color });
    syncRuleMenu();
    drawRulePreview();
    if (n) setStatus(`Line ink updated on ${n} line${n > 1 ? 's' : ''}.`);
  });
  ruleInksEl?.appendChild(btn);
}
syncRuleMenu();

// The inline bar sits above text while it is being edited. Its buttons must
// not take focus, or the editor would blur and close on the first click.
if (inlineRte) {
  // Delegated so the ink swatches built below keep the editor's focus too.
  inlineRte.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) e.preventDefault();
  });
  for (const btn of inlineRte.querySelectorAll('[data-inline]')) {
    btn.addEventListener('click', () => applyInlineFormat(btn.dataset.inline));
  }
  for (const btn of inlineRte.querySelectorAll('[data-inline-align]')) {
    btn.addEventListener('click', () => applyInlineFormat('align', btn.dataset.inlineAlign));
  }
  if (inlineInks) {
    const auto = document.createElement('button');
    auto.type = 'button';
    auto.className = 'rte-ink auto';
    auto.dataset.ink = '';
    auto.textContent = 'Auto';
    auto.title = 'Use the paper\u2019s own ink';
    auto.addEventListener('click', () => applyInlineFormat('ink', ''));
    inlineInks.appendChild(auto);
    for (const ink of INKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rte-ink';
      btn.dataset.ink = ink.color;
      btn.title = ink.name;
      btn.style.background = ink.color;
      btn.addEventListener('click', () => applyInlineFormat('ink', ink.color));
      inlineInks.appendChild(btn);
    }
  }
  window.addEventListener('scroll', positionInlineRte, { passive: true });
  window.addEventListener('resize', positionInlineRte);
}

colorBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (colorPop.hidden) openColorPop();
  else closeColorPop();
});


for (const btn of document.querySelectorAll('.sheet-eye')) {
  btn.addEventListener('click', () => toggleSheet(btn.dataset.sheet));
}
$('#sheet-detach').addEventListener('click', detachSheet);
$('#sheet-snapshot').addEventListener('click', snapshotUnderlay);
$('#sheet-commit').addEventListener('click', () => makeSheetPermanent());

$('#insert-image').addEventListener('click', () => {
  imageInput.value = '';
  imageInput.click();
});
boardInput.addEventListener('change', () => {
  const file = boardInput.files?.[0];
  if (file && /\.vsdx$/i.test(file.name)) importVisioFile(file);
  else if (file) openBoardFile(file);
  boardInput.value = '';
});

imageInput.addEventListener('change', () => {
  const file = imageInput.files?.[0];
  if (file) insertImageFile(file);
  imageInput.value = '';
});

shapeImageInput.addEventListener('change', () => {
  const file = shapeImageInput.files?.[0];
  if (file) useShapeImageFile(file);
  shapeImageInput.value = '';
});
shapeFillChoose.addEventListener('click', () => chooseShapeImage('dialog'));
shapeFillFit.addEventListener('change', () => {
  if (!dialogFill?.img) return;
  dialogFill.fit = shapeFillFit.value;
  dialogFillDirty = true;
});
shapeFillClear.addEventListener('click', () => {
  dialogFill = null;
  dialogFillDirty = true;
  if (editTarget) renderShapeFillRow(editTarget);
});

$('#more').addEventListener('click', () => {
  const r = $('#more').getBoundingClientRect();
  const layer = activeLayer();
  const layerMenu = layer === 'base'
    ? [
      { label: 'Merge all layers into the board', action: mergeAllSheets },
    ]
    : [
      { label: 'Make this sheet permanent', hint: 'To board', action: () => makeSheetPermanent(layer) },
      { label: 'Merge this sheet into one picture', hint: 'Overlay', action: () => flattenSheet(layer) },
      { label: 'Merge this sheet onto the board', hint: 'Permanent', action: () => flattenSheet(layer, { toBoard: true }) },
      { label: 'Catch what is under this sheet', hint: 'Trace', action: snapshotUnderlay },
      { label: 'Export this sheet as PNG', action: () => exportSheetPng(layer) },
      { label: 'Merge all layers into the board', action: mergeAllSheets },
    ];
  openMenu(r.right - 230, r.bottom + 6, [
    [
      { label: 'Brain dump…', action: () => { dumpText.value = ''; dumpDialog.showModal(); dumpText.focus(); } },
      { label: 'Insert image…', action: () => { imageInput.value = ''; imageInput.click(); } },
      { label: 'Link an image…', action: linkImage },
    ],
    [
      { label: 'Export merged PNG (visible)', action: exportPng },
      { label: 'Export complete PNG (all layers)', action: exportComplete },
      { label: 'Export board as SVG…', action: exportSvg },
    ],
    layerMenu,
    [
      { label: 'Load sample board', action: loadSample },
      { label: 'Save board as JSON…', action: saveBoardFile },
      { label: 'Open board or Visio file…', action: () => { boardInput.value = ''; boardInput.click(); } },
      { label: 'Clear this board', action: clearBoard },
    ],
    [
      { label: 'Rename board…', action: renameBoard },
      { label: 'Duplicate board', action: () => duplicateBoard(state.active) },
      { label: 'Take this sheet off as a board', action: detachSheet },
      { label: 'Close board', action: deleteBoard },
    ],
    [{ label: 'Help and shortcuts', hint: '?', action: () => helpDialog.showModal() }],
  ], 'More');
});
const dialogBar = editForm ? editForm.querySelector('.rte-bar') : null;
if (dialogBar) {
  dialogBar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) e.preventDefault();
  });
}
for (const id of ['#rte-bold', '#rte-italic', '#rte-underline']) {
  $(id).addEventListener('click', () => {
    const btn = $(id);
    if (dialogRich()) {
      if (!selectionInside(editRich)) selectRichAll(editRich);
      formatSelection(editRich, id.slice(5));
      syncDialogRte();
      return;
    }
    btn.setAttribute('aria-pressed', String(btn.getAttribute('aria-pressed') !== 'true'));
  });
}
for (const btn of document.querySelectorAll('[data-align]')) {
  btn.addEventListener('click', () => syncAlignButtons(btn.dataset.align));
}
function editDialogFormatKeys(e) {
  if (!(e.metaKey || e.ctrlKey)) return;
  const key = e.key.toLowerCase();
  const target = key === 'b' ? '#rte-bold' : key === 'i' ? '#rte-italic' : key === 'u' ? '#rte-underline' : null;
  if (!target) return;
  e.preventDefault();
  $(target).click();
}
editText.addEventListener('keydown', editDialogFormatKeys);
editRich.addEventListener('keydown', editDialogFormatKeys);
if (editForm) {
  editForm.addEventListener('submit', (e) => {
    if (e.submitter && e.submitter.value === 'save') {
      e.preventDefault();
      applyEditDialog();
      editDialog.close('save');
    } else {
      editTarget = null;
    }
  });
}
editDialog.addEventListener('close', () => { editTarget = null; });

document.addEventListener('selectionchange', () => {
  if (inlineEdit && inlineRte && !inlineRte.hidden) syncInlineRte(inlineItem());
  if (editDialog.open && dialogRich()) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && editRich.contains(sel.anchorNode)) syncDialogRte();
  }
});

$('#dump-form').addEventListener('submit', (e) => {
  if (e.submitter && e.submitter.value !== 'add') return;
  const lines = dumpText.value.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length) makeDumpNotes(lines);
});

stage.addEventListener('pointerdown', (e) => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size >= 2) {
    pinchStart();
    return;
  }
  if (e.pointerType !== 'mouse') holdGesture(e, e.pointerType === 'touch' ? (x, y) => openBoardMenuAt(x, y) : null);
}, true);

window.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch) pinchMove();
}, true);

function endPinch() {
  if (!pinch) return;
  pinch = null;
  save();
}

window.addEventListener('pointerup', (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) endPinch();
}, true);

window.addEventListener('pointercancel', (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) endPinch();
}, true);

// The middle button is the hand tool. The gesture runs on pointer events with
// capture, not mouse events: Windows browsers answer a middle press inside a
// scrollable page with their own autoscroll pan, and once that press is
// cancelled the plain mousemove stream can stop arriving altogether —
// pointermove keeps coming either way, and capture keeps the drag when the
// cursor leaves the board. Blocking the press's default keeps the autoscroll
// arrows, middle-click paste and the compat mouse events away.
let middlePan = null;

function middlePanZone(target) {
  const el = target instanceof Element ? target : null;
  if (!el) return null;
  // Floating panels over the board keep the button for themselves.
  if (el.closest('dialog, #menu, #fc-stencil-dock, #fc-edge-sliders, #fc-layers-pop, #fc-adjust-pop')) return null;
  return el.closest('#stage');
}

function moveMiddlePan(e) {
  if (!middlePan || e.pointerId !== middlePan.pointerId) return;
  const b = board();
  if (!b) return;
  b.view.x = middlePan.viewX + (e.clientX - middlePan.startX);
  b.view.y = middlePan.viewY + (e.clientY - middlePan.startY);
  middlePan.moved = true;
  applyView();
  e.preventDefault();
}

function endMiddlePan(e) {
  if (!middlePan) return;
  if (e && e.pointerId !== undefined && e.pointerId !== middlePan.pointerId) return;
  const { pointerId, moved } = middlePan;
  middlePan = null;
  document.body.classList.remove('panning');
  try {
    if (stage.hasPointerCapture(pointerId)) stage.releasePointerCapture(pointerId);
  } catch { /* the capture is already gone */ }
  if (moved) save();
  if (e && e.cancelable) e.preventDefault();
}

// Capture on the stage, so a press that lands on a note, a label or editable
// text still pans, and the item never starts a drag of its own.
stage.addEventListener('pointerdown', (e) => {
  if (e.button !== 1 || middlePan || drag) return;
  if (!middlePanZone(e.target)) return;
  const b = board();
  if (!b) return;
  e.preventDefault();
  middlePan = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, viewX: b.view.x, viewY: b.view.y, moved: false };
  document.body.classList.add('panning');
  try { stage.setPointerCapture(e.pointerId); } catch { /* no capture available */ }
}, true);
window.addEventListener('pointermove', moveMiddlePan, true);
window.addEventListener('pointerup', endMiddlePan, true);
window.addEventListener('pointercancel', endMiddlePan, true);
window.addEventListener('blur', () => endMiddlePan(null));

// Belt and braces for engines that still dispatch a compatibility mousedown (or
// an auxclick) after the middle press: none of them may run a default action.
document.addEventListener('mousedown', (e) => {
  if (e.button === 1) e.preventDefault();
}, true);
stage.addEventListener('auxclick', (e) => {
  if (e.button === 1) e.preventDefault();
});
document.addEventListener('auxclick', (e) => {
  if (e.button === 1) e.preventDefault();
}, true);

stage.addEventListener('pointerdown', onDown);

// Right-click is the do-what-you-mean menu: write here, add a note, or act on
// whatever is selected.
stage.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (ruleDraft) {
    finishRule();
    return;
  }
  if (e.target.closest('dialog, #fc-stencil-dock')) return;
  const itemEl = e.target.closest('.note, .box, .loose');
  const linkEl = e.target.closest('[data-link]');
  const ink = !itemEl && !linkEl ? strokeAtPoint(toWorld(e)) : null;
  if (itemEl && !selection.has(itemEl.dataset.id)) {
    selection = new Set([itemEl.dataset.id]);
    applySelection();
  } else if (linkEl) {
    if (!selection.has(linkEl.dataset.link)) selection = new Set([linkEl.dataset.link]);
    applySelection();
  } else if (ink) {
    if (!selection.has(ink.id)) selection = new Set([ink.id]);
    applySelection();
  } else if (!itemEl && selection.size) {
    selection.clear();
    applySelection();
  }
  const title = !itemEl && selection.size > 1 ? `${selection.size} selected` : null;
  openMenu(e.clientX, e.clientY, menuGroupsAt(toWorld(e), itemEl), title || menuFeatureTitle);
});

window.addEventListener('pointerdown', (e) => {
  if (!menuEl.hidden && !e.target.closest('#menu')) closeMenu();
}, true);

menuEl.addEventListener('contextmenu', (e) => e.preventDefault());
menuEl.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-m]');
  if (!btn) return;
  const item = menuEl._flat?.[Number(btn.dataset.m)];
  closeMenu();
  if (item && !item.disabled) item.action();
});

window.addEventListener('blur', closeMenu);

// Coalesce pointer movement to one update per frame: a mouse can report far more
// events than the screen can show.
let moveFrame = 0;
let pendingMove = null;
function queueMove(e) {
  pendingMove = e;
  if (moveFrame) return;
  moveFrame = requestAnimationFrame(() => {
    moveFrame = 0;
    const ev = pendingMove;
    pendingMove = null;
    if (ev) onMove(ev);
  });
}

window.addEventListener('pointermove', queueMove);
window.addEventListener('pointerup', (e) => {
  if (pendingMove) {
    const ev = pendingMove;
    pendingMove = null;
    onMove(ev);
  }
  onUp(e);
});
window.addEventListener('pointercancel', onUp);
stage.addEventListener('contextmenu', (e) => e.preventDefault());
notesLayer.addEventListener('keydown', (e) => {
  if (e.target.classList.contains('note-text')) {
    e.stopPropagation();
    if (e.key === 'Escape') e.target.blur();
  }
});

stage.addEventListener('dblclick', (e) => {
  if (e.target.closest('#fc-stencil-dock')) return;
  if (tool === 'rule') {
    if (ruleDraft) finishRule();
    return;
  }
  // A double click on the empty map does nothing. A note comes from Insert,
  // so a quick click on the map never drops one on the network.
  if (e.target.closest('.note, .box')) return;
});

stage.addEventListener('dragover', (e) => e.preventDefault());
stage.addEventListener('drop', (e) => {
  e.preventDefault();
  const files = [...(e.dataTransfer?.files || [])];
  const visio = files.find((f) => /\.vsdx$/i.test(f.name));
  if (visio) return importVisioFile(visio, toWorld(e));
  const file = files.find((f) => String(f.type).startsWith('image/'));
  if (file) insertImageFile(file, toWorld(e));
});

// A plain click on the words of a tile opens them for writing: no dialog, no
// second step. A drag still moves the tile, so a press that travels is left
// alone. The release can land on the page (a drag captures the pointer), so
// this listens on the window, not on the label.
window.addEventListener('pointerup', (ev) => {
  const tap = tapStart;
  tapStart = null;
  if (!tap || ev.button !== 0) return;
  if (Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y) > 4) return;
  if (tool !== 'select' || spaceDown) return;
  // Guard the first click: the click that picks up a tile only selects it. The
  // next click on its words opens them, so a tile never lands in an editor by
  // accident.
  if (!tap.was) return;
  const el = boxEls.get(tap.id);
  const label = el && el.querySelector('.box-label');
  if (!label || label.contentEditable === 'true') return;
  const item = itemById(tap.id);
  if (!item) return;
  // A feature may want the words for itself: NetCraft gives a device tile a
  // name box, so the facts on it stay the scan's.
  const ask = new CustomEvent('craft:write', { detail: { id: tap.id, item, el }, cancelable: true });
  window.dispatchEvent(ask);
  if (ask.defaultPrevented) return;
  beginLabelEdit(el, item);
});

window.addEventListener('paste', (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
  if (!item) return;
  const file = item.getAsFile();
  if (file) {
    e.preventDefault();
    insertImageFile(file);
  }
});

window.addEventListener('pointerdown', (e) => {
  if (!penPop.hidden && !e.target.closest('#pen-pop') && !e.target.closest('#pen-caret')) closePenPop();
  if (!colorPop.hidden && !e.target.closest('#color-pop') && !e.target.closest('#color-btn')) closeColorPop();
  if (!rulePop.hidden && !e.target.closest('#rule-pop') && !e.target.closest('#rule-caret')) closeRulePop();
}, true);

// The wheel scales the board; Shift+wheel scrolls it instead. Trackpad pinches
// arrive as Ctrl+wheel and take the same zoom path.
stage.addEventListener('wheel', (e) => {
  if (e.target?.closest?.('#fc-stencil-dock, #fc-edge-sliders, #fc-layers-pop, #fc-adjust-pop, #vs-right-pane, #vs-mm-view, #vs-logic-bar')) return;
  e.preventDefault();
  const b = board();
  if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
    b.view.x -= e.deltaX;
    b.view.y -= e.deltaY;
    applyView();
    save();
    return;
  }
  zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0018));
}, { passive: false });

window.addEventListener('keydown', (e) => {
  const active = document.activeElement;
  const typing = active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));

  if (e.code === 'Space' && !typing) {
    spaceDown = true;
    e.preventDefault();
  }
  if (typing) return;

  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (mod && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
    return;
  }
  if (mod && e.key.toLowerCase() === 'a') {
    e.preventDefault();
    selectAll();
    return;
  }
  if (mod && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    duplicate();
    return;
  }
  if (mod && e.key.toLowerCase() === 'c') {
    e.preventDefault();
    copySelection();
    return;
  }
  if (mod && e.key.toLowerCase() === 'v') {
    e.preventDefault();
    pasteClipboard();
    return;
  }
  if (e.altKey && ['[', ']', '{', '}'].includes(e.key)) {
    e.preventDefault();
    const front = e.key === ']' || e.key === '}';
    reorderSelection(front ? (e.shiftKey ? 'front' : 'forward') : (e.shiftKey ? 'back' : 'backward'));
    return;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    deleteSelection();
    return;
  }
  if (e.key === 'Enter' && ruleDraft) {
    e.preventDefault();
    finishRule();
    return;
  }
  if (e.key === 'Escape') {
    if (ruleDraft) {
      e.preventDefault();
      cancelRule();
      return;
    }
    closeMenu();
    selection.clear();
    previewSvg.innerHTML = '';
    setTool('select');
    render();
    return;
  }
  if (e.key === '?') {
    helpDialog.showModal();
    return;
  }
  switch (e.key.toLowerCase()) {
    case 'v': setTool('select'); break;
    case 'n': setTool('note'); break;
    case 'w': setTool('write'); break;
    case 'b': setTool('box'); break;
    case 'l': setTool('link'); break;
    case 'p': setTool('pen'); break;
    case 'e': setTool('eraser'); break;
    case 'h': setTool('pan'); break;
    case 'k': setTool('fill'); break;
    case 'i': setTool('eyedropper'); break;
    case 'q': setTool('lasso'); break;
    case 's': setTool('smudge'); break;
    case '[':
      brushSize = Math.max(1, brushSize - 2);
      if (proTools) proTools.syncSliders();
      setStatus(`Brush size: ${brushSize}px`);
      break;
    case ']':
      brushSize = Math.min(40, brushSize + 2);
      if (proTools) proTools.syncSliders();
      setStatus(`Brush size: ${brushSize}px`);
      break;
    case 'g':
      if (e.shiftKey) uncombine();
      else combine();
      break;
    case 't': tidy(); break;
    case 'f': fitView(); break;
    default: break;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') spaceDown = false;
});

window.addEventListener('beforeunload', writeNow);

// ------------------------------------------------------------------- start

state = load();
setTool('select');
render();
if (!board().view.fitted) fitView();

// Wire Visio Arrange (Align / Distribute / Match Size) buttons
function runArrange(kind, arg) {
  const items = [...selection].map(itemById).filter((it) => it && it.type !== 'arrow' && it.type !== 'stroke');
  if (items.length < 2) return setStatus('Select 2 or more shapes to arrange.');
  pushUndo();
  let changed = false;
  if (kind === 'align') changed = alignItems(items, arg);
  else if (kind === 'dist') changed = distributeItems(items, arg);
  else if (kind === 'match') changed = matchSize(items, arg);
  if (!changed) return setStatus(kind === 'dist' ? 'Select 3 or more shapes to distribute.' : 'Nothing to arrange.');
  save();
  render();
  setStatus(`Arranged ${items.length} shapes.`);
}
for (const btn of document.querySelectorAll('[data-arrange]')) {
  btn.addEventListener('click', () => {
    const [kind, arg] = btn.dataset.arrange.split(':');
    runArrange(kind, arg);
  });
}

// Unified Touch-Friendly Studio Dock (Shapes, Papers & Materials, Pens, Lines, Custom Holder)
function viewportCenter() {
  const r = stage.getBoundingClientRect();
  const v = board().view;
  return {
    x: Math.round((r.width / 2 - v.x) / v.scale),
    y: Math.round((r.height / 2 - v.y) / v.scale),
  };
}

function addMaterial(kind, colorId) {
  if (kind === 'text') {
    setTool('write');
    setStatus('Tap anywhere on the board to write text.');
    return;
  }
  const c = viewportCenter();
  pushUndo();
  let it;
  if (kind === 'note') {
    it = {
      id: uid(),
      type: 'note',
      x: Math.round(c.x - NOTE_W / 2),
      y: Math.round(c.y - NOTE_H / 2),
      w: NOTE_W,
      h: NOTE_H,
      text: '',
      color: colorId || noteColor,
      rot: round1((Math.random() - 0.5) * 3.2),
      boxId: null,
    };
  } else if (kind === 'tracing') {
    it = {
      id: uid(), type: 'box', material: 'tracing',
      x: Math.round(c.x - 150), y: Math.round(c.y - 110), w: 300, h: 220,
      label: 'Tracing paper', ripped: false,
    };
  } else if (kind === 'film') {
    it = {
      id: uid(), type: 'box', material: 'film',
      x: Math.round(c.x - 150), y: Math.round(c.y - 110), w: 300, h: 220,
      label: 'Clear film',
    };
  } else if (kind === 'indexCard') {
    it = {
      id: uid(), type: 'box', material: 'indexCard',
      x: Math.round(c.x - 130), y: Math.round(c.y - 82), w: 260, h: 164,
      label: 'Index card',
    };
  } else if (['punched3', 'punched2', 'legalPad'].includes(kind)) {
    it = {
      id: uid(), type: 'box', material: kind,
      x: Math.round(c.x - 150), y: Math.round(c.y - 190), w: 300, h: 380,
      label: kind === 'punched3' ? '3-hole paper' : kind === 'punched2' ? '2-hole paper' : 'Legal pad',
    };
  } else if (kind === 'graph') {
    it = {
      id: uid(), type: 'box', material: 'graph',
      x: Math.round(c.x - 150), y: Math.round(c.y - 150), w: 300, h: 300,
      label: 'Graph paper',
    };
  } else if (kind === 'binder') {
    it = {
      id: uid(), type: 'box', material: 'binder',
      x: Math.round(c.x - 160), y: Math.round(c.y - 200), w: 320, h: 400,
      label: 'Ring binder',
    };
  } else if (kind === 'spiralNotebook') {
    it = {
      id: uid(), type: 'box', material: 'spiralNotebook',
      x: Math.round(c.x - 160), y: Math.round(c.y - 210), w: 320, h: 420,
      label: 'Spiral notebook',
    };
  } else if (kind === 'tablet') {
    it = {
      id: uid(), type: 'box', material: 'tablet',
      x: Math.round(c.x - 170), y: Math.round(c.y - 120), w: 340, h: 240,
      label: '11″ tablet',
    };
  } else if (kind === 'paperStack') {
    it = {
      id: uid(), type: 'box', material: 'paperStack',
      x: Math.round(c.x - 150), y: Math.round(c.y - 190), w: 300, h: 380,
      label: 'Paper stack',
    };
  } else if (kind === 'notepadStack') {
    it = {
      id: uid(), type: 'box', material: 'notepadStack',
      x: Math.round(c.x - 140), y: Math.round(c.y - 170), w: 280, h: 340,
      label: 'Notepad stack',
    };
  } else if (kind === 'binderStack') {
    it = {
      id: uid(), type: 'box', material: 'binderStack',
      x: Math.round(c.x - 150), y: Math.round(c.y - 180), w: 300, h: 360,
      label: 'Binder stack',
    };
  } else if (kind === 'fileFolder') {
    it = {
      id: uid(), type: 'box', material: 'fileFolder', container: true, holdInside: false,
      x: Math.round(c.x - 170), y: Math.round(c.y - 125), w: 340, h: 250,
      label: 'File Folder', fill: '#f3d9a4', stroke: '#b7893b', ink: '#3d2a08',
    };
  } else {
    it = {
      id: uid(), type: 'box', container: true, holdInside: false,
      x: Math.round(c.x - 160), y: Math.round(c.y - 110), w: 320, h: 220,
      label: 'Group',
    };
  }
  addItem(it);
  selection = new Set([it.id]);
  setTool('select');
  save();
  render();
  setStatus(`Placed ${it.label || it.type}.`);
}

function ripOrTrimSelected() {
  const items = [...selection].map(itemById).filter((it) => it && it.type === 'box');
  if (!items.length) return setStatus('Select a Tracing Paper, Clear Film, Index Card, or Box to rip/trim.');
  pushUndo();
  for (const it of items) {
    if (it.material === 'tracing' && !it.ripped) {
      it.ripped = true;
    } else {
      it.w = Math.max(96, Math.round(it.w * 0.85));
      it.h = Math.max(72, Math.round(it.h * 0.85));
      if (it.material === 'tracing') it.ripped = true;
    }
  }
  save();
  render();
  setStatus('Trimmed / ripped selection.');
}

const ripBtn = $('#fc-rip-btn');
if (ripBtn) ripBtn.addEventListener('click', ripOrTrimSelected);

function bundleSelection() {
  const b = board();
  const rawIds = new Set([...selection].filter((id) => itemById(id)));
  if (!rawIds.size) return null;

  // Include grouped notes (boxId) and items inside selected container/swimlane boxes
  for (const id of [...rawIds]) {
    const box = itemById(id);
    if (!box || box.type !== 'box') continue;
    for (const it of b.items) {
      if (rawIds.has(it.id)) continue;
      if (box.holdInside !== false && it.boxId === box.id) {
        rawIds.add(it.id);
      } else if ((box.container || box.shape === 'swimlane') && box.holdInside !== false && it.w != null && it.h != null && layerOf(it) === layerOf(box)) {
        const cx = it.x + it.w / 2;
        const cy = it.y + it.h / 2;
        if (cx >= box.x && cx <= box.x + box.w && cy >= box.y && cy <= box.y + box.h) {
          rawIds.add(it.id);
        }
      }
    }
  }
  // Include internal connectors whose both endpoints are in the bundle
  for (const it of b.items) {
    if (it.type === 'arrow' && it.from && it.to && rawIds.has(it.from) && rawIds.has(it.to)) {
      rawIds.add(it.id);
    }
  }

  const ordered = b.items.filter((it) => rawIds.has(it.id));
  if (!ordered.length) return null;

  let minX = Infinity;
  let minY = Infinity;
  for (const it of ordered) {
    if (it.type === 'stroke' && Array.isArray(it.points)) {
      for (const [px, py] of it.points) {
        minX = Math.min(minX, px);
        minY = Math.min(minY, py);
      }
    } else if (Number.isFinite(it.x) && Number.isFinite(it.y)) {
      minX = Math.min(minX, it.x);
      minY = Math.min(minY, it.y);
    }
  }
  if (!Number.isFinite(minX)) { minX = 0; minY = 0; }

  const items = ordered.map((orig) => {
    const clone = JSON.parse(JSON.stringify(orig));
    delete clone.origin;
    delete clone.layer;
    if (clone.type === 'stroke' && Array.isArray(clone.points)) {
      clone.points = clone.points.map(([px, py]) => [round1(px - minX), round1(py - minY)]);
    } else if (Number.isFinite(clone.x) && Number.isFinite(clone.y)) {
      clone.x = Math.round(clone.x - minX);
      clone.y = Math.round(clone.y - minY);
    }
    return clone;
  });

  const lead = ordered.find((it) => it.type === 'box' && it.label) || ordered[0];
  const rawName = lead.label || lead.text || lead.material || lead.shape || lead.type || 'Group';
  const name = String(rawName).trim().slice(0, 22) || (items.length > 1 ? `Group (${items.length})` : 'Custom');
  return { items, rawIds, name };
}

function removeBundleFromBoard(rawIds) {
  if (!rawIds || !rawIds.size) return;
  const b = board();
  pushUndo();
  b.items = b.items.filter((it) => !rawIds.has(it.id) && !(it.type === 'arrow' && (rawIds.has(it.from) || rawIds.has(it.to))));
  boardIndex.invalidate();
  selection.clear();
  save();
  render();
}

function stampHolderBundle(entry, at) {
  const items = entry.items || [];
  if (!items.length) return;

  let maxX = 0;
  let maxY = 0;
  for (const it of items) {
    if (it.type === 'stroke' && Array.isArray(it.points)) {
      for (const [px, py] of it.points) { maxX = Math.max(maxX, px); maxY = Math.max(maxY, py); }
    } else if (Number.isFinite(it.x) && Number.isFinite(it.y)) {
      maxX = Math.max(maxX, it.x + (it.w || 120));
      maxY = Math.max(maxY, it.y + (it.h || 80));
    }
  }
  const anchor = at || viewportCenter();
  const baseX = Math.round(anchor.x - maxX / 2);
  const baseY = Math.round(anchor.y - maxY / 2);

  const idMap = new Map();
  for (const it of items) {
    idMap.set(it.id || uid(), uid());
  }

  pushUndo();
  const newSel = new Set();
  for (const tpl of items) {
    const copy = JSON.parse(JSON.stringify(tpl));
    const oldId = copy.id;
    copy.id = idMap.get(oldId) || uid();
    if (copy.boxId && idMap.has(copy.boxId)) copy.boxId = idMap.get(copy.boxId);
    else if (copy.boxId) copy.boxId = null;
    if (copy.type === 'arrow') {
      if (copy.from && idMap.has(copy.from)) copy.from = idMap.get(copy.from);
      if (copy.to && idMap.has(copy.to)) copy.to = idMap.get(copy.to);
    } else if (copy.type === 'stroke' && Array.isArray(copy.points)) {
      copy.points = copy.points.map(([px, py]) => [round1(px + baseX), round1(py + baseY)]);
    } else {
      copy.x = Math.round((copy.x || 0) + baseX);
      copy.y = Math.round((copy.y || 0) + baseY);
    }
    addItem(copy);
    if (copy.type !== 'arrow') newSel.add(copy.id);
  }
  selection = newSel;
  setTool('select');
  save();
  render();
}

const studioDock = initStudioDock({
  dock: $('#fc-stencil-dock'),
  headerTabsEl: $('#fc-header-tabs'),
  titleEl: $('#fc-dock-title'),
  bodyEl: $('#fc-dock-body'),
  toggleBtn: $('#fc-dock-toggle'),
  SHAPE_PACKS,
  PALETTE,
  INKS,
  stencilPreview,
  beginStencilDrag,
  addFlow,
  addMaterial,
  setTool,
  setNoteColor(id) {
    noteColor = id;
    const pal = palette(id);
    if (colorDot) colorDot.style.background = pal.bg;
    if (colorName) colorName.textContent = pal.name;
  },
  setPenConfig({ penType: pt, inkColor: ic }) {
    if (pt) {
      penType = pt;
      const p = PENS[pt];
      if (p) {
        brushSize = p.width;
        brushOpacity = p.opacity;
      }
    }
    if (ic) {
      inkColor = ic;
      const found = INKS.find((i) => i.id === ic);
      if (found) {
        activeColor = found.color;
        ruleInk = found.color;
      }
    }
    if (proTools) {
      proTools.syncSliders();
      proTools.syncColor();
    }
  },
  setRuleConfig({ style, width }) {
    if (style) ruleStyle = style;
    if (width) ruleWidth = width;
  },
  styleLinks,
  bundleSelection,
  removeBundleFromBoard,
  stampHolderBundle,
  openHolderMenu: (x, y, groups, title) => openMenu(x, y, groups, title),
  toastStatus: setStatus,
});

const saveHolderBtn = $('#fc-save-holder-btn');
if (saveHolderBtn && studioDock) {
  saveHolderBtn.addEventListener('click', () => studioDock.saveSelectedToHolder());
}

proTools = initProTools({
  stage,
  getBrush: () => ({ size: brushSize, opacity: brushOpacity }),
  setBrush: ({ size, opacity }) => {
    if (size != null) { brushSize = size; ruleWidth = Math.max(1, Math.min(12, size)); }
    if (opacity != null) brushOpacity = opacity;
  },
  getActiveColor: () => activeColor,
  setActiveColor: (hex) => {
    activeColor = hex;
    ruleInk = hex;
  },
  getTool: () => tool,
  setTool,
  getSheets: () => board().sheets,
  getActiveSheetId: () => activeLayer(),
  setActiveSheet: (id) => setSheet(id),
  toggleSheetVisibility: (id) => toggleSheet(id),
  setSheetOpacity: (id, op) => {
    const sh = sheetOf(board(), id);
    if (!sh) return;
    sh.opacity = op;
    applyView();
    save();
  },
  addNewSheet: () => addSheet(),
  commitSheetToBoard,
  makeSheetPermanent,
  flattenSheet,
  flattenSelection,
  flattenItems,
  mergeAllSheets,
  itemsPng,
  carrySheetToHolder,
  onUndo: undo,
  onRedo: redo,
  pushUndo,
  getSelectionItems: () => [...selection].map(itemById).filter(Boolean),
  updateSelectionStyle: (patch) => {
    const items = [...selection].map(itemById).filter(Boolean);
    if (!items.length) return;
    for (const it of items) {
      if (patch.opacity != null) it.opacity = patch.opacity;
      if (patch.angle != null) it.angle = patch.angle;
      if (patch.blur != null) it.blur = patch.blur;
    }
    render();
    save();
  },
  openColorsPanel: () => {
    if (studioDock) studioDock.openTab('colors');
  },
  toastStatus: setStatus,
});

visioStudio = initVisioStudio({
  stage,
  world,
  getState: () => state,
  board,
  uid,
  pushUndo,
  undo,
  redo,
  save,
  render,
  fitView,
  setTool,
  setSurface,
  addItem,
  addFlow,
  addMaterial,
  runArrange,
  getSelection: () => selection,
  setSelection: selectIds,
  itemById,
  studioDock,
  exportSvg,
  exportPng,
  exportSelection,
  boardPng,
  openImageFile: () => imageInput?.click(),
  linkImage,
  openBoardFile: () => boardInput?.click(),
  saveBoardJson: saveBoardFile,
  newBoard,
  setStatus,
  duplicateSelection: duplicate,
  deleteSelection,
  reorderSelection,
  shapePacks: SHAPE_PACKS,
  allShapes: ALL_SHAPES,
  setSheet,
  toggleSheet,
  addSheet,
  copySelectionToSheet,
  moveSelectionToSheet,
  flipSheetSide,
  commitSheetToBoard,
  carrySheetToHolder,
  editLinkLabel,
});

// Hydrate from IndexedDB if newer/larger boards are stored there (non-blocking)
loadFromIDB().then((idbData) => {
  if (!idbData || !Array.isArray(idbData.boards) || !idbData.boards.length) return;
  const boards = idbData.boards.map(normaliseBoard);
  state = { boards, active: clamp(Number(idbData.active) || 0, 0, boards.length - 1) };
  boardIndex.invalidate();
  render();
  if (!board().view.fitted) fitView();
}).catch(() => {});

sync = startSync({
  getBoards: () => state.boards,
  applyRemote: applyRemoteState,
  onStatus: setLiveBadge,
});

// Optional Rust/WASM engine, opt-in with ?engine=wasm. The JS board stays the
// source of truth and the renderer; the engine is a read-only second opinion
// for scripts (`CraftBoard.run('engine', { cmd: 'scene' })`).
let wasmEngine = null;
let wasmError = null;

// The board as commands: window.CraftBoard in the page, so scripts and AI can
// drive a local board the same way the CLI drives a shared one.
installCommands({
  get state() { return state; },
  board,
  itemById,
  normaliseBoard,
  uid,
  save,
  render,
  pushUndo,
  undo,
  redo,
  setBoardName,
  addItem,
  setSheet,
  toggleSheet,
  fitView,
  clearBoard,
  restackItems,
  boardPng,
  boardSvg,
  addSheet,
  addFlow,
  addMaterial,
  runArrange,
  studioDock,
  badgeImage,
  editLinkLabel,
  copySelectionToSheet,
  moveSelectionToSheet,
  commitSheetToBoard,
  makeSheetPermanent,
  flattenSheet,
  flattenSelection,
  flattenItems,
  mergeAllSheets,
  itemsPng,
  carrySheetToHolder,
  select: selectIds,
  setLayer: setItemLayer,
  addBoard: addBoardFromJson,
  openBoard: openBoardById,
  removeBoard: removeBoardById,
  selection: () => selection,
  isLive: () => Boolean(sync?.isLive?.()),
  engineStatus: () => ({
    loaded: Boolean(wasmEngine),
    version: wasmEngine ? wasmEngine.version : null,
    error: wasmError ? String(wasmError.message || wasmError) : null,
  }),
  engineRun({ cmd = 'info', args = {} } = {}) {
    if (!wasmEngine) throw new Error('the wasm engine is not loaded');
    // Every call starts from the current board, so the answer cannot go stale
    // while the engine is a read-only bridge.
    wasmEngine.load(JSON.parse(JSON.stringify(board())));
    return wasmEngine.apply(cmd, args && typeof args === 'object' ? args : {});
  },
});

// Bends on a connector: the same path a person takes from the line and its
// handles, for NetCraft's menu and for scripts.
if (window.CraftBoard) window.CraftBoard.bend = bendApi();

(async function startWasmEngine() {
  if (new URLSearchParams(location.search).get('engine') !== 'wasm') return;
  try {
    const { loadEngine } = await import('../wasm/dist/engine.js');
    wasmEngine = await loadEngine();
    const { attachWasmEngine } = await import('./vendor/wasm-sketch.js?v=1');
    attachWasmEngine(wasmEngine);
    render();
    document.documentElement.dataset.engine = 'wasm';
    console.info(`wbcraft: wasm engine ${wasmEngine.version} ready`);
  } catch (error) {
    wasmError = error;
    document.documentElement.dataset.engine = 'unavailable';
    console.warn('wbcraft: wasm engine failed to load, staying on the JS path', error);
  }
})();
