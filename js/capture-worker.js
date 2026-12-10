// A capture file, read in a worker with Wiregasm (Wireshark in WebAssembly).
// The page stays quick while the 70 MB engine loads; the worker sends back the
// rows the Import window takes.
//
// This worker is a module, so it can use capture-core.js. The Wiregasm loader
// is a generated UMD script: it is fetched as text and turned into a factory
// here, because a UMD `var` in a module scope would not be visible.
import { captureRows, captureCsv, linkLines } from './capture-core.js';

const BASE = new URL('../assets/wiregasm/', self.location.href).href;
let engine = null;

function loadEngine() {
  if (engine) return engine;
  engine = (async () => {
    const res = await fetch(`${BASE}wiregasm.js`);
    if (!res.ok) throw new Error(`the Wiregasm loader is not here (${res.status}). Run: npm run fetch-wiregasm`);
    const src = await res.text();
    let factory;
    try {
      // The generated loader ends with a `var loadWiregasm = ...` and a UMD
      // export; in a function scope the var is local, so it is returned.
      factory = new Function(`${src}\n;return loadWiregasm;`)();
    } catch (err) {
      throw new Error(`the Wiregasm loader did not start (${err.message})`);
    }
    const mod = await factory({
      locateFile: (name) => `${BASE}${name}`,
      print: () => {},
      printErr: () => {},
      handleStatus: (type, message) => {
        if (type === 'status') self.postMessage({ type: 'status', text: String(message || '') });
      },
    });
    if (!mod.init()) throw new Error('Wireshark did not start');
    return mod;
  })();
  return engine;
}

function readConvs(mod, session) {
  const convs = [];
  const size = (v) => (v && typeof v.size === 'function' ? v.size() : 0);
  for (const tapName of ['conv:TCP', 'conv:UDP']) {
    const args = new mod.MapInput();
    args.set('tap0', tapName);
    let out;
    try {
      out = session.tap(args);
    } finally {
      if (args.delete) args.delete();
    }
    if (!out || out.error) continue;
    const taps = out.taps;
    for (let i = 0; i < size(taps); i += 1) {
      const tap = taps.get(i);
      const proto = String(tap.proto || '').toLowerCase();
      const list = tap.convs;
      for (let j = 0; j < size(list); j += 1) {
        const c = list.get(j);
        convs.push({
          saddr: c.saddr, daddr: c.daddr, sport: c.sport, dport: c.dport,
          txb: c.txb, rxb: c.rxb, txf: c.txf, rxf: c.rxf, proto,
        });
      }
      if (tap.delete) tap.delete();
    }
    if (out.delete) out.delete();
  }
  return convs;
}

self.onmessage = async (event) => {
  const { bytes, name, limit } = event.data || {};
  if (!bytes) return;
  try {
    self.postMessage({ type: 'status', text: 'Starting Wireshark… The first load takes a moment.' });
    const mod = await loadEngine();
    const safe = String(name || 'capture.pcap').replace(/[^\w.-]/g, '_').slice(-60);
    const path = `/uploads/${safe}`;
    mod.FS.writeFile(path, new Uint8Array(bytes));
    const session = new mod.DissectSession(path);
    const loaded = session.load();
    if (loaded.code !== 0) {
      session.delete();
      throw new Error(loaded.error || 'the capture could not be read');
    }
    const summary = { ...loaded.summary };
    self.postMessage({ type: 'status', text: `Reading ${summary.packet_count} packets…` });
    const convs = readConvs(mod, session);
    session.delete();
    try { mod.FS.unlink(path); } catch { /* gone */ }
    const built = captureRows(convs, summary, { limit });
    built.csv = captureCsv(built);
    built.linksText = linkLines(built, 8);
    built.fileType = String(summary.file_type || '');
    built.convs = convs.length;
    self.postMessage({ type: 'done', result: built });
  } catch (err) {
    self.postMessage({ type: 'error', message: String((err && err.message) || err) });
  }
};
