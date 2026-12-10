import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { BoardIndex } from '../js/core/index.js';
import { DeltaHistory, captureState, applyDelta } from '../js/core/history.js';
import {
  shapePorts, portPoint, nearestPort, nearestLinkPort, bestPortPair, routeOrthogonal, computeSnapGuides, itemRect,
} from '../js/core/geometry.js';
import { SHAPE_PACKS, ALL_SHAPES, visioFlowPath } from '../js/core/shapes.js';
import { alignItems, distributeItems, matchSize } from '../js/core/arrange.js';

// Build a realistic 500-shape + 600-connector Visio-scale diagram
function makeLargeBoard(nShapes = 500, nLinks = 600) {
  const items = [];
  for (let i = 0; i < nShapes; i++) {
    items.push({
      id: `s${i}`,
      type: 'box',
      shape: i % 3 === 0 ? 'decision' : 'process',
      x: (i % 25) * 180,
      y: Math.floor(i / 25) * 120,
      w: 140,
      h: 70,
      label: `Step ${i}`,
      color: 'blue',
    });
  }
  for (let i = 0; i < nLinks; i++) {
    const a = i % nShapes;
    const b = (i + 1 + (i % 7)) % nShapes;
    items.push({
      id: `l${i}`,
      type: 'arrow',
      from: `s${a}`,
      to: `s${b}`,
      line: 'orthogonal',
    });
  }
  return { id: 'b1', name: 'Stress Board', items };
}

// 1. Correctness tests for BoardIndex
{
  const b = makeLargeBoard(100, 150);
  const idx = new BoardIndex();
  assert.equal(idx.get(b, 's42').label, 'Step 42');
  assert.equal(idx.get(b, 'missing'), undefined);

  const attached = idx.linksFor(b, ['s0']);
  const expected = b.items.filter((it) => it.type === 'arrow' && (it.from === 's0' || it.to === 's0'));
  assert.equal(attached.size, expected.length, 'adjacency links match linear scan');

  const newArrow = { id: 'l_new', type: 'arrow', from: 's0', to: 's5', line: 'orthogonal' };
  b.items.push(newArrow);
  idx.onAdd(b, newArrow);
  assert.equal(idx.linksFor(b, ['s0']).size, expected.length + 1, 'incremental onAdd updates adjacency');
  console.log('ok   BoardIndex O(1) lookup & adjacency');
}

// 2. Correctness tests for DeltaHistory
{
  const b = makeLargeBoard(50, 40);
  const hist = new DeltaHistory(80);
  const getB = () => b;

  // Edit 1: move s10
  hist.push(b.id, captureState(b.items));
  b.items[10].x += 120;
  b.items[10].y += 45;
  hist.finalize(getB);

  // Edit 2: add a new shape and delete s5
  hist.push(b.id, captureState(b.items));
  b.items.splice(5, 1);
  b.items.push({ id: 's_extra', type: 'box', x: 10, y: 20, w: 100, h: 50, label: 'New' });
  hist.finalize(getB);

  assert.equal(hist.canUndo, true);
  assert.equal(hist.canRedo, false);

  // Undo Edit 2
  const e2 = hist.popUndo(getB);
  const r2 = applyDelta(b.items, e2.delta, 'undo');
  b.items = r2.items;
  assert.equal(r2.affected.size, 2, 'only 2 items affected on undo of add+delete');
  assert.ok(b.items.some((x) => x.id === 's5'), 'deleted s5 restored');
  assert.ok(!b.items.some((x) => x.id === 's_extra'), 'added s_extra removed');

  // Undo Edit 1
  const e1 = hist.popUndo(getB);
  const r1 = applyDelta(b.items, e1.delta, 'undo');
  b.items = r1.items;
  assert.equal(r1.affected.size, 1, 'only 1 item affected on undo of move');
  assert.equal(b.items.find((x) => x.id === 's10').x, (10 % 25) * 180);

  // Redo Edit 1
  const re1 = hist.popRedo(getB);
  const rr1 = applyDelta(b.items, re1.delta, 'redo');
  b.items = rr1.items;
  assert.equal(b.items.find((x) => x.id === 's10').x, (10 % 25) * 180 + 120);
  console.log('ok   DeltaHistory undo/redo & minimal affected DOM set');
}

