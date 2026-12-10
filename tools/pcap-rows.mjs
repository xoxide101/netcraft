// Read a capture file with Wiregasm (Wireshark in WebAssembly) and print the
// rows NetCraft's Import window takes, or the whole summary as JSON.
//
//   node tools/pcap-rows.mjs capture.pcap            rows as CSV
//   node tools/pcap-rows.mjs capture.pcap --json     the full result
//   node tools/pcap-rows.mjs capture.pcap --links    the busiest pairs
//
// Needs `npm install @goodtools/wiregasm` in this folder first.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { createRequire } from 'node:module';
import { captureRows, captureCsv, linkLines } from '../js/capture-core.js';

const require = createRequire(import.meta.url);
const file = process.argv[2];
if (!file) {
  console.error('usage: node tools/pcap-rows.mjs <capture.pcap> [--json|--links]');
  process.exit(2);
}

let Wiregasm;
let loadWiregasm;
try {
  ({ Wiregasm } = require('@goodtools/wiregasm'));
  loadWiregasm = require('@goodtools/wiregasm/dist/wiregasm.js');
} catch {
  console.error('Wiregasm is not installed. Run: npm install @goodtools/wiregasm');
  process.exit(2);
}

const wg = new Wiregasm();
await wg.init(loadWiregasm, {
  locateFile: (name) => require.resolve(`@goodtools/wiregasm/dist/${name}`),
  handleStatus: () => {},
  print: () => {},
  printErr: () => {},
});

const bytes = readFileSync(file);
const loaded = wg.load(basename(file), new Uint8Array(bytes));
if (loaded.code !== 0) {
  console.error(`Wiregasm could not read the file: ${loaded.error || loaded.code}`);
  process.exit(1);
}

// The tap keys are tap0, tap1 and so on; the value is a tap name with a
// colon, such as conv:TCP (the protocol short name). Not every protocol has a
// conversation tap, so a missing one is skipped, not fatal.
const convs = [];
for (const name of ['conv:TCP', 'conv:UDP']) {
  const out = wg.tap({ tap0: name });
  if (out.error) continue;
  for (const tap of out.taps || []) {
    const proto = String(tap.proto || 'ip').toLowerCase();
    for (const c of tap.convs || []) convs.push({ ...c, proto });
  }
}

const built = captureRows(convs, loaded.summary);
built.convs = convs.length;

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ summary: loaded.summary, ...built }, null, 2));
} else if (process.argv.includes('--links')) {
  console.log(built.line);
  for (const line of linkLines(built, 20)) console.log(line);
} else {
  console.log(captureCsv(built));
  console.error(built.line);
}
wg.destroy();
