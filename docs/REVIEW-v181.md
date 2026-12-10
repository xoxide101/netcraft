# Review of v181: the overall map and the board card

v181 adds a presentation layer above the room map and the rack map. One board
holds a card for each board. A card shows the state of that board and opens it.
The objects of a board stay on that board.

## What is new

- **`js/layout.js`**: the summary of a board, the tone, the problem words, the
  card places and the mini map. It is pure: no DOM, no fetch.
- **A board card**: a box with `boardRef`. `commands.js` keeps the field, so
  undo, copy and the board file carry it.
- **Maps…**: a window with the three layers, the board list, the problem list,
  **Make the overall map**, **Add missing cards**, **Tidy the cards**, **Add a
  room board**, **Refresh** and **Save a picture**.
- **A mini map on each card**: a shape for each object and a line for each link,
  in the state colours.
- **The panel line**: `Overall: N boards · M need a look`, with a red, amber or
  green tone. Press it to open the window.
- **The card in Properties**: the board name, the object count and every problem
  row. **Open the board**, **Refresh status**, **Remove the card**.
- **A press twice** on a card opens its board, also on a touch screen.
- **A PNG of the whole view**: the title, the cards, the mini maps and the status.

## Faults found and fixed in this build

- A card had no mini map after a reload or a board switch. `markTiles` ran on a
  scan, not on a board render. A slow tick now paints the cards and the pips,
  and a board change paints them at once.
- A layout board read `No device yet`. It now says `2 board cards`.
- An empty port list from a scan and a port list that the page does not know
  were the same. Now only a known list can put a need at risk. A device with no
  scan data does not cry wolf.
- A renamed board left the old name on its card. The card follows the board
  name, unless a person gave the card its own name.
- The Problems list dropped the info rows, so "no link" and "ports not in a
  need" were invisible in the window. They show now, in a quiet grey.
- Each link to a down device counts. Two links to one down device are two down
  links, not one.

## Checks run

- `node --check js/netcraft.js` and `node --check js/layout.js`: pass.
- `node tools/layout-test.mjs`: all checks pass, including the summary, the
  tones, the needs at risk, the card places and the mini map.
- The other suites pass: checks, discover, facts, library, MCP, pulse, rack and
  traffic.
- In the browser, on a made-up set of three boards:
  - **Maps…** showed three boards and their problems.
  - **Make the overall map** made the board and two cards. Each card had a top
    line, a mini map with rects and lines, and a foot.
  - The panel line read `Overall: 3 boards · 1 needs a look`.
  - A press twice on a card opened that board.
  - The card's Properties read `Board card`, the object count and the rows.
  - **Tidy the cards** put them at 60 and 460 on the same row.
  - **Save a picture** wrote `netcraft-overall-map.png`.
  - After a reload the cards were back, and a device added to another board
    showed on its card as `2 devices`.
  - No page error.

## Not tested

- A real probe. The https page blocks the local probe.
- A board with more than about 20 boards: the mini map and the status read every
  board, so a very large set is slower.
- A deleted board that a card still names. The code shows "Board is gone", but
  the browser test did not remove a board.
- A PNG or SVG export of the overall board itself. The mini map is a page
  drawing, so that export shows the frame and the name only.
- A phone or a narrow window.

## Still open

- A thumbnail that a board export keeps.
- A layout order by state.
- A presentation mode.
- A room and a rack from one press.