// 2b. Correctness tests for Visio Geometry Core (ports, orthogonal router, alignment guides)
{
  const a = { id: 'a', type: 'box', shape: 'process', x: 0, y: 0, w: 120, h: 60 };
  const b = { id: 'b', type: 'box', shape: 'decision', x: 260, y: 120, w: 120, h: 60 };

  const portsA = shapePorts(a);
  assert.equal(portsA.length, 8, 'four sides and four corners');
  assert.deepEqual({ x: portPoint(a, 'e').x, y: portPoint(a, 'e').y }, { x: 120, y: 30 });
  assert.deepEqual({ x: portPoint(a, 'ne').x, y: portPoint(a, 'ne').y }, { x: 120, y: 0 });
  assert.equal(nearestPort(a, { x: 118, y: 28 }).id, 'e');

  // A square of the port table is a glue point of its own.
  const grid = { ...a, portGrid: '2x3', portAt: 'inside-bottom' };
  const cell = portPoint(grid, 'p:1');
  assert.ok(cell && cell.cell, 'port square gives a port point');
  assert.equal(portPoint(grid, 'p:6').id, 'p:6');
  assert.equal(portPoint(grid, 'p:7'), null, 'a square past the table is not a port');
  assert.equal(nearestLinkPort(grid, { x: cell.x, y: cell.y }).id, 'p:1');

  // Rotated 90 deg shape: East port rotates to bottom (60, 90)
  const rot = { id: 'r', type: 'box', x: 0, y: 0, w: 120, h: 60, angle: 90 };
  const pe = portPoint(rot, 'e');
  assert.ok(Math.abs(pe.x - 60) < 0.01 && Math.abs(pe.y - 90) < 0.01, 'rotated east port coordinates exact');

  // Best port pair picks E -> W for horizontal flow
  const pair = bestPortPair(a, b);
  assert.equal(pair.p1.id, 'e');
  assert.equal(pair.p2.id, 'w');

  // Every segment of orthogonal routes must be strictly horizontal or vertical
  const checkOrtho = (p1, p2, r1, r2, label) => {
    const mid = routeOrthogonal(p1, p2, r1, r2);
    const pts = [p1, ...mid, p2];
    for (let i = 1; i < pts.length; i++) {
      const dx = Math.abs(pts[i].x - pts[i - 1].x);
      const dy = Math.abs(pts[i].y - pts[i - 1].y);
      assert.ok(dx < 0.5 || dy < 0.5, `${label}: segment ${i} is orthogonal`);
    }
  };
  checkOrtho(pair.p1, pair.p2, itemRect(a), itemRect(b), 'Z-route');
  checkOrtho(portPoint(a, 'e'), portPoint(b, 'e'), itemRect(a), itemRect(b), 'C-route');
  checkOrtho(portPoint(a, 'e'), portPoint(b, 'n'), itemRect(a), itemRect(b), 'L-route');
  checkOrtho(portPoint(a, 'w'), portPoint(b, 'e'), itemRect(a), itemRect(b), 'Detour-route');

  // Obstacle avoidance: route between left & right boxes should detour around a blocking note in between
  const left = { id: 'l', type: 'box', x: 0, y: 100, w: 100, h: 60 };
  const right = { id: 'r', type: 'box', x: 400, y: 100, w: 100, h: 60 };
  const blocker = { x: 190, y: 80, w: 120, h: 100 };
  const avoided = routeOrthogonal(portPoint(left, 'e'), portPoint(right, 'w'), itemRect(left), itemRect(right), 22, [blocker]);
  const avoidPts = [portPoint(left, 'e'), ...avoided, portPoint(right, 'w')];
  assert.ok(avoided.some((pt) => pt.y < blocker.y || pt.y > blocker.y + blocker.h), 'orthogonal router detours around blocking note');
  for (let i = 1; i < avoidPts.length; i++) {
    assert.ok(Math.abs(avoidPts[i].x - avoidPts[i - 1].x) < 0.5 || Math.abs(avoidPts[i].y - avoidPts[i - 1].y) < 0.5, 'detour stays strictly orthogonal');
  }

  // Smart alignment guides snap moving shape's left edge to neighbor's left edge
  const origin = new Map([['a', { x: 0, y: 0, w: 120, h: 60 }]]);
  const snap = computeSnapGuides(['a'], origin, 257, 10, [a, b], () => 'base', 'base', 8);
  assert.equal(snap.snappedX, true, 'snaps X to neighbor left edge');
  assert.equal(snap.dx, 260, 'exact aligned delta X');
  assert.equal(snap.guides.length, 1, 'emits vertical alignment guide');
  console.log('ok   Visio Geometry Core (ports, rotation, orthogonal router, alignment guides)');
}

