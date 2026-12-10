// The six checks of a device, as requests to the probe and as words for the
// card. No DOM and no fetch in this file: a Node test calls it with a sample
// answer, and the browser calls the same code with the real one.
//
// A check is: ping (ICMP), http (2xx / 3xx), https (TLS endpoint), ssh (the
// TCP/22 banner), tcp (a custom port) and prom (scrape /metrics).

export const CHECK_KINDS = [
  ['ping', 'Ping', 'ICMP reachability'],
  ['http', 'HTTP', 'a 2xx or 3xx answer'],
  ['https', 'HTTPS', 'the TLS endpoint and its certificate'],
  ['ssh', 'SSH', 'the TCP/22 banner'],
  ['tcp', 'TCP', 'a custom port'],
  ['prom', 'Prometheus', 'scrape /metrics'],
];

export const KIND_IDS = CHECK_KINDS.map(([id]) => id);

const enc = (v) => encodeURIComponent(String(v == null ? '' : v));

// A host and a port from "10.0.0.5:22" or "10.0.0.5".
export function splitHostPort(text, fallback = 22) {
  const s = String(text || '').trim();
  const m = /^\[?([^\]]+?)\]?(?::(\d{1,5}))?$/.exec(s);
  const port = m && m[2] ? Number(m[2]) : Number(fallback);
  return { host: (m ? m[1] : s), port: port > 0 && port < 65536 ? port : fallback };
}

// The default targets of a device: its address, its open ports, and the usual
// service ports when the scan named none.
export function defaultTargets(device) {
  const ip = String((device && device.ip) || '');
  const ports = Array.isArray(device && device.ports) ? device.ports.map(Number).filter(Boolean) : [];
  const tcpPort = ports.includes(22) ? 22 : (ports[0] || 22);
  const httpsPort = ports.includes(443) ? 443 : 443;
  return {
    ping: ip,
    http: `http://${ip}/`,
    https: `https://${ip}${httpsPort === 443 ? '' : `:${httpsPort}`}/`,
    ssh: `${ip}:22`,
    tcp: String(tcpPort),
    prom: `http://${ip}:9100/metrics`,
  };
}

// One request to the probe. Returns null for a kind it does not know.
export function checkPath(kind, target, deviceIp = '') {
  const ip = deviceIp || String(target || '').split(':')[0];
  switch (kind) {
    case 'ping':
      return `/ping?host=${enc(ip)}&count=2`;
    case 'http':
      return `/http?url=${enc(target || `http://${ip}/`)}`;
    case 'https': {
      const { host, port } = splitHostPort(String(target || ip).replace(/^https?:\/\//, '').split('/')[0], 443);
      return `/tls?host=${enc(host)}&port=${port}`;
    }
    case 'ssh': {
      const { host, port } = splitHostPort(target || `${ip}:22`, 22);
      return `/ssh?host=${enc(host)}&port=${port}`;
    }
    case 'tcp': {
      const { host, port } = splitHostPort(`${ip}:${String(target || 22).replace(/^\D+/, '')}`, 22);
      return `/tcp?host=${enc(host)}&port=${port}`;
    }
    case 'prom':
      return `/prom?url=${enc(target || `http://${ip}:9100/metrics`)}`;
    default:
      return null;
  }
}

const kb = (n) => {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} kB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
};

export function checkText(kind, j) {
  const r = j && typeof j === 'object' ? j : {};
  const no = (text) => ({ ok: false, text });
  if (r.error && r.ok === false) return no(String(r.error));
  switch (kind) {
    case 'ping': {
      if (!r.ok) return no(r.error || 'no answer');
      const sent = Number(r.sent) || 0;
      const recv = Number(r.recv) || 0;
      return { ok: recv > 0, text: `${recv} of ${sent || '?'} answered · loss ${r.loss == null ? '?' : r.loss}%${r.avgMs != null ? ` · ${r.avgMs} ms` : ''}` };
    }
    case 'http': {
      if (!r.ok) return no(r.error || 'no answer');
      const code = Number(r.status) || 0;
      const good = code >= 200 && code < 400;
      return { ok: good, text: `HTTP ${code}${r.ms != null ? ` · ${r.ms} ms` : ''}${r.bytes != null ? ` · ${kb(r.bytes)}` : ''}${r.type ? ` · ${String(r.type).split(';')[0]}` : ''}` };
    }
    case 'https': {
      if (!r.ok) return no(r.error || 'no answer');
      const days = r.daysLeft == null ? null : Number(r.daysLeft);
      const good = (days == null || days >= 0) && r.authorized !== false;
      const bits = [r.protocol || 'TLS', days == null ? '' : `${days} day${days === 1 ? '' : 's'} left`,
        r.authorized === false ? 'certificate not trusted' : '', r.subject || ''].filter(Boolean);
      return { ok: good, text: bits.join(' · ') };
    }
    case 'ssh': {
      if (!r.ok) return no(r.error || 'no answer');
      const banner = String(r.banner || '').trim();
      return { ok: Boolean(banner), text: banner || 'connected, but no banner in time' };
    }
    case 'tcp': {
      if (!r.ok) return no(r.error || 'no answer');
      return { ok: Boolean(r.open), text: r.open ? `port ${r.port} open · ${r.ms} ms` : `port ${r.port} closed (${r.error || 'no answer'})` };
    }
    case 'prom': {
      if (!r.ok) return no(r.error || 'no answer');
      const metrics = Number(r.metrics) || 0;
      return { ok: r.prom !== false, text: `HTTP ${r.status}${metrics ? ` · ${metrics} metric${metrics === 1 ? '' : 's'}` : ' · no metric lines'}${r.ms != null ? ` · ${r.ms} ms` : ''}` };
    }
    default:
      return no('unknown check');
  }
}

// The latest result of each check, as the card stores it.
export function cleanChecks(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const id of KIND_IDS) {
    const v = raw[id];
    if (!v || typeof v !== 'object') continue;
    out[id] = { ok: Boolean(v.ok), text: String(v.text || '').slice(0, 120), at: Number(v.at) || 0 };
  }
  return out;
}

export function checksSummary(checks) {
  const list = KIND_IDS.map((id) => (checks || {})[id]).filter(Boolean);
  if (!list.length) return 'no check yet';
  const pass = list.filter((c) => c.ok).length;
  return `${pass} of ${list.length} pass`;
}
