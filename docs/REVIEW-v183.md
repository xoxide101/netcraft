# Review of v183: Primary boards

v183 gives the fixed boards a name that says what they do. Room 1 and Rack room
1 are **primary boards**. They do not move and they are not deleted. They can
be **cleared** when needed. The master keeps its own tag.

## What is new

- The code and the window say **primary board**, not standard board.
- The board list tags **Room 1** and **Rack room 1** as **Primary**, and the
  master as **Master**. Other boards with cards are **Layout**.
- A remove of a primary board says `Room 1 is a primary board and stays`.
- **Clear this board** in the overall map window empties a primary board. The
  board stays, and Ctrl+Z brings the objects back. It shows only on a primary
  board that has no cards, so the master and a layout board do not lose their
  cards.
- `js/layout.js` exports `PRIMARY_BOARDS`, `missingPrimaryBoards` and
  `isPrimaryBoard`. The tests cover them.

## Checks run

- 57 layout checks pass: the primary names, the missing ones and the tag test.
- The other suites pass: checks, discover, facts, library, MCP, pulse, rack and
  traffic.
- `node --check` passes for `netcraft.js`, `commands.js` and `layout.js`.
- In the browser:
  - The board list read `Room 1 PRIMARY`, `Rack room 1 PRIMARY` and
    `Overall map MASTER`.
  - A remove of Room 1 said it is a primary board and stayed.
  - A device was added to Rack room 1, then **Clear this board** emptied it.
    The board stayed. Undo put the device back.
  - No page error.

## Not tested

- A real probe. The https page blocks the local probe.
- A rename of a primary board.
- A phone or a narrow window.
- Two tabs at once.

## Still open

- An ask before a primary board is renamed.
- A thumbnail that a board export keeps.
- A layout order by state.
