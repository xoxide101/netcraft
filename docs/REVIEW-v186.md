# Review of v186: the card filter, the layer path and the code review

v186 finishes the filter and adds the layer path. A code review of v184–v185
found one data bug and several smaller problems. This version fixes the worst
of them.

## What is new

- **The filter hides the cards.** A card carries `data-nctone` and `data-ncgaps`.
  `body.nc-lf-trouble` and `body.nc-lf-gaps` hide the cards that do not match.
  The card stays on the board; **All cards** on the path brings it back.
- **The layer path** is `System › Room 1 › Rack room 1` at the top left. A press
  opens that board. The current board is bold. The rule is pure:
  `layerPath` in `js/layout.js`. Another room or layout shows its own name.
- `matchesFilter` is the one rule for the list, the problems and the cards.

## From the code review

Fixed:

1. **The Library could save into another board.** The window now remembers the
   board it loaded (`libBoard`). `saveLib` refuses a different board, and a
   board switch closes the window with a message. The path closes it too.
2. **A hidden card was a dead end outside the Maps window.** The path now shows
   **All cards** while a filter is on. It works in Present.
3. **A restore could lose the board it replaced.** A restore now saves a
   "before restore" snapshot and page, and a snapshot keeps the sheets and the
   view. An old snapshot with no sheets keeps the sheets of the board.
4. **The old name rule was dead and contradictory.** `PRIMARY_BOARDS`,
   `isPrimaryBoard` and `missingPrimaryBoards` are gone. The primary boards are
   the stored ids only. `board.remove` keeps a name check only for data from
   before the slots.
5. **The path could show the wrong layer.** It now follows the board switch in
   the panel loop, even when a tab or a command sends no change event.
6. **Present left the panel minimized.** It returns to the state before Present.
7. **The role map was written every 4 s.** `adoptPrimary` writes only a change.

Not fixed, and named as a limit:

- Roles and primary slots live in this browser, not in the board file. A board
  file opened in another browser falls back to the old names.
- A secondary room has no rack step: only the primary pair has a known rack.
- Time is formatted in three places (`layout.agoWords`, `pulse.ageWords`,
  `netcraft.ago`). They agree today; one helper would be better.

## Checks run

- 74 layout checks pass: roles, time, gaps, both filter rules and the six path
  cases, plus the master and card rules.
- The other suites pass: checks, discover, facts, library, MCP, pulse, rack and
  traffic.
- `node --check` passes for `netcraft.js`, `commands.js`, `layout.js` and
  `app.js`.
- In the browser:
  - **Gaps only** showed 2 of 3 cards; **All cards** brought the third back.
    The hidden count was correct.
  - The path opened Room 1, Rack room 1 and System. It marked the current board.
  - A switch from Rack room 1 to the master with the Library open closed the
    Library and said so. The master library stayed empty.
  - A restore added a "before restore" page and put the old objects back; undo
    returned the objects that it replaced.
  - **Room 1** could not be removed: `Room 1 is a primary board and stays`.
  - No page error in the NetCraft code. The probe still fails, as expected.

## Not tested

- A phone or a narrow window.
- Two tabs at once.
- A full browser storage.
- A real probe.
- A restore of a board with a second sheet.
