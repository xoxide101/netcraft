# Review of v162

The touch labels, the rest of the icon pass, and the other tables. Each change
is small; the risk is a button that loses its words or its width.

## What changed

| File | Change |
| --- | --- |
| `js/netcraft.js` | `iconSvg` and `markify` split out of `iconBtn`; `chip` puts a count on a mark; the card quick row and foot, the Size, Group, Connect, probe, Import, fan, Icon board, Host map, DNS and subnet buttons are marks; a press and hold shows `.nc-tip`; the import preview, DNS, portal, subnet and status lists are cards. |
| `index.html` | `netcraft.js?v=162`. |
| `VERSION` | NetCraft v162. |

No change to `commands.js`, `app.js` or `server.js`: a mark is a view, not a
record.

## Findings

### 1. The count would have wiped the mark on the next drawing

`drawPreview` set `importButton.textContent` every time the text changed. On a
mark that removes the drawing. *Fix:* the button keeps its drawing, the count
goes in its chip, and the name of the press goes to `title` and `aria-label`.

### 2. `Fix N odd sizes` is redrawn by the Size window

The same fault: the drawing function wrote the words of the button, and the
words are the count. *Fix:* the drawing function sets the chip and the title
only.

### 3. A mark had a size only in the panel

The panel rule gave a mark 22 × 22 px. The card, the window foot and the fan bar
gave none, so a mark there took its own padding. *Fix:* one rule for each place
(`.acts`, `.nc-gapply`, `.nc-fan-bar`, `.nc-card-quick`, `.nc-host-view`), and
the chip sits at the corner.

### 4. The import preview ran to the edge of the window

It was a bare grid. *Fix:* `.nc-imp-box` is a card: 1 px line, 9 px corner,
padding, a stripe on every second row. At 390 px the card scrolled 35 px past
the window; the card now keeps all six columns and takes a sideways swipe
inside itself, so the window and the page stay at 390 px.

### 5. A touch label could stay after the finger left

The label hides on pointerup, pointercancel and scroll. A tap moves the focus
and can scroll a list under the finger; the scroll listener clears it. If a
press starts on one mark and the finger moves to another, the first label is
replaced, not stacked.

## What I checked

- `node --check js/netcraft.js` passes.
- The page loads as v162 with no page error. The 501 lines in the console are the
  scan API on the static preview, as before.
- The panel has 29 marks and no named button left in a panel row.
- The card quick row is 9 marks at 28 px, each with a name in `title`; the foot
  is 2 marks (Save device, Close the card). No overflow at 1280 px or 390 px.
- The Size window shows 3 marks with chips: Set the sizes 1, Set the whole board
  11, Fix 1 odd size.
- A press and hold with a touch pointer on **Size…** showed `.nc-tip` with the
  text "Size…" after 600 ms, and the label hid on pointerup.
- The Import window with 5 pasted rows: the preview is a card (9 px corner, 6
  rows, no sideways overflow at 1280 px), and the Import mark has chip 5 and the
  title "Import 5 rows".
- At 390 px: page overflow 0, window overflow 0, the preview card scrolls 83 px
  inside itself.

## Still open

- The file picker in the Import window is the browser's own button, with the
  words "Choose File". It cannot take a mark.
- The scan and defaults windows still show a few word buttons; they are not part
  of the device path and were left for a later pass.
- The dark theme is a tone on the panel. The tips are dark on light in both
  themes, as the hover cards are.
