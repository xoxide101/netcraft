// Turn the conversations of a capture file into the rows an import can take.
// No DOM and no wasm in this file: the browser worker and the Node tool both
// use it, and a plain Node test can call it with made-up conversations.
//
// A conversation is one entry of Wireshark's "conv" tap:
//   { saddr, daddr, sport, dport, txf, txb, rxf, rxb, filter }
// The tap also says its protocol ("ip", "tcp", "udp").

const PRIVATE = (ip) => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip || ''));
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 127;
};

// A port that tells a service from a client port. Ephemeral ports are not
// facts about a device, so they are left out.
const SERVICE_PORTS = new Set([20, 21, 22, 23, 25, 53, 67, 68, 69, 80, 88, 110, 111, 123, 135, 137, 138, 139,
  143, 161, 162, 179, 389, 443, 445, 464, 514, 515, 548, 554, 587, 631, 636, 873, 990, 993, 995, 1080, 1194,
  1433, 1521, 1701, 1723, 1883, 1900, 2049, 2082, 2083, 2181, 2375, 2376, 3128, 3260, 3306, 3389, 3478, 3632,
  4000, 4505, 4506, 5000, 5060, 5222, 5353, 5432, 5555, 5601, 5672, 5900, 5985, 5986, 6379, 6443, 7001, 8000,
  8008, 8080, 8081, 8086, 8123, 8443, 8880, 8883, 9000, 9090, 9100, 9200, 9300, 9443, 9987, 10000, 11211,
  15672, 27017, 32400, 51820, 62078]);

const isServicePort = (n) => {
  const p = Number(n);
  return SERVICE_PORTS.has(p) || (p >= 1 && p <= 1023);
};

const mb = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} kB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

/**
 * Group the conversations by address.
 * @param {Array<{saddr:string,daddr:string,sport?:string,dport?:string,txf?:number,txb?:number,rxf?:number,rxb?:number,proto?:string}>} convs
 * @param {object} summary  the load summary (packet_count, file_length, start_time, stop_time)
 * @param {{limit?:number}} [opts]
 */
export function captureRows(convs, summary = {}, opts = {}) {
  const limit = Math.max(1, Math.min(5000, Number(opts.limit) || 400));
  const byIp = new Map();
  const pairs = new Map();
  const note = (ip) => {
    const key = String(ip || '');
    if (!key) return null;
    if (!byIp.has(key)) byIp.set(key, { ip: key, ports: new Set(), protos: new Map(), bytes: 0, packets: 0 });
    return byIp.get(key);
  };
  for (const c of Array.isArray(convs) ? convs : []) {
    const s = String(c.saddr || '');
    const d = String(c.daddr || '');
    if (!s && !d) continue;
    const proto = String(c.proto || 'ip').toLowerCase();
    const sport = Number(c.sport) || 0;
    const dport = Number(c.dport) || 0;
    const txb = Number(c.txb) || Number(c.tx_bytes_total) || 0;
    const rxb = Number(c.rxb) || Number(c.rx_bytes_total) || 0;
    const txf = Number(c.txf) || Number(c.tx_frames_total) || 0;
    const rxf = Number(c.rxf) || Number(c.rx_frames_total) || 0;
    // Each end keeps its own port: the server keeps 80, the client keeps its
    // ephemeral port, which a service test drops.
    for (const [ip, other, port, bytes, frames] of [[s, d, sport, txb, txf], [d, s, dport, rxb, rxf]]) {
      const row = note(ip);
      if (!row) continue;
      if (isServicePort(port) && other) row.ports.add(port);
      row.bytes += bytes;
      row.packets += frames;
      row.protos.set(proto, (row.protos.get(proto) || 0) + frames);
    }
    // A pair is worth a link when it carried more than a greeting.
    if (s && d) {
      const servicePort = isServicePort(dport) ? dport : isServicePort(sport) ? sport : dport || sport;
      const key = [s, d].sort().join('|') + `|${servicePort}`;
      const port = servicePort;
      const one = pairs.get(key) || { a: s, b: d, port, protos: new Set(), bytes: 0, packets: 0 };
      one.bytes += txb + rxb;
      one.packets += txf + rxf;
      one.protos.add(proto);
      if (!one.port && port) one.port = port;
      pairs.set(key, one);
    }
  }
  const rows = [...byIp.values()]
    .map((r) => ({
      ip: r.ip,
      ports: [...r.ports].sort((a, b) => a - b),
      protos: [...r.protos.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p),
      bytes: r.bytes,
      packets: r.packets,
      private: PRIVATE(r.ip),
    }))
    .filter((r) => r.packets > 0 || r.ports.length)
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, limit);
  const links = [...pairs.values()]
    .map((p) => ({ ...p, protos: [...p.protos] }))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, Math.min(limit, 120));
  const packets = Number(summary.packet_count) || nodesPackets(convs);
  return {
    rows,
    links,
    packets,
    bytes: Number(summary.file_length) || 0,
    line: `${rows.length} address${rows.length === 1 ? '' : 'es'} from ${packets} packet${packets === 1 ? '' : 's'}`,
  };
}

function nodesPackets(convs) {
  return (Array.isArray(convs) ? convs : [])
    .reduce((n, c) => n + (Number(c.txf) || 0) + (Number(c.rxf) || 0), 0) / 2;
}

/** The rows as CSV for the Import window: an address, its service ports, a note. */
export function captureCsv(built) {
  const lines = ['IP,Ports,Comment'];
  for (const r of built.rows || []) {
    if (!r.ports.length) continue;
    const proto = r.protos.slice(0, 3).join(' ');
    const comment = `capture: ${mb(r.bytes)}, ${r.packets} frames${proto ? `, ${proto}` : ''}`;
    lines.push([r.ip, r.ports.join(' '), comment].map((v) => {
      const s = String(v);
      return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(','));
  }
  return lines.join('\n');
}

/** The links as text for the window: who talked to whom, and how much. */
export function linkLines(built, limit = 8) {
  return (built.links || []).slice(0, limit).map((l) =>
    `${l.a} → ${l.b}${l.port ? ` :${l.port}` : ''} · ${mb(l.bytes)}${l.protos.length ? ` · ${l.protos.join('/')}` : ''}`);
}
