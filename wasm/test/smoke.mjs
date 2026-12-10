// Smoke test for the alpha WASM engine. Run: node wasm/test/smoke.mjs
import { readFileSync } from 'node:fs';
import { loadEngine } from '../dist/engine.js';

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log(`ok   ${name}`);
  else {
    failures += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const wasm = readFileSync(new URL('../dist/wbcraft_engine.wasm', import.meta.url));
const engine = await loadEngine(wasm);

const initial = engine.load({ id: 'b1', name: 'engine test', items: [] });
check('load empty board', initial.ok === true);

const info = engine.info();
check('info reports version 0.1.0-alpha.2', info.version === '0.1.0-alpha.2', JSON.stringify(info));
check('info counts nothing yet', info.items === 0);

const n1 = engine.add({ type: 'note', text: 'First', x: 10, y: 20 });
const n2 = engine.add({ type: 'note', text: 'Second', x: 400, y: 20, color: 'mint' });
check('add generates ids', Boolean(n1.id) && Boolean(n2.id) && n1.id !== n2.id, `${n1.id} ${n2.id}`);
check('note defaults width', n1.w === 190 && n1.h === 150, `${n1.w}x${n1.h}`);

const moved = engine.move(n1.id, 5, 7);
const afterMove = engine.state().items.find((i) => i.id === n1.id);
check('move adds deltas', moved.ok && afterMove.x === 15 && afterMove.y === 27, JSON.stringify(afterMove));

engine.resize(n1.id, 50, 50);
const afterResize = engine.state().items.find((i) => i.id === n1.id);
check('resize respects note minimums', afterResize.w === 110 && afterResize.h === 80, `${afterResize.w}x${afterResize.h}`);

const box = engine.add({ type: 'box', shape: 'decision', label: 'Clear?' });
check('box keeps a known shape', box.shape === 'decision');
const badBox = engine.add({ type: 'box', shape: 'not-a-shape' });
check('box drops an unknown shape', badBox.shape === undefined);

const arrow = engine.apply('add', {
  type: 'arrow',
  from: n1.id,
  to: n2.id,
  line: 'straight',
  ends: 'both',
  dash: 'dotted',
  width: 3.5,
}).item;
check('arrow normalises style', arrow.line === 'straight' && arrow.ends === 'both' && arrow.dash === 'dotted' && arrow.width === 3.5, JSON.stringify(arrow));

let rejected = false;
try {
  engine.add({ type: 'stroke', points: [[0, 0]] });
} catch (error) {
  rejected = /stroke\.points/.test(error.message);
}
check('stroke with one point rejected', rejected);

const trace = engine.apply('add', { type: 'trace', of: { board: 'b1', item: n1.id } }).item;
check('trace requires of.item', Boolean(trace && trace.of.item === n1.id));

const scene = engine.scene();
check('scene has the board', scene.board.items.length === 6, String(scene.board.items.length));
check('scene bounds cover items', scene.bounds && scene.bounds.w > 300 && scene.bounds.h > 100, JSON.stringify(scene.bounds));
check('scene renders one link', scene.links.length === 1, String(scene.links.length));
const link = scene.links[0];
check('link carries the arrow style', link.dashArray === '2 6' && link.width === 3.5 && link.line === 'straight', JSON.stringify(link));
check('both ends means two heads', (link.head.match(/M/g) || []).length === 2, link.head);
check('curved default would be a quadratic', engine.apply('geometry', { kind: 'arrow', x1: 0, y1: 0, x2: 100, y2: 0 }).curve.includes('Q'));

const edge = engine.apply('geometry', { kind: 'edge', item: { x: 0, y: 0, w: 100, h: 100, shape: 'decision' }, towardX: 1000, towardY: 50 });
check('diamond edge stops at its right vertex', edge.x === 100 && edge.y === 50, JSON.stringify(edge));

const rough = engine.apply('geometry', { kind: 'roughRect', x: 0, y: 0, w: 100, h: 60, seed: 'abc' });
check('rough rectangle returns points', Array.isArray(rough.points) && rough.points.length > 8, String(rough.points && rough.points.length));

const clip = engine.apply('geometry', { kind: 'paperClip', id: 'n1' });
check('paper clip is a polygon', typeof clip.clipPath === 'string' && clip.clipPath.startsWith('polygon('), clip.clipPath.slice(0, 30));

const removed = engine.remove(n1.id);
const remaining = engine.state().items;
check('rm cascades to the link', removed.removed === 2, String(removed.removed));
check('the trace stays', remaining.some((i) => i.type === 'trace'), JSON.stringify(remaining.map((i) => i.type)));

let unknown = false;
try {
  engine.apply('nope');
} catch (error) {
  unknown = /unknown command/.test(error.message);
}
check('unknown command is an error', unknown);

engine.apply('clear');
check('clear empties the board', engine.state().items.length === 0);

engine.load(JSON.stringify({ id: 'b2', items: [] }));
check('load accepts JSON text', engine.state().id === 'b2');

// Traces resolve in scene(): source item, live updates and missing sources.
engine.load({
  id: 'tb',
  items: [
    { id: 'n1', type: 'note', x: 40, y: 50, w: 180, h: 110, text: 'hello', color: 'yellow' },
    { id: 't1', type: 'trace', x: 300, y: 60, w: 200, h: 160, of: { board: 'tb', item: 'n1' } },
  ],
});
let sc = engine.scene();
let tr = sc.traces && sc.traces[0];
check('scene lists the trace', sc.traces.length === 1, JSON.stringify(sc.traces));
check('trace resolves its source', tr && !tr.missing && tr.source.text === 'hello', JSON.stringify(tr));
check('trace reports the source kind', tr && tr.kind === 'note', JSON.stringify(tr && tr.kind));
engine.apply('update', { id: 'n1', text: 'edited' });
tr = engine.scene().traces[0];
check('trace follows live edits', tr.source.text === 'edited', JSON.stringify(tr.source.text));
engine.apply('rm', { ids: ['n1'] });
tr = engine.scene().traces[0];
check('removed source is missing', tr.missing === true && tr.source === null, JSON.stringify(tr));
engine.load({
  id: 'tb',
  items: [
    { id: 't2', type: 'trace', x: 0, y: 0, of: { board: 'other', item: 'n9' } },
    { id: 't3', type: 'trace', x: 0, y: 300, of: { board: 'tb', item: 'gone' } },
  ],
});
sc = engine.scene();
check('cross-board and unknown sources are missing', sc.traces.every((t) => t.missing && t.source === null), JSON.stringify(sc.traces));

console.log(failures ? `\n${failures} failure(s)` : '\nall engine checks passed');
process.exit(failures ? 1 : 0);
