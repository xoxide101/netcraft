# Review of v168

NetCraft now keeps a record. A small SQLite file in the browser holds what each
scan saw, so a question about the past has an answer: when a port opened, when
it closed, when a device came back.

## What changed

| File | Change |
| --- | --- |
| `js/facts-db.js` | New. The record: schema, the diff of one scan, the questions the History window asks, the IndexedDB file, the 60-day trim. It takes the engine as a parameter, so Node can run it. |
| `js/netcraft.js` | The **History** mark on the panel, the window, and `recordScan()` in `paint()`. A scan that differs from the last one goes in; the sample data never does. |
| `assets/sqljs/` | `sql-wasm.js`, `sql-wasm.wasm` (648 kB), the MIT text and a README. |
| `tools/facts-test.mjs` | 13 checks: ports open and close, a device away and back, names, SQL, a reopen, a clear. |
| `index.html`, `VERSION` | v168. |

## How the record works

Four tables, and one rule: the record keeps what changed.

- `poll (at, total)` — one line per scan that differs.
- `dev (ip, name, mac, first_at, last_at, present, away_at)`
- `port (ip, port, first_at, last_at, open)` — a closed port is a row with
  `open = 0`, not a lost row.
- `event (at, ip, kind, port, text)` — `first`, `back`, `away`, `open`, `close`.

`record()` reads the set of addresses that answered in the poll before, then
compares each device and each port. The whole change is one transaction. The
file is written to IndexedDB 1.5 s after a change, and trimmed to 60 days.

## Findings

### 1. A `present` reset made every device "back"

The first version set `present = 0` for all devices, then read each device to
see whether it was there before. The read came after the reset, so the answer
was always no: each poll wrote a "came back" line for every device. *Fix:* read
the set of present addresses before the reset. The Node test showed it, not the
browser: the window only showed 14 changes where 10 were true.

### 2. A form control with a mark has no words to find

The window's buttons carry a mark and a label in `aria-label`, so a test that
looks for the text "Run" finds nothing. A screen reader is fine; a script must
use the label. Noted here so the next test does not trip on it.

### 3. 650 kB is small enough to load on demand

The engine loads with the first scan, not at page start. A board with no scan
never pays for it. The 73 MB capture engine keeps its own rule: only when a
person chooses a capture file.

## What I checked

- `node tools/facts-test.mjs`: all 13 checks pass, including a save and reopen.
- In the page, with three seeded snapshots of `192.168.43.8` and
  `192.168.43.41`: the counts read 3 polls, 2 devices, 4 open ports, 2 closed
  ports, 10 changes; the list names port 9000 opened on 9 Dec and closed on
  10 Dec, and port 8080 closed on 10 Dec.
- The query box ran `SELECT ip, port, open, last_at FROM port ORDER BY ip, port`
  and showed 6 rows: the closed ports have `open = 0` and the day they closed.
- No page error. The only console noise is the old 501 from the PluginsCraft
  API, which is not part of this change.

## Still open

- The record fills only after a real scan; the sample is not recorded. That is
  on purpose, and it means a fresh copy shows "No scan is in the record yet."
- A poll that changes nothing still adds a `poll` row only when the addresses or
  ports differ. Uptime minutes are not kept yet; that needs a line per poll.
- The record has no device names typed by a person, only the scan name.
- The dependency edges of `docs/DATA-LAYERS.md` are not built. When they are,
  they go in this file as a fifth table (`dep`), so the record can answer "what
  needed this port when it closed".
