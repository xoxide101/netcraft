// The sample board that ships with the engine.
//
// It is deliberately a big sheet: one panel for every item type and feature —
// notes in a box, loose writing, ink, labelled links, all shape packs, rich
// text and lists, all five image fits, every paper and prop material, and the
// post-it flag pack with a thought cloud. Loading it fits the whole thing on screen,
// so expect to zoom in for the detail. "Load sample board" in the ⋯ menu
// builds a fresh copy.
//
// The same JSON, without the export wrapper, is what "Save board as JSON…"
// writes; see docs/FORMAT.md.

// A small self-contained picture, so the sample needs no network and no big
// base64 blob. It is drawn once and reused by the image item and every fill.
const PIC = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" viewBox="0 0 240 160">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f7d774"/>
      <stop offset="1" stop-color="#f39b7f"/>
    </linearGradient>
  </defs>
  <rect width="240" height="160" fill="url(#sky)"/>
  <circle cx="70" cy="76" r="42" fill="#2d6cdf"/>
  <circle cx="70" cy="76" r="26" fill="#8fc4ff" opacity=".55"/>
  <rect x="140" y="28" width="64" height="100" rx="10" fill="#e74c3c"/>
  <path d="M0 126 L72 104 L148 128 L240 94 V160 H0 Z" fill="#2f7a3e" opacity=".7"/>
  <text x="20" y="148" font-family="Georgia, serif" font-size="18" fill="#fff8e1">sample picture</text>
</svg>`)}`;

const RICH_LABEL = 'Bold, italic, underline, colour.';
const RICH_RUNS = [
  { t: 'Bold', b: 1 },
  { t: ', ' },
  { t: 'italic', i: 1 },
  { t: ', ' },
  { t: 'underline', u: 1 },
  { t: ', ' },
  { t: 'colour', c: '#b23a2f' },
  { t: '.' },
];

const LIST_LABEL = 'Plan\nDraft\nShip';
const LIST_RUNS = [
  { t: 'Plan', b: 1 },
  { t: '\nDraft' },
  { t: '\nShip', c: '#2f7a3e' },
];

