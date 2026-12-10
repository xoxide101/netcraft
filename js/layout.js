// The overall map: one card for each board.
//
// A board card is a normal board object with `boardRef` set to the id of
// another board. The card is a placement: you can move and resize it on the
// overall map. The objects inside the other board stay on that board, so a
// change to a device happens in one place only.
//
// This file is pure. It reads a board's items and returns numbers, words and
// small drawing coordinates. A Node test calls the same code as the browser.

export const CARD_W = 360;
export const CARD_H = 250;
export const CARD_GX = 40;
export const CARD_GY = 58;
export const COLS = 3;

// The primary boards are kept by board id in the NetCraft layer, not by name:
// Room 1 and Rack room 1 stay even when renamed. The master layout holds a
// card for each board. A person can make more layout boards; one is the master.
export const MASTER_NAME = 'Overall map';

// A board has a role: what it is for. A primary board keeps its role, so a
// rename does not make a new board. Room and Rack hold devices. A layout
// holds board cards.
export const ROLES = ['room', 'rack', 'layout'];
export function cleanRole(v) {
  const role = String(v == null ? '' : v).trim().toLowerCase();
  return ROLES.includes(role) ? role : '';
}
export function roleWords(role) {
  const one = cleanRole(role);
  return one === 'room' ? 'Room' : one === 'rack' ? 'Rack' : one === 'layout' ? 'Layout' : 'Board';
}
export function guessRole(board, items = []) {
  if ((Array.isArray(items) ? items : []).some(isBoardCard)) return 'layout';
  if (/rack/i.test(String((board && board.name) || ''))) return 'rack';
  return 'room';
}

// Does a board belong in the current filter? The window and the cards use the
// same rule, so the list and the map cannot disagree.
export function matchesFilter(s, filter) {
  if (filter === 'trouble') return Boolean(s && (s.tone === 'bad' || s.tone === 'warn'));
  if (filter === 'gaps') return Boolean(s && s.gaps > 0);
  return true;
}

// The path through the layers: System, the room and the rack. Only the primary
// pair has a known place in the path; another board shows its own name. Each
// step has an id when a press can open it, and `current` for the board in view.
export function layerPath(opts = {}) {
  const here = String(opts.here || '');
  const master = String(opts.master || '');
  const room = String(opts.room || '');
  const rack = String(opts.rack || '');
  const names = opts.names && typeof opts.names === 'object' ? opts.names : {};
  const nameOf = (id) => String(names[id] || 'Board');
  const steps = [{ label: 'System', id: master, current: here === master }];
  if (here === master) {
    if (room) steps.push({ label: nameOf(room), id: room, current: false });
    if (rack) steps.push({ label: nameOf(rack), id: rack, current: false });
  } else if (here && (here === room || here === rack)) {
    if (room) steps.push({ label: nameOf(room), id: room, current: here === room });
    if (rack) steps.push({ label: nameOf(rack), id: rack, current: here === rack });
  } else {
    steps.push({ label: String(opts.hereName || 'This board'), id: '', current: true });
  }
  return steps;
}

// The master is the stored board when it still exists. With no stored id, a
// board named Overall map takes the place. With neither, there is no master.
export function masterBoardId(boards, storedId) {
  const list = (Array.isArray(boards) ? boards : []).filter((b) => b && b.id);
  if (storedId && list.some((b) => b.id === storedId)) return String(storedId);
  const named = list.find((b) => String((b && b.name) || '').trim().toLowerCase() === MASTER_NAME.toLowerCase());
  return named ? named.id : '';
}

// The boards that have no card on the master. The master is left out of its
// own card list, so the master never holds a card for itself.
export function missingCards(masterId, boards, cards) {
  const have = new Set((Array.isArray(cards) ? cards : [])
    .filter((c) => c && c.boardRef)
    .map((c) => c.boardRef));
  return (Array.isArray(boards) ? boards : [])
    .filter((b) => b && b.id && b.id !== masterId && !have.has(b.id));
}

