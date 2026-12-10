# Review of v166

A capture file is now a source of facts in NetCraft. Wireshark runs in the page,
in a worker, and turns a `.pcap` or `.pcapng` into the rows the Import window
already takes.

## What changed

| File | Change |
| --- | --- |
| `js/capture-core.js` | New. Turns Wireshark conversations into rows, links and CSV. No DOM, no wasm: the worker and the Node tool share it. |
| `js/capture-worker.js` | New. Loads Wiregasm, writes the file to its file system, reads the TCP and UDP conversation taps. |
| `js/capture.js` | New. Starts the worker, passes the bytes, reports status, stops after 3 minutes. |
| `js/netcraft.js` | The Import window has **Capture file**, a note line and a source name; the history says "Capture test.pcap" instead of "Pasted rows". |
| `assets/wiregasm/` | The engine: loader, 73 MB wasm, 3 MB data, LICENSE (GPL-2.0-or-later) and a README. |
| `tools/fetch-wiregasm.mjs`, `tools/pcap-rows.mjs`, `tools/make-test-pcap.mjs`, `package.json` | The Node side: fetch the engine, read a capture from the command line, build a test capture. |
| `index.html`, `VERSION` | v166. |

## Findings

### 1. The tap name has a colon, and IP has no conversation tap

The wrapper's `tap()` takes `tap0`, `tap1`… and a value such as `conv,ip`. That
form is wrong twice: the name is `conv:TCP` (a colon and the protocol short
name), and `conv:IP` is not registered at all. My first run returned no rows and
no error I could see. The source (`lib/wiregasm/taps.cpp`) shows the rule, and
`conv:TCP` plus `conv:UDP` work. A missing tap is now skipped, not fatal.

### 2. The conversations gave the port to the wrong end

My first CSV said `10.0.0.5,53 80`: the client had the server's ports. A
conversation carries one row with `sport` and `dport`; each end keeps its own
port. *Fix:* the source row takes `sport`, the destination row `dport`, and a
service test drops the ephemeral side. The row is now `192.168.1.1,53 80`.

### 3. A 73 MB engine cannot load in the main thread

The first load took 52 seconds and would freeze the page. It runs in a worker,
the page shows "Starting Wireshark…" and "Reading N packets…", and the second
load took 6 seconds from the browser cache. The Import window is the only place
that starts it.

### 4. A UMD loader is not an ES module

`wiregasm.js` ends with `var loadWiregasm = …` and a UMD export. In a module
worker that `var` is not visible. *Fix:* the worker fetches the script and turns
it into a factory with `new Function(src + ';return loadWiregasm;')`.

## What I checked

- `node --check` on the four scripts, and `node tools/pcap-rows.mjs
  shots/test.pcap` prints `IP,Ports,Comment` and
  `192.168.1.1,53 80,"capture: 145 B, 2 frames, tcp udp"` for a capture of four
  frames. `--links` prints `10.0.0.5 → 192.168.1.1 :53 · 162 B · udp`.
- In the page, with the sample board: **Capture file** → `test.pcap` →
  "2 addresses from 4 packets, 2 conversations. Busiest pairs: …", the box holds
  the CSV, the preview shows 1 row, and the Import mark says "Import 1 row".
- A press on Import joined 1 row by address and added 1 port to the gateway. The
  history said "Last import: … · Capture test.pcap · 1 row".
- The first load of the engine was 52 s; the second was 6 s.

## Still open

- Only TCP and UDP conversations are read. ARP, ICMP and IPv6 talkers are in the
  file but not in the rows. The packet list (source, destination, protocol)
  would add them.
- The capture does not draw links yet. `captureRows` returns the busiest pairs;
  a "Draw the busiest links" press is the next step.
- The comment column says the byte count and the frames, but not the busiest
  port or the protocol mix per port.
- The engine is 76 MB in the folder. A copy without `assets/wiregasm/wasm` works
  for every other feature and says so on a capture.