const BOARD = {
  name: 'Sample — everything board',
  surface: 'white',
  sheet: 'base',
  sheets: { tracing: { shown: false }, film: { shown: false } },
  view: { x: 60, y: 40, scale: 0.6, fitted: false },
  items: [
    // ------------------------------------------------------------- title
    { id: 'title', type: 'text', x: 40, y: 30, w: 1500, h: 54, size: 42, text: 'WBcraft — the everything board' },
    { id: 'subtitle', type: 'text', x: 44, y: 92, w: 1800, h: 30, size: 18, text: 'Every item type, shape pack, paper, image fit and text style on one sheet. Fit lands zoomed out — scroll in for the detail.' },
    { id: 'title-ink', type: 'stroke', kind: 'pen', width: 3, opacity: 0.9, color: '#1f5fbf', points: [[44, 126], [190, 120], [360, 128], [540, 121], [760, 127], [980, 122]] },

    // ------------------------------------------- notes, boxes, writing & ink
    { id: 'sec-notes', type: 'text', x: 40, y: 158, w: 700, h: 30, size: 24, text: '1 · Notes, boxes & ink' },
    { id: 'box1', type: 'box', x: 40, y: 196, w: 660, h: 390, label: 'Container box — notes inside move with it', fill: '#fff8e1' },
    { id: 'n1', type: 'note', x: 68, y: 242, w: 200, h: 150, color: 'yellow', rot: -1.2, boxId: 'box1', text: 'Every item keeps its own size.' },
    { id: 'n2', type: 'note', x: 292, y: 232, w: 250, h: 190, color: 'mint', rot: 0.8, boxId: 'box1', text: 'Notes, boxes and pictures resize from the hatched corner.' },
    { id: 'n3', type: 'note', x: 104, y: 432, w: 160, h: 112, color: 'lavender', rot: 1.4, boxId: 'box1', text: 'Small note' },
    { id: 'n4', type: 'note', x: 736, y: 196, w: 220, h: 170, color: 'pink', rot: -0.6, boxId: null, text: 'Link from a note to anything, with or without a word.' },
    { id: 'a1', type: 'arrow', from: 'n2', to: 'n4' },
    { id: 'trace-n1', type: 'trace', of: { board: '', item: 'n1' }, x: 736, y: 394, w: 200, h: 120 },
    { id: 'trace-cap', type: 'text', x: 736, y: 520, w: 220, h: 50, size: 14, text: 'A trace: a live ghost of the note above.' },
    { id: 'scratch', type: 'text', x: 40, y: 612, w: 420, h: 32, size: 24, text: 'writing straight on the board' },
    { id: 's-marker', type: 'stroke', kind: 'marker', width: 6, opacity: 0.95, color: '#2f7a3e', points: [[40, 654], [120, 646], [210, 656], [310, 647], [430, 654]] },
    { id: 's-fine', type: 'stroke', kind: 'fine', width: 2, opacity: 0.85, color: '#b23a2f', points: [[480, 650], [520, 626], [560, 652], [600, 626], [640, 651]] },
    { id: 'ink-cap', type: 'text', x: 40, y: 676, w: 700, h: 24, size: 14, text: 'Ink: marker, fine liner and pen — drawn by hand, stored as points.' },

    // ------------------------------------------------------------- flowchart
    { id: 'sec-flow', type: 'text', x: 980, y: 158, w: 660, h: 30, size: 24, text: '2 · Flowchart & labelled links' },
    { id: 'fc-start', type: 'box', shape: 'terminator', label: 'Start', color: 'mint', x: 1000, y: 214, w: 150, h: 62 },
    { id: 'fc-write', type: 'box', shape: 'process', label: 'Write it down', color: 'yellow', x: 1190, y: 206, w: 170, h: 76 },
    { id: 'fc-clear', type: 'box', shape: 'decision', label: 'Clear?', color: 'lemon', x: 1400, y: 194, w: 180, h: 98 },
    { id: 'fc-rewrite', type: 'box', shape: 'document', label: 'Rewrite', color: 'peach', x: 1000, y: 344, w: 170, h: 84 },
    { id: 'fc-file', type: 'box', shape: 'database', label: 'File it', color: 'sky', x: 1190, y: 334, w: 170, h: 88 },
    { id: 'fc-share', type: 'box', shape: 'cloud', label: 'Share the idea', color: 'lavender', x: 1400, y: 326, w: 190, h: 100 },
    { id: 'fc-data', type: 'box', shape: 'data', label: 'Notes in', color: 'rose', x: 1000, y: 474, w: 170, h: 80 },
    { id: 'fc-a1', type: 'arrow', from: 'fc-start', to: 'fc-write' },
    { id: 'fc-a2', type: 'arrow', from: 'fc-write', to: 'fc-clear' },
    { id: 'fc-a3', type: 'arrow', from: 'fc-clear', to: 'fc-rewrite', label: 'yes', line: 'orthogonal' },
    { id: 'fc-a4', type: 'arrow', from: 'fc-rewrite', to: 'fc-write', dash: 'dashed' },
    { id: 'fc-a5', type: 'arrow', from: 'fc-clear', to: 'fc-file', label: 'no', line: 'orthogonal' },
    { id: 'fc-a6', type: 'arrow', from: 'fc-file', to: 'fc-share' },
    { id: 'fc-a7', type: 'arrow', from: 'fc-data', to: 'fc-write', ends: 'both', dash: 'dotted' },
    { id: 'flow-cap', type: 'text', x: 980, y: 560, w: 640, h: 24, size: 14, text: 'Links leave each outline at its own edge; labels, elbows, dashes and both ends are all optional.' },

    // --------------------------------------------------------------- mind map
    { id: 'sec-mind', type: 'text', x: 1680, y: 158, w: 840, h: 30, size: 24, text: '3 · Mind map' },
    { id: 'mm-central', type: 'box', shape: 'mindCentral', label: 'Central idea', color: 'lemon', x: 1860, y: 206, w: 250, h: 100 },
    { id: 'mm-t1', type: 'box', shape: 'mindTopic', label: 'Topic', color: 'mint', x: 1680, y: 354, w: 200, h: 78 },
    { id: 'mm-t2', type: 'box', shape: 'mindTopic', label: 'Topic', color: 'sky', x: 1920, y: 354, w: 200, h: 78 },
    { id: 'mm-t3', type: 'box', shape: 'mindTopic', label: 'Topic', color: 'rose', x: 2160, y: 354, w: 200, h: 78 },
    { id: 'mm-thought', type: 'box', shape: 'mindThought', label: 'Thought cloud', color: 'white', x: 1680, y: 480, w: 230, h: 104 },
    { id: 'mm-branch', type: 'box', shape: 'mindBranch', label: 'Branch', color: 'peach', x: 1950, y: 486, w: 190, h: 84 },
    { id: 'mm-note', type: 'box', shape: 'mindNote', label: 'Side note', color: 'yellow', x: 2180, y: 480, w: 180, h: 96 },
    { id: 'mm-idea', type: 'box', shape: 'mindIdea', label: 'Idea', color: 'lavender', x: 1680, y: 620, w: 150, h: 92 },
    { id: 'mm-bracket', type: 'box', shape: 'mindBracket', label: 'Bracket', color: 'white', x: 1860, y: 620, w: 170, h: 92 },
    { id: 'mm-ring', type: 'box', shape: 'mindRing', label: 'Ring', color: 'white', x: 2070, y: 612, w: 140, h: 100 },
    { id: 'mm-a1', type: 'arrow', from: 'mm-central', to: 'mm-t1' },
    { id: 'mm-a2', type: 'arrow', from: 'mm-central', to: 'mm-t2' },
    { id: 'mm-a3', type: 'arrow', from: 'mm-central', to: 'mm-t3' },
    { id: 'mm-a4', type: 'arrow', from: 'mm-t1', to: 'mm-thought', dash: 'dashed' },
    { id: 'mm-a5', type: 'arrow', from: 'mm-thought', to: 'mm-idea', label: 'why', ends: 'both' },
    { id: 'mm-a6', type: 'arrow', from: 'mm-t2', to: 'mm-branch' },

    // ------------------------------------------------------ rich text & lists
    { id: 'sec-rich', type: 'text', x: 40, y: 720, w: 1120, h: 30, size: 24, text: '4 · Rich text & lists' },
    { id: 'rich-box', type: 'box', shape: 'process', label: RICH_LABEL, rich: RICH_RUNS, x: 40, y: 760, w: 400, h: 250, fill: '#fff8e1', align: 'center' },
    { id: 'list-decimal', type: 'box', label: LIST_LABEL, rich: LIST_RUNS, list: 'decimal', x: 480, y: 760, w: 320, h: 250, fill: '#f7f4ed' },
    { id: 'list-bullet', type: 'box', label: 'Paper\nInk\nFlags', list: 'bullet', x: 840, y: 760, w: 300, h: 250, fill: '#f7f4ed' },
    { id: 'rich-cap', type: 'text', x: 40, y: 1026, w: 1100, h: 24, size: 14, text: 'Select words in a label and use B / I / U, an ink or Ctrl+B/I/U: only the selection changes. Lists are markers over plain text.' },

    // -------------------------------------------------------- image in shapes
    { id: 'sec-image', type: 'text', x: 1200, y: 720, w: 1320, h: 30, size: 24, text: '5 · Images inside shapes — the same picture, five fits' },
    { id: 'img-flag', type: 'box', shape: 'flagRight', label: 'Fill (crop)', x: 1200, y: 760, w: 210, h: 110, img: PIC, imgW: 240, imgH: 160, imgFit: 'fill' },
    { id: 'img-process', type: 'box', shape: 'process', label: 'Stretch', x: 1440, y: 760, w: 210, h: 110, img: PIC, imgW: 240, imgH: 160, imgFit: 'stretch' },
    { id: 'img-circle', type: 'box', shape: 'circle', label: 'Tile', x: 1680, y: 760, w: 190, h: 110, img: PIC, imgW: 240, imgH: 160, imgFit: 'tile' },
    { id: 'img-decision', type: 'box', shape: 'decision', label: 'Whole', x: 1900, y: 748, w: 200, h: 130, img: PIC, imgW: 240, imgH: 160, imgFit: 'whole' },
    { id: 'img-hexagon', type: 'box', shape: 'hexagon', label: 'Centre', x: 2130, y: 754, w: 210, h: 118, img: PIC, imgW: 240, imgH: 160, imgFit: 'centre' },
    { id: 'pic-item', type: 'image', src: PIC, x: 2380, y: 742, w: 180, h: 140 },
    { id: 'image-cap', type: 'text', x: 1200, y: 900, w: 1320, h: 24, size: 14, text: 'Right-click a shape → Fill shape with image…, or use the Shape image row in Edit in dialog. Fill, Stretch, Whole, Tile and Centre are all shown above.' },

    // ------------------------------------------------------ papers & materials
    { id: 'sec-paper', type: 'text', x: 40, y: 1100, w: 920, h: 30, size: 24, text: '6 · Papers & materials' },
    { id: 'mat-tracing', type: 'box', material: 'tracing', label: 'Tracing paper', x: 40, y: 1140, w: 270, h: 230 },
    { id: 'mat-film', type: 'box', material: 'film', label: 'Clear film', x: 330, y: 1140, w: 240, h: 210 },
    { id: 'mat-index', type: 'box', material: 'indexCard', label: 'Index card', x: 590, y: 1140, w: 250, h: 190 },
    { id: 'mat-p3', type: 'box', material: 'punched3', label: '3-hole paper', x: 860, y: 1140, w: 230, h: 300 },
    { id: 'mat-p2', type: 'box', material: 'punched2', label: '2-hole paper', x: 1110, y: 1140, w: 230, h: 300 },
    { id: 'mat-legal', type: 'box', material: 'legalPad', label: 'Legal pad', x: 1360, y: 1140, w: 230, h: 300 },
    { id: 'mat-graph', type: 'box', material: 'graph', label: 'Graph paper', x: 1610, y: 1140, w: 230, h: 300 },
    { id: 'paper-note', type: 'note', x: 1870, y: 1140, w: 190, h: 150, color: 'peach', rot: 1.1, text: 'Drag, resize, rip or trim any sheet.' },
    { id: 'paper-cap', type: 'text', x: 1870, y: 1310, w: 640, h: 70, size: 15, text: 'Materials are movable sheets. Punched papers carry holes and margins, legal pad its gummed top, graph paper its grid — and SVG exports draw them all.' },

    // Notebooks and props: ordinary boxes wearing a look.
    { id: 'prop-binder', type: 'box', material: 'binder', label: 'Ring binder', x: 40, y: 1470, w: 300, h: 380 },
    { id: 'prop-spiral', type: 'box', material: 'spiralNotebook', label: 'Spiral notebook', x: 370, y: 1470, w: 300, h: 390 },
    { id: 'prop-tablet', type: 'box', material: 'tablet', label: '11″ tablet', x: 700, y: 1470, w: 340, h: 240 },
    { id: 'prop-paper', type: 'box', material: 'paperStack', label: 'Paper stack', x: 1070, y: 1470, w: 290, h: 370 },
    { id: 'prop-notepad', type: 'box', material: 'notepadStack', label: 'Notepad stack', x: 1390, y: 1470, w: 280, h: 340 },
    { id: 'prop-binders', type: 'box', material: 'binderStack', label: 'Binder stack', x: 1700, y: 1470, w: 300, h: 360 },
    { id: 'prop-cap', type: 'text', x: 2040, y: 1470, w: 520, h: 160, size: 15, text: 'Notebooks and props are boxes with a look: write on the tablet, label a spine, link them and resize them like any other sheet. SVG exports draw the rings, wire, screen and stacks.' },

    // -------------------------------------------- network, UML, things, flags
    { id: 'sec-shapes', type: 'text', x: 40, y: 1930, w: 1200, h: 30, size: 24, text: '7 · Network, UML, Things & Post-it flags' },
    { id: 'ne-server', type: 'box', shape: 'server', label: 'Server', color: 'white', x: 40, y: 1978, w: 150, h: 100 },
    { id: 'ne-router', type: 'box', shape: 'router', label: 'Router', color: 'white', x: 210, y: 1978, w: 150, h: 100 },
    { id: 'ne-firewall', type: 'box', shape: 'firewall', label: 'Firewall', color: 'white', x: 380, y: 1978, w: 140, h: 100 },
    { id: 'ne-switch', type: 'box', shape: 'switch', label: 'Switch', color: 'white', x: 540, y: 1978, w: 140, h: 100 },
    { id: 'ne-rack', type: 'box', shape: 'rack', label: 'Rack', color: 'white', x: 700, y: 1970, w: 120, h: 118 },
    { id: 'um-class', type: 'box', shape: 'umlClass', label: 'Class', color: 'white', x: 40, y: 2120, w: 170, h: 110 },
    { id: 'um-component', type: 'box', shape: 'component', label: 'Component', color: 'white', x: 230, y: 2120, w: 160, h: 100 },
    { id: 'um-actor', type: 'box', shape: 'actor', label: 'Actor', color: 'white', x: 410, y: 2110, w: 130, h: 122 },
    { id: 'um-pkg', type: 'box', shape: 'pkg', label: 'Package', color: 'white', x: 560, y: 2120, w: 150, h: 110 },
    { id: 'um-pod', type: 'box', shape: 'pod', label: 'Pod', color: 'white', x: 730, y: 2120, w: 120, h: 100 },

    { id: 'th-folder', type: 'box', shape: 'folder', label: 'Folder', color: 'lemon', x: 900, y: 1978, w: 150, h: 100 },
    { id: 'th-file', type: 'box', shape: 'fileCard', label: 'File', color: 'white', x: 1070, y: 1970, w: 140, h: 110 },
    { id: 'th-tag', type: 'box', shape: 'tag', label: 'Tag', color: 'mint', x: 1230, y: 1978, w: 160, h: 90 },
    { id: 'th-speech', type: 'box', shape: 'speech', label: 'Speech', color: 'sky', x: 1410, y: 1970, w: 160, h: 100 },
    { id: 'th-window', type: 'box', shape: 'window', label: 'Window', color: 'white', x: 900, y: 2120, w: 150, h: 100 },
    { id: 'th-frame', type: 'box', shape: 'frame', label: 'Frame', color: 'white', x: 1070, y: 2120, w: 130, h: 100 },
    { id: 'th-cylinder', type: 'box', shape: 'cylinder', label: 'Cylinder', color: 'rose', x: 1220, y: 2120, w: 120, h: 110 },
    { id: 'th-arrow', type: 'box', shape: 'blockArrow', label: 'Arrow', color: 'peach', x: 1360, y: 2120, w: 180, h: 100 },
    { id: 'basic-chevron', type: 'box', shape: 'chevron', label: 'Chevron', color: 'lemon', x: 900, y: 2248, w: 150, h: 78 },
    { id: 'basic-callout', type: 'box', shape: 'callout', label: 'Callout', color: 'sky', x: 1070, y: 2242, w: 155, h: 88 },
    { id: 'basic-star', type: 'box', shape: 'star', label: 'Star', color: 'peach', x: 1245, y: 2242, w: 140, h: 90 },
    { id: 'basic-org', type: 'box', shape: 'orgRole', label: 'Org role', color: 'white', x: 1405, y: 2248, w: 160, h: 80 },

    { id: 'flag-cloud', type: 'box', shape: 'mindThought', label: 'Thought cloud', fill: '#fff8e1', x: 1600, y: 1970, w: 260, h: 140 },
    { id: 'flag-right', type: 'box', shape: 'flagRight', label: 'Flag →', color: 'yellow', x: 1920, y: 1978, w: 200, h: 80 },
    { id: 'flag-both', type: 'box', shape: 'flagBoth', label: 'Flag ↔', color: 'mint', x: 2150, y: 1978, w: 200, h: 80 },
    { id: 'flag-soft', type: 'box', shape: 'flagThought', label: 'Soft flag', color: 'lavender', x: 2380, y: 1978, w: 180, h: 80 },
    { id: 'flag-left', type: 'box', shape: 'flagLeft', label: 'Flag ←', color: 'sky', x: 1920, y: 2090, w: 200, h: 80 },
    { id: 'flag-ribbon', type: 'box', shape: 'flagNotch', label: 'Ribbon', color: 'rose', x: 2150, y: 2090, w: 200, h: 80 },
    { id: 'flag-image', type: 'box', shape: 'flagRight', label: 'Image flag', x: 2380, y: 2090, w: 180, h: 80, img: PIC, imgW: 240, imgH: 160, imgFit: 'fill' },
    { id: 'flag-a1', type: 'arrow', from: 'flag-cloud', to: 'flag-right', label: 'why', ends: 'one' },
    { id: 'flag-a2', type: 'arrow', from: 'flag-cloud', to: 'flag-both', label: 'how', dash: 'dashed' },
    { id: 'flag-a3', type: 'arrow', from: 'flag-cloud', to: 'flag-soft', label: 'note', line: 'orthogonal' },
    { id: 'flag-a4', type: 'arrow', from: 'flag-cloud', to: 'flag-left', ends: 'both' },
    { id: 'flag-cap', type: 'text', x: 1600, y: 2190, w: 960, h: 46, size: 15, text: 'Flags are shapes, not stickers: connect them with arrow ends, turn either way, and use the Mind map Thought as the cloud they hang from.' },

    // --------------------------------------------------- layer notes (hidden)
    { id: 't-trace', type: 'text', layer: 'tracing', x: 1600, y: 2260, w: 420, h: 28, size: 17, text: 'on tracing paper — switch the sheet on' },
    { id: 'trace-mark', type: 'stroke', layer: 'tracing', kind: 'pen', width: 2.5, opacity: 0.9, color: '#b23a2f', points: [[1602, 1878], [1680, 1858], [1760, 1882], [1840, 1858]] },
    { id: 'film-note', type: 'note', layer: 'film', x: 1900, y: 2260, w: 210, h: 90, color: 'peach', rot: -2, boxId: null, text: 'On the clear film — hidden until switched on.' },
    { id: 'layers-cap', type: 'text', x: 40, y: 2330, w: 1500, h: 26, size: 14, text: 'Tracing paper and clear film are real sheets in the bottom bar: switch them on to see the marks stored on them.' },

    { id: 'footer', type: 'text', x: 40, y: 2400, w: 2200, h: 26, size: 15, text: 'Fit lands near 30% on a laptop; zoom in, or use the Fit button after moving things. Everything here edits like any other board.' },
  ],
};

const clone = (value) => JSON.parse(JSON.stringify(value));

// A fresh copy with new item ids, so a loaded sample never collides with a
// board that already carries the same ids.
export function sampleBoard() {
  const board = clone(BOARD);
  const map = new Map();
  for (const it of board.items) {
    map.set(it.id, `${it.id}-${Math.random().toString(36).slice(2, 7)}`);
  }
  for (const it of board.items) {
    it.id = map.get(it.id);
    if (it.boxId && map.has(it.boxId)) it.boxId = map.get(it.boxId);
    if (it.from && map.has(it.from)) it.from = map.get(it.from);
    if (it.to && map.has(it.to)) it.to = map.get(it.to);
    if (it.type === 'trace' && it.of && map.has(it.of.item)) it.of.item = map.get(it.of.item);
  }
  return board;
}

export const SAMPLE_NAME = BOARD.name;