const isNum = (v) => Number.isFinite(Number(v));
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// A box that stands for another board, not for a device.
export function isBoardCard(it) {
  return Boolean(it && it.type === 'box' && typeof it.boardRef === 'string' && it.boardRef);
}

// The tone of one device tile, from the facts the tile carries. A tile in
// maintenance is its own tone, so it does not read as a fault.
function toneOf(it) {
  if (!it || typeof it.device !== 'string' || !it.device) return 'plain';
  if (it.maint) return 'maint';
  const f = it.facts || {};
  if (f.alive === false || f.state === 'down') return 'down';
  return 'up';
}

// Everything the overall map says about one board.
// `opts.pulseAt` is the time of the last pulse on that board, in ms.
export function summarizeBoard(board, opts = {}) {
  const items = Array.isArray(board && board.items) ? board.items.filter((it) => it && typeof it === 'object') : [];
  const boxes = items.filter((it) => it.type === 'box');
  const cards = boxes.filter(isBoardCard).length;
  const devices = boxes.filter((it) => typeof it.device === 'string' && it.device);
  const byId = new Map(boxes.map((it) => [it.id, it]));

  let maint = 0;
  let checksBad = 0;
  let openPorts = 0;
  let downSince = 0;
  let lastSeen = 0;
  const down = new Set();
  const portsOf = new Map();
  const toMs = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n < 1e12 ? Math.round(n * 1000) : Math.round(n);
  };

  for (const it of devices) {
    const f = it.facts || {};
    const seen = toMs(f.last);
    if (seen > lastSeen) lastSeen = seen;
    if (it.maint) maint += 1;
    else if (f.alive === false || f.state === 'down') {
      down.add(it.id);
      const at = toMs(f.since);
      if (at && (!downSince || at < downSince)) downSince = at;
    }
    const checks = it.checks && typeof it.checks === 'object' ? Object.values(it.checks) : [];
    if (checks.some((c) => c && c.ok === false)) checksBad += 1;
    // A device with no port list is unknown, not empty. An empty list from a
    // scan is a fact: the scan saw no open port.
    if (Array.isArray(f.ports)) {
      const ports = f.ports.map(Number).filter((p) => p > 0);
      openPorts += ports.length;
      portsOf.set(it.id, ports);
    }
  }

  const arrows = items.filter((it) => it.type === 'arrow' && (it.from || it.to));
  const linked = new Set();
  const needPorts = new Set();
  let needs = 0;
  let needsRisk = 0;
  let linksDown = 0;
  let dangling = 0;

  for (const a of arrows) {
    const one = a.from ? byId.get(a.from) : null;
    const two = a.to ? byId.get(a.to) : null;
    if (a.from && !one) dangling += 1;
    if (a.to && !two) dangling += 1;
    if (one) linked.add(one.id);
    if (two) linked.add(two.id);
    if (two && down.has(two.id)) linksDown += 1;
    else if (one && down.has(one.id)) linksDown += 1;
    if (!a.dep) continue;
    needs += 1;
    const port = Number(a.port) || 0;
    if (port > 0) needPorts.add(port);
    // A need is at risk only when the serving tile has a port list. With no
    // list, the page does not know the truth, so it does not cry wolf.
    if (port > 0 && two && typeof two.device === 'string' && portsOf.has(two.id)) {
      if (!portsOf.get(two.id).includes(port)) needsRisk += 1;
    }
  }

  const noLink = devices.filter((it) => !linked.has(it.id)).length;
  const unusedPorts = [...portsOf.values()].flat().filter((p) => !needPorts.has(p)).length;
  const tone = down.size || needsRisk ? 'bad'
    : checksBad || linksDown || dangling || maint ? 'warn' : 'ok';

  return {
    id: String((board && board.id) || ''),
    name: String((board && board.name) || 'Board'),
    gaps: noLink + unusedPorts,
    downSince,
    lastSeen,
    pulseAt: Number.isFinite(Number(opts.pulseAt)) ? Number(opts.pulseAt) : 0,
    objects: items.length,
    cards,
    devices: devices.length,
    up: devices.length - down.size - maint,
    down: down.size,
    maint,
    checksBad,
    needs,
    needsRisk,
    links: arrows.length,
    linksDown,
    dangling,
    noLink,
    openPorts,
    unusedPorts,
    tone,
  };
}

