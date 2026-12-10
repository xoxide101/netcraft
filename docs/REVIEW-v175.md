# Review of v175: zones, service tiles and traffic

v175 takes the shape of a Homelable canvas: a frame around a set of tiles, one
small tile for each service of a device, and live numbers from Prometheus.

## What is new

- **Zone…**: a named, coloured frame around two or more selected tiles. The
  frame is a board container, so moving it moves the tiles inside. It is a
  normal board object: it saves, copies and exports, and it is behind the tiles.
- **Services…**: for one device, one small tile for each open port, to the right
  of the device, with a dashed link `port N`. The ports come from the scan.
- **Traffic…**: a Prometheus instant query, read through the probe
  (`/promquery`). The default query is the archived TZSP exporter that the
  Homelable setup uses:
  `sum by (from) (rate(tzsp_observed_bytes_total[5m]))`. A series that names an
  address on the map gets a **Show** button.
- `js/traffic.js`: the query URL, the answer parser, byte words and the tile
  match. No DOM, so a Node test covers it.
- The probe has `/promquery?base=&query=`, so a page blocked by CORS can still
  read Prometheus on the LAN.

## Checks run

- `node --check` on `netcraft.js` and `probe.mjs`: pass.
- `node tools/traffic-test.mjs`: 16 of 16 pass.
- The other suites still pass: 26 facts, 15 rack, 22 checks.
- In the browser, v175 on the local server:
  - **Zone** made one frame around three tiles: `container: true`, 442 × 252,
    label "Zone".
  - **Services** on a device with two open ports added 4 items: 2 tiles and 2
    dashed arrows labelled `port N`.
  - **Traffic** with a stubbed probe made three rows, biggest first:
    `192.168.1.1 · 5.40 MB/s`, `192.168.1.120 · 1.2 kB/s` and
    `192.168.1.99 · 77 B/s` with "not on the map". The two on the map had a
    **Show** button.
  - No page error.

## Faults found and fixed in this review

1. `CraftBoard.run('add')` returns `{ item }`, not the item. The zone was never
   sent to the back and the service tiles got no links. Both now read `.item`.
2. The source of a traffic row did not paint in the dark skin. The row now has
   one line, "source · value", and the live value class, which paints.
3. The Run button of the traffic window was a white on white. It now uses the
   row button style.

## Not tested

- A real Prometheus server and a real TZSP stream. The traffic answer is a stub.
- A real scan, as before: the scan answer is a stub.
- The frame on a very large board and a second click on its edge: a frame is a
  container, so a press on its border or label selects it.
- A service tile after a new scan: it is a plain tile, so it does not follow the
  state of the device. The link still shows the port.

## Still open

The library (documents, wiki-links, backlinks, revisions, review dates), nmap
discovery with a review queue, and MCP. `docs/HOMELABLE.md` keeps the list.
