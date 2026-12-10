// One zoom range for the whole app.
//
// The wheel, the pinch, the zoom buttons, the view command, a stored board and
// a new board all read this range, so they can never disagree.

// 2% is low enough to fit a big map on a small screen; 800% is the top.
export const ZOOM_MIN = 0.02;
export const ZOOM_MAX = 8;

// A scale from any source, inside the one range. A bad value gives the fallback.
export function clampZoom(value, fallback = 1) {
  const n = Number(value);
  const base = Number.isFinite(n) && n > 0 ? n : fallback;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, base));
}
