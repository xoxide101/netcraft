# Review of v182: the standard boards and the one master

v182 makes three boards permanent: Room 1, Rack room 1 and the master layout.
One master holds a card for every board. Other layout boards can exist beside
the master.

## What is new

- **Room 1 and Rack room 1** are made when they are missing. They stay when
  they are blank. The board command refuses to remove a standard board or the
  master, and a board file without one gets it again.
- **A new app** renames its one blank **First board** to **Room 1**. It then
  makes **Rack room 1** and **Overall map**.
- **One master**: the id is in `localStorage['netcraft.masterBoard']`. The old
  key `netcraft.overallBoard` is still read, so a board from v181 keeps its
  place.
- **The master holds a card for every board.** A new board gets a card at once.
  A card for a board that is gone is removed.
- **Other layout boards** are allowed. A layout board shows **Make this board
  the master**. The old master keeps its cards and stays a layout.
- **A tag** in the window says **Master** or **Layout** on each row.
- **The panel line** reads `Master: 4 boards · 1 needs a look`.
- **`board.placeCard`** puts a card on another board without a switch. A system
  card has no undo step; a card added to the current board has one.
- **`board.pruneCards`** removes a card whose board no longer exists.

## Faults found and fixed in this build

- A standard board that was removed came back, but its old card stayed on the
  master as a dead card. The next card for the new board made a duplicate.
  `board.pruneCards` removes the dead card first.
- The cleanup waited for the 4 s clock, and a change could be throttled. A
  change now checks at once, and the window cleans the master when it opens.
- A master card was added by switching to the master board, so a person's work
  on a room board was interrupted. The new command writes to the master
  directly.
- A stored master was ignored when a board named Overall map also existed.
  The stored master now wins, and the name is only the fallback.
- A system card on a board that was not in view was an undo step in the wrong
  place. The undo step now exists only when the card is on the board in view.
- The tag read `Layout 2LAYOUT` to a screen reader. A space now separates the
  board name and the tag.

## Checks run

- 54 layout checks pass, including the standard board names, the stored master,
  the fallback to the name, and the missing cards.
- The other suites pass: checks, discover, facts, library, MCP, pulse, rack and
  traffic.
- In the browser:
  - A fresh browser storage made **Room 1**, **Rack room 1** and **Overall
    map**. The first blank board was renamed, not copied.
  - The master had a card for each standard board.
  - **Add a room board** made Room 2 and its card went to the master.
  - A remove of **Rack room 1** was refused, and the board stayed.
  - A remove of the master was refused, and the master stayed.
  - A second layout board took the master with **Make this board the master**.
    The old master became a layout board.
  - The master was moved back to Overall map, and the extra cards were removed
    after the boards were removed.
  - The panel line said `Master: 4 boards · 1 needs a look`.
  - No page error.

## Not tested

- A real probe. The https page blocks the local probe.
- A rename of Room 1 or Rack room 1. The code makes a new board of that name;
  the renamed board stays. This is the literal rule, but the browser test did
  not try it.
- A board file that loads without a standard board. The first check makes it.
- Two tabs on the same browser. The master key is in `localStorage`, so the
  last tab to write wins.
- More than about 20 boards. Every check reads all boards.
- A phone or a narrow window.

## Still open

- A lock on the standard boards, so a rename asks first.
- A thumbnail that a board export keeps.
- A layout order by state.
- A room and a rack from one press.
