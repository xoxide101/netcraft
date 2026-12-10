# Code review, v161

The work of this build: a size for the port squares, a speed and a plug for a
port, one icon set for the panel buttons, and the merge table as a card. Each
finding below has the fix that went in.

## What changed

| File | Change |
| --- | --- |
| `js/commands.js` | `portSize`, `portSpeeds` and `portMedia` are box fields, with a form rule for each. |
| `server.js` | The same three fields pass a check from the REST API. |
| `js/app.js` | A port square scales to S, M or L; each square names its port, state, speed and plug on a hover; a speed or plug change redraws the table. |
| `js/netcraft.js` | `ICONS` and `iconBtn`; the panel buttons are marks; the card has the Size row and the speed and plug table; the merge table is inset. |
| `index.html`, `VERSION` | netcraft.js v161, app.js v223, commands.js v58. |

## Findings

### 1. A port square named the wrong port

The first version keyed the speed by the position of the square (1, 2, 3), but
the card saves a speed by the real port number (80, 443). A square said "Port 1"
and found no speed, so a speed that saved fine never showed.

*Fix:* the square takes the port number from the facts of the tile. A test read
"Port 80 · open · 10G · SFP+" and "Port 443 · open".

### 2. A size change did not redraw the table

`drawBoxes` builds the port table only when `textSig` changes. A new `portSize`
was not in that signature, so the squares kept the old size until some other
fact changed.

*Fix:* the signature names `portSize`, `portSpeeds` and `portMedia`. S, M and L
gave 2.5, 3.4 and 4.4 px squares at the same zoom.

### 3. A larger square would move a link

The size is applied to the width of a square, not to the cell of the grid. A
link lands on the point the geometry kit gives for a cell; a bigger cell would
shift that point and a link would miss its port.

*Fix:* the cell stays the same and the square inside it grows. A link still
lands where it did.

### 4. A false speed would have stayed on a tile

Any number went into `portSpeeds`, and a key such as "abc" could stay on an
object. A speed of 0 would stay as a zero.

*Fix:* `cleanBoxFields` keeps a port from 1 to 65535 and a speed from 1 to
1 000 000. An empty map is dropped, so a tile with no speed has no field.

### 5. An icon button lost its pressed state

`setPlates` wrote the words of the button. With a mark on the button, the words
are gone from the screen, so the state had nowhere to show.

*Fix:* the title, the screen-reader label and `aria-pressed` carry the state,
and the mark gets a dark ring while the plates are on.

## What I checked

- **The panel:** 23 marks, each with its name as a hover title and a screen
  reader label. No named button is left in a panel row.
- **Port size:** **S** gave a 2.5 px square, **M** 3.4 px and **L** 4.4 px at the
  same zoom. The saved object held `portSize: "s"`.
- **Port speed and plug:** port 80 at 10 Gbit/s with SFP+ saved as
  `portSpeeds: {"80":10000}` and `portMedia: {"80":"sfp+"}`, and the square said
  "Port 80 · open · 10G · SFP+". Port 443, left alone, said "Port 443 · open".
- **The merge table:** a card with a 9 px corner, a line, padding and a stripe
  on every second row; 3 rows shown, none touching the window edge.
- No page errors from the app. `node --check` passes on `app.js`,
  `netcraft.js`, `commands.js` and `server.js`.

## Still open

- **The card's own buttons stay words** (Rename, Size…, Lock size, Save device).
  The panel is the row of marks the request named; a card with 9 marks would be
  harder to read than its words. Say if you want those as marks too.
- **A port can have one speed.** A 1/10G port takes the faster one, as the hint
  says. Two speeds on one port would need a list in the card and a rule for the
  label on the map.
- **A speed is not on the map as a figure.** It shows on a hover and in the card.
  A tile can show it through a text layout only with words a person writes.
- **The dark theme.** The marks take the colour of the panel, so they follow a
  dark panel, but the light one is the only one I looked at.
