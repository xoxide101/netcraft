// The pulse: a small live reading of one device, and the words for it.
// An echo and a port test go through the probe. Nothing here writes to the
// board; the page shows the answer and the age. The last 100 answers are kept
// in this browser, with the board, so a reload keeps them.
//
// The words are pure functions, so the page and the tests agree.

// How old an answer is, in the shortest words a person reads well.
export function ageWords(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return 'never';
  if (n < 1500) return 'just now';
  const s = Math.round(n / 1000);
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

// The live line: how many devices answered in the last scan, and when the
// newest answer came. The list may be an array or the scan's device object.
export function liveSummary(devices, now = Date.now()) {
  const list = Array.isArray(devices) ? devices : Object.values(devices || {});
  let up = 0;
  let last = 0;
  for (const d of list) {
    if (!d || typeof d !== 'object') continue;
    if (d.alive) up += 1;
    const at = Number(d.last) || 0;
    if (at > last) last = at;
  }
  return {
    total: list.length,
    up,
    last,
    lastWords: last ? ageWords(now - last) : 'never',
  };
}

// The steps of one pulse: an echo, and the first open port when there is one.
// A device with no open port still gets the echo; that is the smallest sign of
// life a browser can ask for through the probe.
export function pulsePlan(device) {
  const ports = (Array.isArray(device && device.ports) ? device.ports : [])
    .map(Number)
    .filter((p) => Number.isInteger(p) && p > 0 && p <= 65535);
  const plan = [{ kind: 'ping' }];
  if (ports.length) plan.push({ kind: 'tcp', port: ports[0] });
  return plan;
}

// An echo answer, as a tone and a line.
export function pingAck(j) {
  if (!j || j.ok === false) {
    return { ok: false, tone: 'bad', text: (j && j.error) || 'no answer from the probe' };
  }
  const sent = Number(j.sent) || 0;
  const recv = Number(j.recv) || 0;
  if (!recv) return { ok: false, tone: 'bad', text: 'no echo answer' };
  const ms = j.avgMs != null && Number.isFinite(Number(j.avgMs)) ? ` · ${Math.round(Number(j.avgMs))} ms` : '';
  return { ok: true, tone: 'ok', text: `${recv} of ${sent || '?'} echoed${ms}` };
}

// A port answer. A closed port is a real answer, but not a live one.
export function tcpAck(j, port) {
  const p = Number(port) || 0;
  if (!j || j.ok === false) {
    return { ok: false, tone: 'bad', text: `port ${p}: ${(j && j.error) || 'no answer'}` };
  }
  if (j.open === true) {
    const ms = j.ms != null && Number.isFinite(Number(j.ms)) ? ` · ${Math.round(Number(j.ms))} ms` : '';
    return { ok: true, tone: 'ok', text: `port ${p} open${ms}` };
  }
  const why = j.error ? ` · ${j.error}` : '';
  return { ok: false, tone: 'bad', text: `port ${p} closed${why}` };
}

// One step and its answer, so the card does not have to know the two shapes.
export function ackFor(step, result) {
  return step && step.kind === 'ping' ? pingAck(result) : tcpAck(result, step && step.port);
}

// ------------------------------------------------------------- the pulse log
// The last 100 pulses, newest first. One entry is one device at one time: its
// tone, the rows of the answer, and the name and address it had then. The log
// is small on purpose: a pulse is a moment, not a history of the network.
export const MAX_PULSES = 100;

const TONES = new Set(['ok', 'warn', 'bad']);

// A stored entry, made safe. A bad entry is dropped, not repaired into a lie.
export function cleanPulse(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const at = Number(entry.at) || 0;
  const id = String(entry.id || '');
  if (!at || !id) return null;
  const rows = (Array.isArray(entry.rows) ? entry.rows : []).slice(0, 4).map((r) => ({
    label: String((r && r.label) || '').slice(0, 24),
    text: String((r && r.text) || '').slice(0, 120),
    tone: TONES.has(r && r.tone) ? r.tone : 'bad',
  }));
  const tone = TONES.has(entry.tone) ? entry.tone
    : rows.some((r) => r.tone === 'bad') ? 'bad' : 'ok';
  return {
    at,
    id,
    name: String(entry.name || '').slice(0, 60),
    ip: String(entry.ip || '').slice(0, 60),
    tone,
    rows,
  };
}

// Add one pulse at the front and keep the newest `max`.
export function addPulse(log, entry, max = MAX_PULSES) {
  const list = Array.isArray(log && log.items) ? log.items : [];
  const clean = cleanPulse(entry);
  const cap = Math.max(1, Number(max) || MAX_PULSES);
  if (!clean) return { items: list.slice(0, cap) };
  return { items: [clean, ...list].slice(0, cap) };
}

// How many pulses of each tone the log holds.
export function pulseCounts(log) {
  const items = Array.isArray(log && log.items) ? log.items : [];
  const out = { ok: 0, warn: 0, bad: 0, total: items.length };
  for (const e of items) if (e && out[e.tone] != null) out[e.tone] += 1;
  return out;
}

// The newest pulse of one device, or null.
export function lastPulseFor(log, id) {
  const items = Array.isArray(log && log.items) ? log.items : [];
  return items.find((e) => e && e.id === id) || null;
}
