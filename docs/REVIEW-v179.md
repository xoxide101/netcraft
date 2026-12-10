# Review of v179: the pulse

v179 adds a live pulse. A green pip beats on every device tile that answers.
**Pulse this device** in the card asks the probe for an echo and the first open
port, and shows each ack with a dot and its age. The panel has a live line, and
the View window has a pip on each row.

The words and the plan are pure functions in `js/pulse.js`, so the tests do not
need a browser or a probe.

## What is new

- `js/pulse.js`: `ageWords`, `liveSummary`, `pulsePlan`, `pingAck`, `tcpAck`
  and `ackFor`.
- A `.nc-pip` on each device tile that answers. A poll or a pulse gives it a
  short ack. A down tile has no pip. The pip keeps 7 px on the screen at any
  zoom, so it is visible on a map at 19%. Reduced motion stops the beat.
- **Pulse this device** in the device card (Facts, under Status), with the same
  action in the card's quick row:
  - An echo: `/ping?host=…&count=2`.
  - The first open port: `/tcp?host=…&port=…`.
  - One line for each answer, a tone, and the age. It writes no board data.
- A live line in the panel: `Live: 11 of 13 answered`. It uses the scan, or the
  tiles when the scan is not there. A press opens Status.
- A pip in each View row: green and beating for a device that answers now,
  amber for failing or maintenance, red for down, grey for a zone or no device.

## Faults found and fixed in this build

- The live line said "no device yet" when the scan was empty but the tiles
  held the last record. It now reads the tiles as the fallback.
- The pulse button was made with `markify`, which keeps the icon and drops the
  words. It is a plain labelled button now.
- "last never" was possible when no scan time was known. The tail is left off.

## Checks run

- `node --check js/netcraft.js`: pass.
- `node tools/pulse-test.mjs`: 21 of 21 pass.
- The other suites still pass: 26 facts, 15 rack, 22 checks, 21 traffic,
  31 library, 33 discovery, 22 MCP.
- In the browser, with a stubbed `/ping` and `/tcp`:
  - The panel read `Live: 11 of 13 answered`; 11 live pips were on the tiles.
  - The card of `Capture gateway` opened on Facts. **Pulse this device** gave
    `2 of 2 acks · just now`, `Echo 2 of 2 echoed · 4 ms · just now` and
    `Port 80 port 80 open · 7 ms · just now`. The pip turned green, and the
    tile pips took the ack class.
  - The View window had 22 row pips, 10 of them up (the tiles hold 11 live
    devices; the View count is only the tiles it lists).
  - No page error.

## Not tested

- A real echo and a real port test from an https page. The browser blocks the
  mixed content here, so the probe was stubbed.
- A device with no open port: the plan falls back to the echo only, and that
  path was tested in `pulse-test` but not in the browser.
- A very large board: each paint checks every tile for a pip.

## Still open

- A pulse history: the last three results kept on the tile as a status fact.
- A "pulse every device" button for a troubleshooting sweep.