// The first line of a card: what is on the board.
export function countWords(s) {
  if (!s) return 'No board';
  if (!s.devices) return s.cards ? count(s.cards, 'board card', 'board cards') : 'No device yet';
  const bits = [count(s.devices, 'device', 'devices')];
  if (s.down) bits.push(`${s.down} down`);
  if (s.maint) bits.push(`${s.maint} maint`);
  return bits.join(' · ');
}

// A short length of time: "2 h", "4 min", "under a min".
export function shortSpan(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 60000) return 'under a min';
  const min = Math.round(n / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} d`;
}

export function agoWords(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 60000) return 'just now';
  const min = Math.round(n / 60000);
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

// The time on a card: how long a fault has been there, and how fresh the last
// scan or pulse is. No time is better than a false time.
export function timeWords(s, now = Date.now()) {
  if (!s) return '';
  const at = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const bits = [];
  if (s.downSince && at > s.downSince) bits.push(`down for ${shortSpan(at - s.downSince)}`);
  if (s.pulseAt && at >= s.pulseAt) bits.push(`pulse ${agoWords(at - s.pulseAt)}`);
  else if (s.lastSeen && at >= s.lastSeen) bits.push(`scan ${agoWords(at - s.lastSeen)}`);
  return bits.join(' · ');
}

// The second line of a card: the one thing to look at, or all clear.
export function problemWords(s) {
  if (!s) return 'Board is gone';
  if (s.needsRisk) return `${count(s.needsRisk, 'need', 'needs')} at risk`;
  if (s.down) return `${count(s.down, 'device', 'devices')} down`;
  if (s.checksBad) return `${count(s.checksBad, 'device', 'devices')} with a bad check`;
  if (s.linksDown) return `${count(s.linksDown, 'link', 'links')} down`;
  if (s.dangling) return `${count(s.dangling, 'link end', 'link ends')} missing`;
  if (s.maint) return `${count(s.maint, 'device', 'devices')} in maintenance`;
  if (s.noLink) return `${count(s.noLink, 'device', 'devices')} with no link`;
  return 'All clear';
}

// Every line for the problems list. Info lines are real work, not faults.
export function problemList(s) {
  const rows = [];
  if (!s) return rows;
  if (s.down) rows.push({ tone: 'bad', text: count(s.down, 'device', 'devices') + ' down' });
  if (s.needsRisk) rows.push({ tone: 'bad', text: count(s.needsRisk, 'need', 'needs') + ' at risk: a named port is closed' });
  if (s.checksBad) rows.push({ tone: 'warn', text: count(s.checksBad, 'device', 'devices') + ' with a bad check' });
  if (s.linksDown) rows.push({ tone: 'warn', text: count(s.linksDown, 'link', 'links') + ' to a device that is down' });
  if (s.dangling) rows.push({ tone: 'warn', text: count(s.dangling, 'link end', 'link ends') + ' with no object' });
  if (s.maint) rows.push({ tone: 'info', text: count(s.maint, 'device', 'devices') + ' in maintenance' });
  if (s.noLink) rows.push({ tone: 'info', text: count(s.noLink, 'device', 'devices') + ' with no link' });
  if (s.unusedPorts) rows.push({ tone: 'info', text: count(s.unusedPorts, 'port', 'ports') + ' not in a need' });
  return rows;
}

export function worstTone(list) {
  const order = { ok: 0, info: 1, warn: 2, bad: 3 };
  let tone = 'ok';
  for (const s of Array.isArray(list) ? list : []) {
    if (s && (order[s.tone] || 0) > (order[tone] || 0)) tone = s.tone;
  }
  return tone;
}

// The places for the cards of boards that have none yet. The grid starts under
// the cards already on the map, three to a row. `skip` leaves out the overall
// map itself.
export function cardSlots(existing, boards, opts = {}) {
  const cols = Math.max(1, Number(opts.cols) || COLS);
  const w = Number(opts.w) || CARD_W;
  const h = Number(opts.h) || CARD_H;
  const gx = Number(opts.gx) || CARD_GX;
  const gy = Number(opts.gy) || CARD_GY;
  const x0 = Number.isFinite(Number(opts.x0)) ? Number(opts.x0) : 60;
  const list = Array.isArray(existing) ? existing.filter((c) => c && c.boardRef) : [];
  const has = new Set(list.map((c) => c.boardRef));
  const want = (Array.isArray(boards) ? boards : [])
    .filter((b) => b && b.id && b.id !== opts.skip && !has.has(b.id));
  let top = Number(opts.top);
  if (!Number.isFinite(top)) {
    top = list.length
      ? Math.max(...list.map((c) => (Number(c.y) || 0) + (Number(c.h) || h))) + gy
      : 60;
  }
  return want.map((b, i) => ({
    board: b,
    boardRef: b.id,
    x: Math.round(x0 + (i % cols) * (w + gx)),
    y: Math.round(top + Math.floor(i / cols) * (h + gy)),
    w,
    h,
  }));
}

// A small picture of a board from its own objects, in a box of w by h. It is
// the same idea as the host map: a shape for each object, a line for each
// link, and the state as the colour.
export function miniMap(items, opts = {}) {
  const w = Math.max(20, Number(opts.w) || 320);
  const h = Math.max(20, Number(opts.h) || 130);
  const pad = Math.max(0, Number(opts.pad) || 6);
  const boxes = (Array.isArray(items) ? items : [])
    .filter((it) => it && it.type === 'box' && !it.pin
      && isNum(it.x) && isNum(it.y) && isNum(it.w) && isNum(it.h)
      && Number(it.w) > 0 && Number(it.h) > 0)
    .slice(0, 240);
  if (!boxes.length) return { boxes: [], lines: [], empty: true };

  const minX = Math.min(...boxes.map((it) => Number(it.x)));
  const minY = Math.min(...boxes.map((it) => Number(it.y)));
  const maxX = Math.max(...boxes.map((it) => Number(it.x) + Number(it.w)));
  const maxY = Math.max(...boxes.map((it) => Number(it.y) + Number(it.h)));
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const scale = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh);
  const ox = pad + ((w - pad * 2) - bw * scale) / 2;
  const oy = pad + ((h - pad * 2) - bh * scale) / 2;
  const at = (x, y) => ({ x: ox + (x - minX) * scale, y: oy + (y - minY) * scale });

  const seen = new Map();
  const rects = boxes.map((it) => {
    const p = at(Number(it.x), Number(it.y));
    const rect = {
      x: round(p.x), y: round(p.y),
      w: round(Math.max(2, Number(it.w) * scale)),
      h: round(Math.max(2, Number(it.h) * scale)),
      tone: isBoardCard(it) ? 'card' : toneOf(it),
    };
    seen.set(it.id, rect);
    return rect;
  });

  const lines = [];
  for (const a of Array.isArray(items) ? items : []) {
    if (!a || a.type !== 'arrow' || !a.from || !a.to) continue;
    const one = seen.get(a.from);
    const two = seen.get(a.to);
    if (!one || !two) continue;
    lines.push({
      x1: round(one.x + one.w / 2), y1: round(one.y + one.h / 2),
      x2: round(two.x + two.w / 2), y2: round(two.y + two.h / 2),
      tone: one.tone === 'down' || two.tone === 'down' ? 'down' : 'line',
    });
  }
  return { boxes: rects, lines, empty: false, scale: round(scale * 100) / 100 };
}

function round(v) {
  return Math.round(Number(v) * 10) / 10;
}
