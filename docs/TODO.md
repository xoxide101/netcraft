# NetCraft TODO

The tools that need more than the page has today, and a direction for each
one. The map is a browser page. It can read HTTP and HTTPS. It cannot send
ICMP, UDP or SNMP, and it cannot read the operating system.

## Done

- Dashy export and import; Nginx Proxy Manager import (v154).
- Host map icon mode, icon board, hover and hold details (v155).
- Import merge confirmation and merge table (v155).
- DNS lookup with DNS over HTTPS, and RDAP for a public address (v156).
- Group settings for a shifted selection, and a chain, star or all-pairs link
  run between the selected tiles (v157).
- Fill by state, open ports, fault score or ping loss (v157).
- A name lookup in the device card (v157).
- A probe prototype with `/ping`, `/trace`, `/dns`, `/snmp`, `/wol` and `/tcp`
  (v157; see `probe/README.md`).
- Standard sizes for one object or a selected group, with Same, Default and
  Custom (v158).
- A standard size for the whole board in one undo step, and a drag of the grip
  keeps its size (v159).
- A check for odd sizes on the board, with one press to fix them; Fit to the
  words; a size lock on a tile; keys 1-5 in the Size window (v160).
- A default size for each board, kept per board id (v160).
- Copy to a named board, in one press and one undo step (v160).
- Port squares at S, M or L; a speed and a plug for a port, shown on a hover
  (v161).
- One icon set for the panel buttons, with the name on a hover (v161).
- The merge table as a card, inset from the window edge (v161).
- Marks in the device card, the window feet and the fan bar; a count in the
  corner of a mark; a press and hold names a mark on touch (v162).
- One card style for the import preview, the DNS list, the portal list, the
  subnet answer and the status list (v162).
- The size of a tile on the card, with the nearest standard size (v163).
- A list of speeds per port and a duplex; both on the port square hover (v163).
- The main port speed as words on the tile, from a board setting (v163).
- A settings file for the board: default size, speed words, port data by
  address (v163).
- The dark skin for the cards, the panel, the tables, the chips and the touch
  tip (v163).
- Marks in the scan, defaults, portals and import windows, and a file label in
  place of the browser file button (v163).
- The dark skin on the fan, its card and labels, the host tip and the scan
  modes (v164).
- The device card at a narrow width: 8 px at each side under 640 px (v164).
- Port history: the first day a port was seen open, a "new" word on a square
  seen in the last day, and the ports that closed, in the card (v164).
- A study of WebAssembly: what it adds (a capture file, a long history) and
  what it cannot (raw sockets) — `docs/WASM.md` (v164).
- A capture file read in the page: Wireshark in WebAssembly in a worker, the
  TCP and UDP conversations turned into import rows (v166).
- The same rows from the command line: `node tools/pcap-rows.mjs <file>` (v166).

- A local record in SQLite (sql.js): polls, ports, the day a port opened or
  closed, a device away and back, and a query box in the **History** window
  (v168).
- A closed port as a hollow square on the card, the day on its hover, and
  **Clear** for the port history of that one device (v172).
- **Poll digest**: a line for each of the last 12 polls, with the count of
  changes. A poll that changes nothing still has a line; the record writes a
  poll once by its time (v172).
- A link kind **needs** (`dep`, `port`, `why`) in the Connect window, drawn as a
  dashed arrow with the words "needs 3306". The card of the needed tile lists
  **Impact**, one and two hops, with the port state (v172).
- **Draw links** after a capture: the busiest pairs of the file as dotted links
  between the tiles that are on the map (v172).
- A poll time read in seconds, milliseconds or as an ISO string; two polls in
  one second step one millisecond apart, so each read is a line (v173).
- **Path…**: the shortest chain of needs between two tiles, one row a hop, with
  the port and the reason. **Select the chain** selects it (v173).
- **Needs…** on a capture pair: it asks first, then stores the answer as a said
  fact, and says **Said** after that (v173).
- The panel digest: the last hour as "3 polls · 13 changes" (v173).
- **Debug…**: the newest 15 log lines, a digest by kind, a filter, the whole log
  in a scroll, Copy, Save and Clear; 160 lines kept in the browser (v173).
- The five-stage flow strip (Scan, Sort, Record, Map, Log) in the panel and the
  Debug window, with a dot and a lit stage, and reduced motion off (v173).
