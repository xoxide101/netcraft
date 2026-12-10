# Review of v177: library, discovery, MCP, small fixes

v177 closes the list from Homelable and the three small fixes that went with
it. The board gains a document library, nmap discovery with a review step, an
MCP server on one board file, a needs risk line, a needs export and a probe
status line.

## What is new

- `js/library.js`: a page with a body, tags, an owner, `[[wiki-links]]`,
  backlinks, search, a review interval and 50 revisions with a line diff and
  restore. Pages are per board in `localStorage['netcraft.library.<board>']`.
- **Library…** in the panel: the page list, the editor, links and backlinks, the
  revision diff and restore, and **Page for this device**, which starts from the
  address, host name, MAC, maker and ports.
- `js/discover.js`: the nmap XML rows, the private-range guard and the unknown
  hosts. The probe has `/sweep?range=`, with `-sT --top-ports 200` and a 120 s
  limit. **Discover…** shows each unknown host with **Approve** (adds a tile
  with the sweep facts) and **Hide** (`netcraft.hidden.<board>`).
- `mcp/server.mjs`: a stdio JSON-RPC MCP server, protocol `2024-11-05`, seven
  tools on one board export, with atomic writes.
- A **risk line** in the panel for a need whose port is closed on the serving
  tile, and the same words under **Impact** on the card.
- **Export CSV** and **Copy Mermaid** in the Path window.
- A probe status line: not set, ready on the probe host, or down at its address.

## Faults found and fixed in this build

- The new library key `LIB_KEY` was already the badge library key. It is
  `DOCS_KEY` now.
- `drawDigest` only runs on a poll, so the risk count waited for the next scan.
  The risk is a line of its own, redrawn with the rest of the panel.
- An approved host showed as `down` because the sweep facts had no `alive` and
  no `last`. **Approve** writes both.
- In discovery, the summary was written before a redraw, so it was replaced by
  the default note. The redraw comes first.

## Checks run

- `node --check` on `netcraft.js`, `library.js`, `discover.js`,
  `mcp/server.mjs` and `probe/probe.mjs`: pass.
- `node tools/facts-test.mjs`: 26 of 26.
- `node tools/rack-test.mjs`: 15 of 15.
- `node tools/checks-test.mjs`: 22 of 22.
- `node tools/traffic-test.mjs`: 21 of 21.
- `node tools/library-test.mjs`: 31 of 31.
- `node tools/discover-test.mjs`: 33 of 33.
- `node tools/mcp-test.mjs`: 22 of 22.
- In the browser, with a stubbed probe:
  - **Library**: two pages, the second with `[[Rack plan]]`; the first listed
    the backlink `NAS notes`. Search for `bay` found one page. **Page for this
    device** made a page titled `Capture gateway` with address `192.168.1.1`,
    MAC and ports `80, 53`. A second save made revision 2; **Diff** showed the
    added line, and **Restore** was there.
  - **Discover**: the range was `192.168.1.0/24`. Two hosts answered; the first
    row read `newbox · AA:BB:CC:DD:EE:FF · Test Inc · ports 22 443`.
    **Approve** took the box count from 21 to 22, and the tile card showed
    `192.168.1.240 · up · 2 open`, the MAC and the maker. **Hide** wrote
    `192.168.1.241` to the hidden list.
  - **Risk line**: a need on port 1 to the gateway showed `1 need at risk: port
    1 on Capture gateway is closed. Open Path.` The card said `Needed by a tile
    · port 1 · not open now · port closed, so this need is at risk`.
  - **Needs file**: `Export CSV` and `Copy Mermaid` were in the Path window; the
    CSV held a row for each need, and the Mermaid text started `flowchart LR`.
  - **Probe line**: `Probe: ready on probe-host` with the probe stubbed; with no
    answer it reads `Probe: down at <address>. Start it with node probe/probe.mjs.`
  - No page error.

## Not tested

- A real nmap and a real sweep of a LAN. `nmap` is not installed on the build
  machine, so the probe answers "nmap is not installed on this computer". The
  page test used a stubbed `/sweep` answer.
- A real HTTP call from the https preview to `http://127.0.0.1:7077`. The
  browser blocks mixed content, so the status line and the sweep were tested
  with a stub `fetch`.
- A real MCP client. The server passes its own stdio test (22 checks), not a
  Claude or Cursor session.
- The library in a second browser: the pages are local to one browser and one
  board. No sync.

## Still open

- The single-point list: two or more dependents and no second copy of the port.
- A batch write for ports, so a /16 does not run one statement a port.
- A page in the board file, so a page travels with the board.
