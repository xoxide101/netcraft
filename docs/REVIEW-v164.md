# Review of v164

The poll check, the black board on every window, the card at 390 px, and port
history. Plus a study of WASM in `docs/WASM.md`.

## What changed

| File | Change |
| --- | --- |
| `js/commands.js` | `portSeen` is a box field: port → the first time it was seen open, capped at 128 and sorted. |
| `server.js` | The same field passes the REST check. |
| `js/app.js` | A port square says "new" on its hover when the port was first seen in the last day; `portSeen` is in the redraw key. |
| `js/netcraft.js` | Port history on the poll and in the card; dark rules for the fan, the fan card and labels, the host tip, the scan modes; the card at 390 px. |
| `docs/WASM.md` | New. What WASM can add, and what it cannot. |
| `index.html`, `VERSION` | v164, `app.js?v=225`, `commands.js?v=60`. |

## Findings

### 1. The Black switch was not broken

`setSurface` writes `board.surface`, saves, and renders; the board stays black
through a poll and through a card. The earlier report came from a test that set
`body[data-surface]` by hand while the board was white: the next render put the
white board back, as it should. *No fix.* The check is now made through the
select itself.

### 2. The fan header was black on black

`#nc-fan` sets its own ink in the light theme, and no dark rule covered it, so
the device name was black on a dark scrim. The fan card had a light plate with
pale words. *Fix:* a dark scrim, an ink of `#e8e4da`, a dark card and dark
labels.

### 3. The card was 352 px at the right edge of a phone

With `position:fixed; right:16px; width:352px` on a 390 px screen the card is
352 px wide and sits close to the edge; with a wider layout it runs off. *Fix:*
`@media (max-width:640px)` gives it `left:8px; right:8px; width:auto`.

### 4. A history word with no time

The new lines read "New: 80 (), 443 ()". `ago()` takes a number, and an ISO
string became 0. *Fix:* `ago(Date.parse(at))`.

### 5. A port could be stamped twice a minute

The map is written only when a port is new, and the poll's write guard names
`portSeen`, so a poll with no new port writes nothing. A tile at 128 ports stops
growing; the oldest entries go first.

## What I checked

- `node --check` on all four files.
- The page loads as v164 with no page error.
- **Poll keeps ports:** the gateway held `portSpeeds {"80":[1000,10000]}`,
  `portMedia {"80":"sfp+"}`, `portDuplex {"80":"full"}` and `portSize "m"`
  through `NetCraft.refresh(true)` and through a sample paint. The board stayed
  black.
- **Black switch:** the select writes `board.surface` black; the attribute, the
  board and the select all stay black after 6 s and a poll.
- **Dark windows:** the hosts, status, fan, probe, scan, defaults, import, size,
  merge, DNS, group and connect windows take `#20242b` with `#e8e4da` ink. The
  fan card is `#262b33`, the fan header is light on its dark scrim, and the
  touch tip is light with dark words.
- **Card at 390 px:** with the device metrics set to 390 × 800, the card is at
  x 8, 374 px wide, 680 px tall, with no overflow in the quick row or a speed
  row, and the page has no sideways scroll.
- **Port history:** a sample paint wrote
  `portSeen {"80":"2026-12-10T18:33:59.800Z","443":...}`, and the square said
  "Port 80 · open · 1G/10G · SFP+ · full duplex · new".

## Still open

- A closed port is named in the card but not drawn on the table: the square is
  gone with the port. A dashed square in its old cell is the next step.
- The capture import in `docs/WASM.md` is a plan, not a build.
- The SQLite/OPFS route needs COOP/COEP headers that the static preview does
  not send; check that on the user's server before a history store.