// 2c. Correctness tests for Visio Shape Packs & Arrange (Align/Distribute/Match Size)
{
  assert.ok(Object.keys(ALL_SHAPES).length >= 30, '30+ Visio shapes across packs');
  for (const pack of SHAPE_PACKS) {
    for (const [id] of pack.shapes) {
      const d = visioFlowPath(id, 120, 60);
      assert.ok(d && d.startsWith('M '), `shape ${id} generates valid SVG path`);
    }
  }
  const s1 = { x: 10, y: 20, w: 100, h: 50 };
  const s2 = { x: 80, y: 120, w: 140, h: 70 };
  const s3 = { x: 310, y: 60, w: 100, h: 50 };
  assert.equal(alignItems([s1, s2, s3], 'top'), true);
  assert.equal(s2.y, 20);
  assert.equal(s3.y, 20);
  assert.equal(distributeItems([s1, s2, s3], 'h'), true);
  const gap1 = s2.x - (s1.x + s1.w);
  const gap2 = s3.x - (s2.x + s2.w);
  assert.ok(Math.abs(gap1 - gap2) <= 1, 'distribute H makes equal gaps');
  assert.equal(matchSize([s1, s2, s3], 'both'), true);
  assert.equal(s2.w, 100);
  assert.equal(s2.h, 50);
  console.log('ok   Visio Shape Packs (31 shapes) & Arrange (Align, Distribute, Match Size)');
}

// 3. Real Performance Benchmarks (500 shapes + 600 connectors)
{
  const b = makeLargeBoard(500, 600);
  const idx = new BoardIndex();
  idx.get(b, 's0'); // warm index

  // Benchmark A: 10,000 itemById lookups
  const t0 = performance.now();
  let sumOld = 0;
  for (let i = 0; i < 10000; i++) {
    const it = b.items.find((x) => x.id === `s${i % 500}`);
    sumOld += it.x;
  }
  const oldLookupMs = performance.now() - t0;

  const t1 = performance.now();
  let sumNew = 0;
  for (let i = 0; i < 10000; i++) {
    const it = idx.get(b, `s${i % 500}`);
    sumNew += it.x;
  }
  const newLookupMs = performance.now() - t1;
  assert.equal(sumOld, sumNew);

  // Benchmark B: 1,000 drag frames moving 1 shape (connector refresh sweep)
  const moved = new Set(['s123']);
  const t2 = performance.now();
  let visitsOld = 0;
  for (let f = 0; f < 1000; f++) {
    for (const it of b.items) {
      if (it.type !== 'arrow') continue;
      const from = b.items.find((x) => x.id === it.from);
      const to = b.items.find((x) => x.id === it.to);
      if (from && to) visitsOld++;
    }
  }
  const oldDragMs = performance.now() - t2;

  const t3 = performance.now();
  let visitsNew = 0;
  for (let f = 0; f < 1000; f++) {
    for (const it of idx.linksFor(b, moved)) {
      const from = idx.get(b, it.from);
      const to = idx.get(b, it.to);
      if (from && to) visitsNew++;
    }
  }
  const newDragMs = performance.now() - t3;

  // Benchmark C: Undo memory footprint across 50 edits on 500-shape diagram
  let fullSnapBytes = 0;
  const hist = new DeltaHistory(80);
  const getB = () => b;
  for (let step = 0; step < 50; step++) {
    fullSnapBytes += JSON.stringify(b.items).length;
    hist.push(b.id, captureState(b.items));
    b.items[step % 500].x += 10;
    hist.finalize(getB);
  }
  const deltaBytes = JSON.stringify(hist.undoStack).length;

  console.log('\n--- FlowCraft Core Benchmark (500 shapes + 600 connectors) ---');
  console.log(`itemById (10,000 lookups):   ${oldLookupMs.toFixed(2)} ms  ->  ${newLookupMs.toFixed(2)} ms  (${(oldLookupMs / Math.max(0.01, newLookupMs)).toFixed(1)}x faster)`);
  console.log(`Drag link sweep (1k frames): ${oldDragMs.toFixed(2)} ms (${visitsOld} visits)  ->  ${newDragMs.toFixed(2)} ms (${visitsNew} visits)  (${(oldDragMs / Math.max(0.01, newDragMs)).toFixed(1)}x faster)`);
  console.log(`Undo RAM (50 edits):         ${(fullSnapBytes / 1024).toFixed(1)} KB  ->  ${(deltaBytes / 1024).toFixed(1)} KB  (${(fullSnapBytes / Math.max(1, deltaBytes)).toFixed(1)}x smaller)`);
}
