// nmap discovery without a DOM, a socket or a dependency.
//
//   nmap -oX - -sT -T3 --top-ports 200 192.168.43.0/24
//
// The probe runs that command and the page reads the XML. This file turns the
// XML into hosts, guards the range, and keeps the devices that are not on the
// board yet.

const decode = (s) => String(s || '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&amp;/g, '&');

// One attribute from a tag, in any order and with one or two quotes.
function attr(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = re.exec(String(tag || ''));
  return m ? decode(m[1] !== undefined ? m[1] : m[2]) : '';
}

const one = (xml, name) => {
  const m = new RegExp(`<${name}\\b[^>]*>`, 'i').exec(xml);
  return m ? m[0] : '';
};

const normMac = (mac) => String(mac || '').toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 12);

// The hosts in an nmap XML answer. A port counts when its state is open.
export function parseNmapXml(xml) {
  const text = String(xml || '');
  if (!/<nmaprun\b/i.test(text)) return { ok: false, hosts: [], error: 'this is not an nmap XML answer' };
  const hosts = [];
  const hostRe = /<host\b[^>]*>([\s\S]*?)<\/host>/gi;
  let m;
  while ((m = hostRe.exec(text))) {
    const block = m[1];
    const statusTag = one(block, 'status');
    const status = (attr(statusTag, 'state') || 'unknown').toLowerCase();
    let ip = '';
    let mac = '';
    let vendor = '';
    const addrRe = /<address\b[^>]*>/gi;
    let a;
    while ((a = addrRe.exec(block))) {
      const type = (attr(a[0], 'addrtype') || '').toLowerCase();
      const addr = attr(a[0], 'addr');
      if ((type === 'ipv4' || type === 'ipv6') && !ip) ip = addr;
      if (type === 'mac' && !mac) { mac = addr; vendor = attr(a[0], 'vendor'); }
    }
    const hostnameTag = one(block, 'hostname');
    const hostname = attr(hostnameTag, 'name');
    const ports = [];
    const portRe = /<port\b([^>]*)>([\s\S]*?)<\/port>/gi;
    let p;
    while ((p = portRe.exec(block))) {
      const head = p[1];
      const body = p[2];
      const port = Number(attr(`<port ${head}>`, 'portid'));
      if (!Number.isInteger(port) || port < 1 || port > 65535) continue;
      const state = (attr(one(body, 'state'), 'state') || '').toLowerCase();
      if (state !== 'open' && state !== 'open|filtered') continue;
      const svc = one(body, 'service');
      ports.push({ port, service: attr(svc, 'name'), product: attr(svc, 'product') });
    }
    ports.sort((x, y) => x.port - y.port);
    const os = attr(one(block, 'osmatch'), 'name');
    hosts.push({ ip, hostname, mac, vendor, ports, status, os });
  }
  return { ok: true, hosts, error: '' };
}

// A private IPv4 address or CIDR, and nothing else. This is the guard before a
// sweep: the map is for a home or office LAN, not the public internet.
export function isPrivateRange(text) {
  const s = String(text || '').trim();
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/.exec(s);
  if (!m) return false;
  const octets = m.slice(1, 5).map(Number);
  if (octets.some((n) => n > 255)) return false;
  const prefix = m[5] === undefined ? 32 : Number(m[5]);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
  const ip = ((octets[0] * 16777216) + (octets[1] * 65536) + (octets[2] * 256) + octets[3]) >>> 0;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const net = (ip & mask) >>> 0;
  const inside = (base, bits) => {
    const bm = (0xffffffff << (32 - bits)) >>> 0;
    return (net & bm) === (base & bm);
  };
  return inside(0x0a000000, 8) || inside(0xac100000, 12)
    || inside(0xc0a80000, 16) || inside(0x7f000000, 8);
}

// A host is known when its MAC matches, or, when it has no MAC, its address
// matches. A MAC that changed is a new device to review, not a known one.
export function unknownHosts(hosts, known) {
  const macs = new Set();
  const ips = new Set();
  if (known instanceof Set) {
    for (const k of known) {
      const v = String(k || '').trim();
      if (/^mac:/i.test(v)) macs.add(normMac(v.slice(4)));
      else if (/^ip:/i.test(v)) ips.add(v.slice(3));
      else if (v) ips.add(v);
    }
  } else {
    for (const k of Array.isArray(known) ? known : []) {
      if (!k) continue;
      if (k.mac) macs.add(normMac(k.mac));
      if (k.ip) ips.add(String(k.ip));
    }
  }
  return (Array.isArray(hosts) ? hosts : []).filter((h) => {
    if (!h || h.status === 'down') return false;
    if (h.mac && macs.has(normMac(h.mac))) return false;
    if (h.ip && ips.has(String(h.ip))) return false;
    return true;
  });
}

// The name a reviewed device takes on the map.
export function candidateTitle(host) {
  const h = host || {};
  const name = String(h.hostname || '').trim();
  if (name) return name.slice(0, 60);
  const vendor = String(h.vendor || '').trim();
  if (vendor && h.ip) return `${vendor} ${h.ip}`.slice(0, 60);
  if (h.ip) return String(h.ip).slice(0, 60);
  return 'unknown';
}

export function portList(host) {
  return [...new Set(((host && host.ports) || []).map((p) => Number(p.port)).filter((n) => n > 0 && n < 65536))]
    .sort((a, b) => a - b);
}
