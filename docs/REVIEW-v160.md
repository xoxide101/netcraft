# Code review, v160

The work of this build: a check for odd sizes with a fix button, a default size
for each board, a copy to a named board, a height that fits the words, a size
lock, and keys in the Size window. Each finding below has the fix that went in.

## What changed

| File | Change |
| --- | --- |
| `js/commands.js` | `size` skips a locked object; `resize` refuses one; `sizeLocked` is a box field and drops a false value; new `board.copyTo` command. |
| `js/app.js` | The grip and the bigger/smaller buttons skip a locked object; a locked tile gets the class `size-locked`. |
| `js/netcraft.js` | Odd-size line and **Fix** button, per-board default in `netcraft.boardSize`, **Fit** row, **Copy to board** window, lock in the menu and the card, keys 1-5 and Enter. |
| `index.html`, `VERSION` | netcraft.js v160, app.js v221, commands.js v57. |

## Findings

### 1. The lock test read a copy, not the board

`NetCraft.lockSize(true)` returned `false` while the tile was locked. The
selection comes from `CraftBoard.run('items')`, which returns copies, so the
object the function held did not change when `update` wrote the board.

*Fix:* the function reads the item again after the write. A test now returns the
real state: `true` after lock, `false` after unlock.

### 2. A lock would have held the press, but not the drag

The corner drag writes `it.w` and `it.h` in `app.js` and never calls a command.
A check in `commands.js` alone would leave the grip live, so a locked tile could
still change by hand.

*Fix:* `startResize` returns before the drag starts, and says why in the status
line. A real mouse drag on a locked tile kept 210 × 196 and said "The size of
this object is locked."

### 3. A false lock could stay on a tile

`sizeLocked: false` through `update` or `status` would have stayed in the item,
the same way a false `sizePicked` did in v159.

*Fix:* `cleanBoxFields` deletes `sizeLocked` unless it is `true`. The button
that unlocks sends `false` and the field goes.

### 4. Fit would have shrunk a picture

A picture has no words. The first version measured an empty label as one line
and gave the picture a 36 px height.

*Fix:* an object with no words keeps the height it has. Fit changes only the
objects that carry text.

### 5. The card kept the old word after a lock

The device card builds its buttons when it opens. A press on **Lock size**
changed the board, but the card in hand still said **Lock size**, so the next
press looked like the first one.

*Fix:* the press draws the card again on the same tab when it is open on that
tile. A test showed **Unlock size**, then a press, then **Lock size** with the
tile unlocked.

### 6. A copy to another board has an undo step on the right board

Undo is kept per board. A clone written straight into a second board would leave
no undo there.

*Fix:* `board.copyTo` opens the target board, pushes one undo step there, adds
the copies, and returns to the source board. A test copied 2 tiles, opened the
target, and one undo took the 2 back.

## What I checked

- **Odd sizes:** one tile at 150 × 90 gave the line "1 object is not on a
  standard size: 150 × 90." and a **Fix 1 odd size** button. The press made it
  210 × 196 with 12 px text, and the line said "Every object on this board has a
  standard size."
- **Per-board default:** First board set to Large, a new board read Large as its
  start, set to Small. Back on First board the default was Large again.
- **Copy to board:** 2 tiles copied to "Board two" while the person stayed on
  First board with the 2 still selected. The copies kept 210 × 196, 12 px text
  and their size marks. One undo on Board two removed both.
- **Lock:** `resize` refused with "the size of this object is locked"; a real
  grip drag kept 210 × 196; the whole-board press set the other 10 objects to
  210 × 156 and left the locked one at 210 × 196, with both notes on screen.
  Unlock returned `false` and the padlock came off. The right-click menu showed
  **Lock the size** and **Copy to board…**, and the card's button changed to
  **Unlock size** after a lock.
- **Keys:** **2** picked Small and the preview followed; **Enter** set 210 × 120,
  and one undo put the tile back to 210 × 196.
- **390 px:** the three buttons wrap to two lines with no sideways overflow.
- No page errors from the app. `node --check` passes on `app.js`,
  `netcraft.js` and `commands.js`.

## Still open

- **Copy with links.** A link comes along only when both of its ends are copied.
  A link with one end left behind stays behind, and the window does not warn
  about it yet.
- **Keys and focus.** A digit does nothing while the cursor is in a number field
  of the window, so a typist can write 1 to 5 as a width. That is on purpose,
  but a person may expect the key to work there too.
- **Board two keeps a default.** The per-board choice is a setting in this
  browser. It does not travel with the board file or the sync, so another
  computer starts each board at its last size.
- **The odd count and a hidden sheet.** The line counts every object on the
  board, including the ones on a sheet that is hidden.
