# Review of v174: checks and the rack

v174 adds two ideas from [Homelable](https://homelable.net/): service checks
and a physical rack. The map, the record, Path and Debug from v173 are
unchanged.

## What is new

- `js/checks.js`: the six checks, their default targets, the probe paths and
  the words for a result. No DOM and no fetch, so a Node test can call it.
- `js/rack.js`: the rack model. U, height, a 12-column face, four widths, an
  overlap test, the next free spot, patches and a clean load. No DOM.
- `probe/probe.mjs`: four calls, `/http`, `/tls`, `/ssh` and `/prom`.
- `netcraft.js`: the **Checks** window, the **Rack** window, a **Service
  checks** section in the device card, and two marks in the panel.
- `commands.js` v61: `checks` is a box field, with a clean shape, so a result
  from `status` cannot carry junk.

## Checks

| Check | Pass | Fail |
| --- | --- | --- |
| Ping | one echo answered | no echo |
| HTTP | 2xx or 3xx | 4xx, 5xx, no answer |
| HTTPS | a certificate in date and trusted | expired or untrusted |
| SSH | a banner line | none in 4 s |
| TCP | the port is open | closed or timeout |
| Prometheus | a metric line | no metric line |

A failed check does not change the state of a tile. The scan says whether the
device answers; a check says whether one service answers.

## The rack

- A mount follows a device tile by its `device` key, so it follows a move and a
  rename. A missing tile reads "not on the map".
- One device, one mount.
- Patches need two different mounts. A removed mount removes its patches.
- The rack is kept in `localStorage['netcraft.rack.<board id>']`. It is not in
  the board file and not in undo.
- The PNG is drawn on a canvas: the frame, the U lines, each mount with its
  state colour, and the patch gutter.

## Faults found and fixed in this review

1. The Mount button could add the same device twice. It now refuses, and the
   device list starts at the first tile that is not mounted.
2. A 1U mount cut its label. A 1U mount now shows the name only; the U range is
   in the title and the inventory.
3. The default Run buttons drew as tall white pills. The check and rack buttons
   now have a set height.
4. `checkPath('https', …)` kept the path in the host and used port 443 for a
   URL with `:8443`. It now takes the authority before the path.
5. An HTML page counted as a Prometheus scrape, because every line looked like a
   metric. A metric line must now be `name{labels} value`.
6. A test for four quarter-width mounts expected the next spot at U 39; the
   first free spot is the top of the rack. The test was wrong, not the model.
7. In the dark skin, the bold words at the start of a check row did not paint,
   and the rack inputs took the dark skin's light text on a light field. Each
   check row now puts the check name and its words in one line, and both
   windows set their own text and field colours.

## Checks run

- `node --check` on `netcraft.js`, `commands.js`, `checks.js`, `rack.js` and
  `probe.mjs`: pass.
- `node tools/facts-test.mjs`: 26 of 26 pass.
- `node tools/rack-test.mjs`: 15 of 15 pass.
- `node tools/checks-test.mjs`: 22 of 22 pass.
- The probe, with curl on the build machine:
  - `/http` of the local static page: `200 · 23 ms · 34750 B`.
  - `/tls` of `example.com`: `TLSv1.3`, trusted, 74 days left.
  - `/ssh` of `github.com`: `SSH-2.0-f2518a05`.
  - `/tcp` of `127.0.0.1:3000`: open, 1 ms.
  - `/prom` of an HTML page: code 200, no metric line (after fix 5).
- In the browser, v174 on the local server:
  - The rack mounted three different tiles at U48, U47 and U46, each `full`.
  - **Import links** made one copper run from a link between two mounted tiles.
  - Unmounting one end dropped that patch.
  - A reload brought the two mounts back.
  - The checks window ran all six with a stubbed probe: six green results, "6 of
    6 pass", and the six results stored on the tile. The device card listed
    **Service checks**.
  - No page error.

## Not tested

- A real PluginsCraft server or a real network. The scan answer is a stub.
- A real probe from this page over HTTPS. The browser blocks
  `http://127.0.0.1` from an HTTPS page, so the checks test used a stubbed
  `fetch`; the probe itself was tested with curl.
- nmap discovery, which is not built.
- A 10" rack with 12 U on a real board, and a PNG export of a full 48U rack
  (the canvas code ran, but the file was not opened).

## Structure

`netcraft.js` is now about 9,400 lines. The two new features put their model in
their own files, and only the windows live in `netcraft.js`. The next split
should move the log, the record, the digest and the windows out, as TODO says.
