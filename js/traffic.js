// Prometheus traffic for the map, without a DOM.
//
// The default query reads the TZSP exporter:
//   tzsp_observed_bytes_total{from, from_type, to, to_type, protocol, listen_port}
// A counter is a total. A rate() query gives bytes a second, which is what a
// live map wants. The window lets a person write either.

export const DEFAULT_QUERY = 'sum by (from) (rate(tzsp_observed_bytes_total[5m]))';
export const TZSP_METRIC = 'tzsp_observed_bytes_total';

export function promUrl(base, query) {
  const b = String(base || '').trim().replace(/\/+$/, '');
  if (!b) return '';
  return `${b}/api/v1/query?query=${encodeURIComponent(String(query || ''))}`;
}

// Is this number a rate? A rate query is bytes a second; a counter is bytes.
export function perSecond(query) {
  return /\b(?:i?rate)\s*\(/.test(String(query || ''));
}

const pickWho = (metric) => {
  const m = metric || {};
  return m.from || m.instance || m.host || m.device || m.node || m.job
    || Object.values(m).find((v) => v) || 'series';
};

// A Prometheus answer to rows. A bad answer is an error, not an empty list.
export function parseTraffic(j) {
  if (!j || typeof j !== 'object') return { ok: false, error: 'no answer' };
  if (j.status === 'error') return { ok: false, error: String(j.error || 'the query failed') };
  const data = j.data || {};
  if (!Array.isArray(data.result)) return { ok: false, error: 'no series in the answer' };
  const rows = [];
  for (const s of data.result) {
    if (!s || typeof s !== 'object') continue;
    const raw = Array.isArray(s.value) ? s.value[1] : (s.values && s.values.length ? s.values[s.values.length - 1][1] : 0);
    const v = Number(raw);
    if (!Number.isFinite(v)) continue;
    const labels = s.metric && typeof s.metric === 'object' ? s.metric : {};
    rows.push({ who: String(pickWho(labels)), labels, value: v });
  }
  rows.sort((a, b) => b.value - a.value);
  return { ok: true, rows: rows.slice(0, 120), kind: data.resultType || 'vector' };
}

const UNITS = [[1e9, 'GB'], [1e6, 'MB'], [1e3, 'kB']];

export function bytesWord(v, perSec = false) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return perSec ? '0 B/s' : '0 B';
  let text;
  if (n >= 1e9) text = `${(n / 1e9).toFixed(2)} GB`;
  else if (n >= 1e6) text = `${(n / 1e6).toFixed(2)} MB`;
  else if (n >= 1e3) text = `${(n / 1e3).toFixed(1)} kB`;
  else text = `${Math.round(n)} B`;
  return perSec ? `${text}/s` : text;
}

// The address a series names, when it has one: "10.0.0.5:443" or "10.0.0.5".
export function addressOf(who) {
  const m = /^\[?([0-9a-f:.]+?)\]?(?::\d{1,5})?$/i.exec(String(who || '').trim());
  return m ? m[1] : '';
}

// The exporters a Prometheus scrapes, and their health. YMatrix names three
// jobs: matrixdb_exporter (:9273), node_exporter (:9100), gate_exporter (:9275).
export function parseTargets(j) {
  if (!j || typeof j !== 'object') return { ok: false, error: 'no answer' };
  if (j.status === 'error') return { ok: false, error: String(j.error || 'the target list failed') };
  const active = j.data && Array.isArray(j.data.activeTargets) ? j.data.activeTargets : null;
  if (!active) return { ok: false, error: 'no active target list in the answer' };
  const rows = [];
  for (const t of active) {
    if (!t || typeof t !== 'object') continue;
    const labels = t.labels && typeof t.labels === 'object' ? t.labels : {};
    const instance = String(labels.instance || labels.__address__ || t.scrapeUrl || '');
    rows.push({
      job: String(labels.job || '').slice(0, 60), instance, labels,
      health: t.health === 'up' ? 'up' : (t.health === 'down' ? 'down' : 'unknown'),
      error: String(t.lastError || '').slice(0, 160),
      ip: addressOf(instance),
    });
  }
  // A target that is down needs attention first.
  rows.sort((a, b) => (a.health === 'up' ? 1 : 0) - (b.health === 'up' ? 1 : 0)
    || a.job.localeCompare(b.job) || a.instance.localeCompare(b.instance));
  const up = rows.filter((r) => r.health === 'up').length;
  return { ok: true, rows, up, down: rows.filter((r) => r.health === 'down').length, unknown: rows.filter((r) => r.health === 'unknown').length };
}

// The tiles whose device address is the series address.
export function matchTiles(rows, tiles, deviceOf) {
  const byIp = new Map();
  for (const it of tiles || []) {
    const d = deviceOf(it);
    if (d && d.ip) byIp.set(String(d.ip), it);
  }
  return (rows || []).map((r) => ({ ...r, ip: addressOf(r.who), tile: byIp.get(addressOf(r.who)) || null }));
}