- **Checks…**: ping, HTTP, HTTPS/TLS, the SSH banner, one TCP port and a
  Prometheus scrape, through the probe. The last result of each check is a fact
  on the tile and a line in the card (v174).
- **Rack…**: a 19" or 10" frame, 1-48 U, mounts on a 12-column face, copper and
  fibre patch runs, import links, PNG and autosave per board (v174).
- **Zone…**: a named, coloured frame around the selected tiles, as a board
  container that moves its tiles (v175).
- **Services…**: one small tile for each open port of a device, with a dashed
  `port N` link (v175).
- **Traffic…**: a Prometheus query through the probe, with the TZSP exporter's
  bytes as the default, and a **Show** button for a series that matches a tile
  (v175).
- **Targets**: the active scrape targets of Prometheus, down first, with the
  last error and a **Show** for a target on the map; the YMatrix exporters are
  named (v176).
- **Library…**: pages beside the map, with a body, tags, an owner, `[[wiki-links]]`,
  backlinks, search, a review date and 50 revisions with a line diff and restore
  (v177).
- **Page for this device**: a page that starts from the scan facts (v177).
- **Discover…**: nmap over a private range through the probe, with **Approve**
  and **Hide** for a host that has no tile yet (v177).
- **MCP**: `mcp/server.mjs`, seven tools on one board JSON file (v177).
- **Risk line**: a need whose port is closed on the serving tile shows in the
  panel and under **Impact** on the card (v177).
- **Needs file**: **Export CSV** and **Copy Mermaid** in the Path window (v177).
- Probe status line in the panel: not set, ready, or down (v177).
- **View and Edit** doors in the panel: View reads the map, the record and the
  display; Edit writes. A table of every action is in `docs/VIEW-EDIT.md`
  (v178).
- **View…**: a still picture of the board, the state counts, a row for each tile
  with its place and marks, and the display choices in one place (v178).
- **Pulse**: a green pip on each device tile that answers, a short ack on new
data, and **Pulse this device** in the card: an echo and the first open port,
  with the age of each answer (v179).
- A **live line** in the panel: how many devices answered, and when the newest
  answer came (v179).
- The last **100 pulses** are kept in this browser, with counts by tone: ok,
  warn and bad. The card shows the last pulse of the device (v180).
- **Pulse: on / off** turns the pips and the live line off; the log stays (v180).
- **Pulse all** reads every device on the board, three at a time, with Stop
  and a line for this run (v180).
- **Pulse history** lists the stored 100, newest first, with a filter by tone
  (v180).
- **The overall map**: a board of cards, one for each board, with a tone, the
  device count, a mini map and the first problem. The card carries the board id
  and not a copy of its objects (v181).
- **Maps…**: make the overall map in one press, add missing cards, tidy them in
  a grid, and save a PNG of the whole view (v181).
- **Problems for the whole system**: devices down, needs at risk, links down,
  link ends with no object, devices with no link, and ports not in a need
  (v181).
- **A board card is a placement**: move or resize it, press it twice to open its
  board, and read its status in Properties. Its objects are edited on their own
  board (v181).
- A panel line for the overall map: the board count and the boards that need a
  look (v181).
- **Room 1, Rack room 1 and the master are always there**, even when blank. A
  new app renames its first blank board to Room 1. A board file without one
  gets it again (v182).
- The fixed boards are **primary boards**: they are tagged **Primary**, they do
  not move or get deleted, and they can be **cleared** when needed. The master
  is tagged **Master** (v183).
- **Board roles**: a board is a **Room**, a **Rack** or a **Layout**. The primary
  boards keep their id, so a rename does not make a new blank board. The window
  sets the role of a board that is not primary and not the master (v184).
- **Time on a card**, in the window and in the PNG: `down for 2 h`,
  `scan 4 min ago`, `pulse 2 min ago` (v184).
- **Clear keeps a snapshot**: the window writes a page in the Library, and the
  page can put the board back in one undo step (v184).
- **Present**: no tabs, no ribbon, no panel; the master fits the screen. Escape
  returns (v184).
- **A filter for the master**: All, Needs a look, Gaps only. It filters the
  list, the problems and the cards on the map. **Gaps** counts the devices with
  no link and the ports no need uses (v184, cards in v185).
- **A layer path** on the map: `System › Room 1 › Rack room 1`. A press opens
  that board; the current layer is bold. When a filter is on, **All cards** on
  the path shows every card (v185, chip in v186).
