# Code review, v159

The work of this build: a **Default** row in the Size window, a drag of the
grip that keeps its size, a size for the whole board in one undo step, and this
review. Each finding below has the fix that went in.

## What changed

| File | Change |
| --- | --- |
| `js/commands.js` | New `size` command: one size for many objects, one undo step. `resize` marks a box `sizePicked`. `cleanBoxFields` drops a false `sizePicked`. |
| `js/app.js` | A grip drag, and a "make bigger/smaller" step, mark a box `sizePicked`. |
| `js/netcraft.js` | The Size window has a **Default** row, the **Set the whole board (n)** button, and keeps its last line. The size press uses the `size` command. |
| `index.html`, `VERSION` | netcraft.js v159, app.js v220, commands.js v56, and the import of `commands.js` at `?v=56`. |

## Findings

### 1. The grip drag never reached the command

`resizeDrag` in `app.js` writes `it.w` and `it.h` on the object itself. It does
not call the `resize` command. So a mark set in `commands.js` alone would have
covered a script and the ribbon, but not the corner a hand drags. That is the
path a person uses most.

*Fix:* the drag marks the box when it starts, right after `pushUndo()`, so the
undo snapshot is the state before the drag. `resizeSelection` (the bigger and
smaller buttons) marks it in the same way. A test with a real mouse drag gave
271 × 197 with the mark set, and the panel default (Large) did not change it.

### 2. The line about a press went away with the rows

`applyTo` wrote the result into the window, then called `openSize()`, which
replaces every child of the body. The line a person needs ("11 objects on this
board set to 210 × 196 px") was made and then thrown away in the same press.

*Fix:* the line is kept in `sizeNote` and put back after the body is drawn
again. A new selection clears it, so it never names the last selection.

### 3. A note could be set to 48 px wide

The `size` command took any width from 48 px, but `resize` gives a note and a
trace a floor of 110 × 80 so their words still fit. A custom size of 48 would
have made a note that shows nothing.

*Fix:* the `size` command uses the same floor as `resize`.

### 4. `sizePicked: false` had no rule

The Size window sends `follow: true` for **Default**, and the command deletes
the mark. But a script or a card could send `sizePicked: false` through
`update` or `status`, and the field would stay on the object as a false value.
The poll reads `!it.sizePicked`, so it acted the same, but the field stayed.

*Fix:* `cleanBoxFields` deletes the mark when it is not `true`, the same rule
the shape and title marks already follow.

### 5. The import of `commands.js` kept an old number

`app.js` imported `./commands.js?v=55` while the file itself had changed. A
browser that kept the v55 module could load the old commands, with no `size`
command, in a page that says v159.

*Fix:* the import is `./commands.js?v=56`, the version the `VERSION` file names.

### 6. The undo message named the wrong step

The v158 text said "Undo takes back one object at a time" for every press.
That is true for **Same** only. A standard or custom size is now one command,
so one undo brings back all of it.

*Fix:* the message names the step that the pressed size really makes.

## What I checked

- **Set the whole board (11):** 3 boxes and 8 device tiles, Large, one press.
  All 11 became 210 × 196 with 12 px text and the mark set. One Ctrl+Z put all
  11 back to their sizes before the press.
- **Default:** three objects at 150 × 90 → 210 × 156, 11 px, mark removed. With
  the panel on Large and a poll (`paint`), the tile grew to 210 × 196; with the
  panel back on Normal it returned to 210 × 156.
- **A chosen size stays:** a tile at 300 × 120 kept 300 × 120 through a poll
  with the panel on Large.
- **A real grip drag:** 271 × 197 with the mark, and it kept that size through a
  poll with the panel on Large.
- **The window at 390 px:** no sideways overflow. The window is 365 px wide.
- **The press line:** "1 object set to 210 × 156 px. Undo takes back the whole
  press." stayed in the window after it was drawn again.
- **A copy on another board:** a tile at 210 × 196, 12 px text and the size
  mark copied with Ctrl+C, a new board, Ctrl+V. The copy landed at 210 × 196
  with 12 px text and its mark, and a poll with the panel on Normal did not
  change it.
- No page errors. `node --check` passes on `app.js`, `netcraft.js` and
  `commands.js`.

## Still open


- **Objects on a hidden sheet.** The whole-board press also sizes the objects on
  a sheet that is hidden. That matches the words "whole board", and one undo
  brings all of it back, but a person cannot see those objects change.
- **Same on the whole board.** **Same** sizes every object to the first object
  of the selection, and it is one undo step per object. The row is shown for the
  selection only, so this path is short.
- **Small screens.** The two buttons sit side by side at 390 px. A longer
  language may need them on two lines.
