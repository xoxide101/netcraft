# WebAssembly: what it can and cannot add

> **Built in v166.** The Import window has **Capture file**. Wireshark runs in a
> worker (`js/capture-worker.js`), reads `.pcap` and `.pcapng`, and turns the TCP
> and UDP conversations into import rows. The engine sits in `assets/wiregasm/`
> and is fetched only when a person chooses a capture. Node can read a capture
> from the command line too: `node tools/pcap-rows.mjs capture.pcap`.
>
> **Built in v168.** The **History** window keeps a local record in SQLite
> (sql.js, 648 kB wasm in `assets/sqljs/`). It adds a line when a port opens or
> closes, or when a device comes or goes, and it takes SQL queries.

## The engines, and the reason for each

| Engine | Size | What it adds | State |
| --- | --- | --- | --- |
| Wiregasm (Wireshark) | 73 MB wasm, 3 MB data | Reads a `.pcap` or `.pcapng`: conversations, bytes, protocols, HTTP hosts | in, v166 |
| sql.js (SQLite) | 648 kB | A record of the past, and real queries over it | in, v168 |
| DuckDB wasm | 30 MB + | Big columnar queries over years of polls; overkill for a few thousand rows, and it wants a worker and COOP/COEP for its best mode | no |
| libarchive wasm | 2 MB | Unpacks `.zip` and `.tar`; the page already unpacks a `.vsdx` with a small JS reader | no |
| Tesseract | 5 MB + | Reads text from a photograph of a rack or a label; no use for a device map | no |
| ONNX runtime | 10 MB + | Shape and label a drawing from a model; not a fact about a network | no |

The two that are in share one rule: fetch the engine only when a person uses the
feature, and keep the result in this browser. The capture engine is 73 MB and
loads on a capture; the record engine is 648 kB and loads on the first scan.

A look at what a WASM library could bring to NetCraft, and where it changes
nothing.

## The limit that WASM does not move

A page cannot open a raw socket, send ICMP, read ARP or capture packets. WASM
runs inside the same sandbox as JavaScript: it has no more network rights. So
none of these become possible with WASM:

- a ping or a traceroute from the page;
- a port scan from the page;
- ARP or LLDP discovery;
- a live capture of the wire.

Those stay with the probe (`probe/probe.mjs`) and with PluginsCraft. WASM is a
tool for speed and for files, not for rights.

## Libraries that fit

| Library | What it is | Fit for NetCraft | Cost |
| --- | --- | --- | --- |
| **Wiregasm** (`@goodtools/wiregasm`) | Wireshark 4.6 compiled to WASM: reads `.pcap` and `.pcapng`, display filters, protocol tree, conversations, streams | **Best fit.** A capture file is a source of facts the scan does not have: real traffic, talkers, protocols, VLANs, and the ports two hosts really used. Read it like the CSV import: rows of address, port, protocol and time, then join by address | About 10 MB of `.wasm` and `.data` assets; a slow first load |
| **libpcapng** (`stricaud/libpcapng` JS bindings) | A smaller C engine for the same files, no UI | A lighter version of the same feature when only the packet list is needed | Fewer dissectors |
| **sqlite-wasm** (`@sqlite.org/sqlite-wasm`) | SQLite in a worker with OPFS persistence | A history that outgrows `localStorage`: one row per port per poll, a query for "when did 3389 open" | Needs COOP/COEP headers for the shared-memory build; a worker; about 1 MB |
| **wa-sqlite** (`rhashimoto/wa-sqlite`) | SQLite with IndexedDB and OPFS file systems, async builds | The same, without the strict headers if a build without shared memory is used | More glue code |
| **sql.js** | SQLite in memory, export to a file | A query tool over an exported history, no live storage | No persistence |

## What NetCraft does now instead

- **Port history** is kept on the tile in `portSeen`: port → the first time it
  was seen open. It is small, it rides in the board file, and it needs no
  library (v164). A port that closes keeps its date, so the card names it.
- **The scan result window** already compares the ports before and after one
  scan: New and Closed.
- **localStorage** holds the board and the settings. A board up to about 3.5 MB
  fits; IndexedDB takes the rest.

## The order I suggest

1. **A capture file import** with Wiregasm, as a new row in the Import window:
   `Capture (.pcap)` → a list of talkers with ports and protocols → join by
   address. It is the one WASM feature that adds facts, not only speed.
2. **A history store** when `portSeen` is not enough: one row per poll in
   IndexedDB first (no WASM, no headers); SQLite WASM only if the queries need
   SQL and the host can send COOP/COEP.
3. **Nothing else.** Layout, icons, tiles and the map are not a WASM problem;
   a plain function is smaller and easier to read.

## What a capture would add to a tile

- the ports that carried traffic, not only the ports that answered;
- the peers a device talks to, so a link can be drawn from traffic;
- the protocol mix (DNS, TLS, SMB, mDNS), which names a device better than an
  open port;
- a time line, so a "quiet" device is visible before it goes down.

## Warn the person

A capture file can hold names, addresses and payloads. It must be read in the
page and never uploaded. The window must say so, the same way the probe window
says what leaves the computer.
