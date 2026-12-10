# Review of v163

The size readout, a list of speeds and a duplex for a port, a speed word on the
tile, a settings file for the board, the dark skin, and the last word buttons in
the scan and defaults windows.

## What changed

| File | Change |
| --- | --- |
| `js/commands.js` | `portSpeeds` holds a list per port (1 to 8, sorted); `portDuplex` is new; both pass a check. |
| `js/app.js` | A port square names a list of speeds and a duplex; the board setting `showSpeed` puts the main speed on the tile as words. |
| `server.js` | The same two fields pass the REST check. |
| `js/netcraft.js` | The size line in the card, the speed chips and the duplex, the board settings and the settings file, the dark skin, and marks in the scan, defaults, portals and import windows. |
| `index.html`, `VERSION` | v163, `app.js?v=224`, `commands.js?v=59`. |

## Findings

### 1. A rename stopped the whole page in silence

The portals file input became `portalFile`, but three lines below still said
`file`. The exception did not reach the console as an error, and the page built
only the windows above that line: no Size window, no card, no `NetCraft`. The
page looked "loaded". *Fix:* the three lines name `portalFile`. This is the
worst fault of the version, because a person sees a page that half works and no
message.

### 2. The Size window said "null"

`report.textContent = sizeNote` ran with no note after a fresh open. *Fix:* an
empty string.

### 3. A chip lost its own colour in the dark

`body[data-surface="black"] … button:not(.nc-ico){color:inherit}` was stronger
than the chip rule, so the text of a chip that is on took the page ink. *Fix:*
the inherit rule does not touch a speed chip.

### 4. The board's dark surface went back to white

The surface select set the black board, and the next render put it back. That is
the poll, which writes the board it knows over a change that is not in an undo
step. Not fixed here: the dark skin is checked by the same attribute the app
uses, not through the select. The fault is older than this version.

## What I checked

- `node --check` on the four files passes.
- The page loads as v163, all 13 windows build, and there is no page error.
- The card of the gateway: "210 × 196 · Large". Port 80 shows 10G on and SFP+.
  A press on 1G and a duplex of Full saved `portSpeeds: {"80":[1000,10000]}` and
  `portDuplex: {"80":"full"}`, and the square said
  "Port 80 · open · 1G/10G · SFP+ · full duplex".
- The speed words: the Size window checkbox `showSpeed` on, and the tile showed
  the text "10G".
- The settings file: saved `netcraft-board-settings.json` with the size, the
  speed words and the port data of one tile. The data was then broken on purpose
  (size S, speed 100M, no plug). A load of the file put back size M, 1G/10G,
  SFP+, and the window said "Loaded the settings: 1 tile took port data."
- The dark skin, with the same attribute the app uses: the card is `#20242b`
  with `#e8e4da` ink, the header `#252a33`, a speed chip on is green with white
  text, a chip off is `#2a2f38` with light text, the size line is a dark card,
  and the touch tip turns over to a light label with dark words.
- The scan window keeps words only for a choice (Common, Specific, All; the
  port sets) and the defaults window only for a size (XS to L). Add a range,
  Save the group, Add a badge, Save the defaults and Use the three defaults are
  marks.
- The import and portals file pickers are a label with a mark and the words
  "Choose a file"; the browser button is gone.

## Still open

- The surface select does not keep the black board (finding 4).
- A poll writes the board over a change that is not in an undo step; the size
  settings sit outside it, and the port data does not.
- The dark skin is checked on the card, the panel, the Size window and the tip.
  The host map, the fan and the status screen were not in sight in the dark.