- **One master layout**: the master holds a card for every board, takes a card
  for a new board, and drops a card for a board that is gone. Other layout
  boards can exist, and one press moves the master (v182).
- A board card goes to another board without a switch, so the master stays
  current while a person works on a room board (v182).

## Next, in order

The data model and the dependency idea: `docs/DATA-LAYERS.md`.

1. A single-point list: two or more dependents and no second copy of the port.
2. A batch write for ports, so a /16 does not run one statement a port.
3. A thumbnail on a board card that a PNG or SVG export keeps. The picture in
   the window is a page drawing; the board export does not hold it.
4. A room, a rack and an overall map from one press: a small template with the
   three boards and their first cards.
5. A parent room for a secondary rack, so the path can show that rack. Until
   then, a secondary room shows no rack step.

## From Homelable

`docs/HOMELABLE.md` maps every feature. v177 built the library, the device page,
the review bucket, nmap discovery and MCP. The whole first list is done.

## Follow-ups, brainstorm

Small enough to take in any order. None is built yet.

- **A source and a time on each fact**: typed names and typed ports carry
  `said` and the day, so the card can say where a value came from.
- **A second copy of a port**: a need that has a fallback is not a single point;
  the card can name the other tile that serves the same port.
- **ARP and IPv6 rows**: the scan hears them; the card shows only IPv4 now.
- **Retention by rollup**: after 60 days, keep one line a day per device instead
  of dropping the history.
- **A capture in the card**: the byte count and the ports a capture saw, as a
  separate line from the scan's.
- **Serve two headers**: COOP and COEP would let SQLite use OPFS and threads.
  The static preview cannot send them.
- **A log that survives a busy hour**: the ring keeps 400 lines; a file or a
  wider ring would keep an older fault.
- **Split the log and the windows out of `netcraft.js`**: one closure owns the
  record, log, digest, flow, Path and Debug. A structural change, no new feature.

## No server needed: the browser can do it

| Tool | How | State |
| --- | --- | --- |
| DNS lookup | DNS over HTTPS (`dns.google/resolve`) | done |
| RDAP | `rdap.org/ip/<address>` over HTTPS | done |
| Dashy, NPM | YAML, JSON or CSV import | done |
| Prometheus | `/api/v1/query` if the server allows CORS | plan |
| Grafana | `/api/datasources/proxy/...` if CORS allows | plan |
| NPM API | `/api/nginx/proxy-hosts` if CORS allows | plan |

A server can allow the page with `Access-Control-Allow-Origin`. If it does not,
the page cannot read it. A small proxy can fix that.

## Needs a small probe on the LAN

A probe is one small service on the network. The page calls it over HTTP.

- `GET /ping?host=` — ICMP echo, RTT and loss.
- `GET /trace?host=` — traceroute hops, RTT per hop.
- `GET /snmp?host=&oid=` — SNMP v2c get (CPU, memory, uptime).
- `GET /wol?mac=` — send the magic packet (UDP 9).
- `GET /lldp` — LLDP/CDP neighbours from a switch.
- `GET /sweep?range=` — an nmap sweep of a private range.

The probe in `probe/` answers `/health`, `/ping`, `/trace`, `/dns`, `/snmp`,
`/wol`, `/tcp`, `/http`, `/tls`, `/ssh`, `/prom`, `/promquery`, `/promtargets`
and `/sweep`. The panel has **Probe…** to test it; **Checks…**, **Traffic…** and
**Discover…** use it, and the panel says whether it is ready.

## Not a fit for a browser map

- WiFi scan, network interfaces, firewall rules, hosts file. These are local
  to the operating system. A page cannot read them. The probe can, on its host.

## Ideas to try

- **Fill by**: done in v157 for state, port count, fault score and ping loss.
  More data (CPU, memory) can come from SNMP later.
- **Path view**: draw the links from the gateway to one device as a path.
  There is no hop data, but the map links already show the route a person drew.
- **Service graph**: group devices by open port (80, 443, 445) and draw a link
  between a device and a service tile. A Grafana trace graph can feed this later.
- **RDAP in the card**: for a public address, show the owner.

## Direction

1. Let the device card use `/ping` and `/snmp` through the probe.
2. Add the tools one at a time: traceroute, then SNMP, then WoL.
3. Keep every tool off when the probe is not set, and say why.
