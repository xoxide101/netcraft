// Hand-drawn geometry, from wasm when it is there.
//
// The app imports this instead of sketch.js. Without an attached engine every
// call goes straight to the JS kit; with one (open the page with ?engine=wasm)
// rough rects, paper clips, arrow curves and tilts come from Rust. Any error
// falls back per call, so a broken engine cannot stop the board rendering.

import * as js from './sketch.js';

let engine = null;

export function attachWasmEngine(next) {
  engine = next || null;
  document.documentElement.dataset.geometry = engine ? 'wasm' : 'js';
  return Boolean(engine);
}

export const wasmGeometry = () => Boolean(engine);

function fromWasm(kind, args) {
  if (!engine) return null;
  try {
    const out = engine.apply('geometry', { kind, ...args });
    return out && typeof out === 'object' ? out : null;
  } catch (error) {
    console.warn(`wbcraft: wasm ${kind} geometry failed, using JS`, error);
    return null;
  }
}

export const round1 = js.round1;
export const pointsPath = js.pointsPath;

export function tiltOf(item) {
  const out = fromWasm('tilt', { item });
  return out && Number.isFinite(out.tilt) ? out.tilt : js.tiltOf(item);
}

export function paperClip(id) {
  const out = fromWasm('paperClip', { id });
  return out && typeof out.clipPath === 'string' ? out.clipPath : js.paperClip(id);
}

export function roughRectPoints(x, y, w, h, seedText, step = 30) {
  const out = fromWasm('roughRect', { x, y, w, h, seed: seedText, step });
  return out && Array.isArray(out.points) ? out.points : js.roughRectPoints(x, y, w, h, seedText, step);
}

export function arrowSketch(p1, p2, id) {
  const out = fromWasm('arrow', { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, id });
  if (out && typeof out.curve === 'string' && typeof out.head === 'string') return out;
  return js.arrowSketch(p1, p2, id);
}
