// A rack model with no DOM: U slots, widths on a 12-column face, and patches
// from port to port. The window draws it, and a Node test can call it.
//
//   u        the top U of a mount (48 at the top of a 48U rack, 1 at the foot)
//   h        height in U
//   width    full (12), half (6), third (4) or quarter (3) of the face
//   col      the left edge, 0 to 12 - width

export const RACK_SIZES = { 19: { u: 48, mm: 482.6 }, 10: { u: 12, mm: 254 } };
export const MOUNT_WIDTH = { full: 12, half: 6, third: 4, quarter: 3 };
export const WIDTH_NAMES = ['full', 'half', 'third', 'quarter'];
export const FACES = ['switch', 'patch', 'pdu', 'nas', 'server', 'router'];

export const clampInt = (v, lo, hi, d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};

export const mountSpan = (width) => MOUNT_WIDTH[width] || 12;

// The left edges a width can take, so a half sits left, middle or right.
export function slotCols(width) {
  const span = mountSpan(width);
  if (span >= 12) return [0];
  const mid = Math.round((12 - span) / 2);
  return [...new Set([0, mid, 12 - span])].sort((a, b) => a - b);
}

// Does a mount fit over the rows and columns it would take?
export function fits(mounts, m, uCount = 48) {
  const span = mountSpan(m.width);
  const col = clampInt(m.col, 0, 12 - span, 0);
  const top = clampInt(m.u, 1, uCount, uCount);
  const h = clampInt(m.h, 1, uCount, 1);
  if (top - h + 1 < 1) return false;
  for (const o of mounts) {
    if (!o || o.id === m.id) continue;
    const oTop = clampInt(o.u, 1, uCount, uCount);
    const oH = clampInt(o.h, 1, uCount, 1);
    const overlapU = top >= oTop - oH + 1 && oTop >= top - h + 1;
    if (!overlapU) continue;
    const oSpan = mountSpan(o.width);
    const oCol = clampInt(o.col, 0, 12 - oSpan, 0);
    if (col < oCol + oSpan && oCol < col + span) return false;
  }
  return true;
}

// The highest free spot for a new mount, from the top of the rack down. A small
// gap at the top is normal; a rack fills from the top.
export function autoSpot(mounts, { width = 'full', h = 1, uCount = 48 } = {}) {
  const span = mountSpan(width);
  const cols = slotCols(width);
  for (let u = uCount; u - (h - 1) >= 1; u -= 1) {
    for (const col of cols) {
      const m = { id: '__new', u, h, width, col };
      if (fits(mounts, m, uCount)) return { u, col };
    }
  }
  return null;
}

// A mount as the window stores it: numbers in range, a known width and face.
export function cleanMount(m, uCount = 48) {
  if (!m || !m.device) return null;
  const width = MOUNT_WIDTH[m.width] ? m.width : 'full';
  const span = mountSpan(width);
  const h = clampInt(m.h, 1, uCount, 1);
  const u = clampInt(m.u, h, uCount, uCount);
  const col = clampInt(m.col, 0, 12 - span, 0);
  const face = FACES.includes(m.face) ? m.face : 'server';
  return {
    id: String(m.id || ''), device: String(m.device), label: String(m.label || m.device).slice(0, 40),
    u, h, width, col, face: face,
  };
}

// Rows for the face: each mount with its left and width as a percentage.
export function rackRows(mounts, uCount = 48) {
  const list = (Array.isArray(mounts) ? mounts : []).map((m) => cleanMount(m, uCount)).filter(Boolean);
  return list.map((m) => ({
    mount: m,
    top: ((uCount - m.u) / uCount) * 100,
    height: (m.h / uCount) * 100,
    left: (m.col / 12) * 100,
    width: (mountSpan(m.width) / 12) * 100,
    uText: m.h === 1 ? `U${m.u}` : `U${m.u}-${m.u - m.h + 1}`,
  }));
}

export function cleanPatch(p, mounts) {
  if (!p || !p.from || !p.to || p.from === p.to) return null;
  const have = new Set((mounts || []).map((m) => m && m.id));
  if (!have.has(p.from) || !have.has(p.to)) return null;
  return {
    id: String(p.id || ''),
    from: String(p.from), to: String(p.to),
    fromPort: String(p.fromPort || '').slice(0, 24), toPort: String(p.toPort || '').slice(0, 24),
    medium: p.medium === 'fibre' ? 'fibre' : 'copper',
    label: String(p.label || '').slice(0, 40),
  };
}

export function cleanRack(raw, uCount = 48) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const u = clampInt(src.u, 1, 48, uCount || 48);
  const mounts = (Array.isArray(src.mounts) ? src.mounts : [])
    .map((m) => cleanMount(m, u)).filter(Boolean)
    .filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i);
  const patches = (Array.isArray(src.patches) ? src.patches : [])
    .map((p) => cleanPatch(p, mounts)).filter(Boolean);
  return {
    name: String(src.name || 'Rack 1').slice(0, 32),
    size: src.size === '10' ? '10' : '19',
    u,
    mounts,
    patches,
  };
}

// The next id that is not in use, so two mounts never share one.
export function nextId(prefix, used) {
  const have = new Set(used || []);
  let i = 1;
  while (have.has(`${prefix}${i}`)) i += 1;
  return `${prefix}${i}`;
}
