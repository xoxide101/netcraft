# Review of v184: roles, time, the archive, Present and the filter

v184 makes the system easier to read. A board says what it is for. A card says
how long a fault is there. A clear keeps a copy. The master has a filter and a
show mode.

## What is new

- **Roles.** A board is a **Room**, a **Rack** or a **Layout**, kept by board
  id in `netcraft.roles`. The two primary boards also have a slot:
  `netcraft.primaryRoom` and `netcraft.primaryRack`. The slot follows a rename,
  so the app no longer makes a new blank Room 1 after a rename. `js/layout.js`
  has `ROLES`, `cleanRole`, `roleWords` and `guessRole`.
- **Time.** `summarizeBoard` reads the oldest down time, the last seen time and
  the last pulse. `timeWords` writes `down for 2 h · scan 4 min ago`. A card,
  the list and the PNG show it. `gaps` counts the no-link devices and the unused
  ports.
- **Clear keeps a snapshot.** A clear writes one snapshot (the newest five stay)
  and one Library page. The page holds the snapshot id, not the objects, so the
  page body limit does not cut it. **Restore this board** puts the objects back
  in one undo step.
- **Present** (`Present` in the window): it opens the master, turns lean view on,
  hides the tabs, the ribbon, the rulers, the status bar and the panel, and fits
  the map. **Escape** or **Exit presentation** returns.
- **Filter.** All, Needs a look, Gaps only. It filters the board list and the
  problems. It does not hide the cards yet.
- `commands.js` v65 has `board.restore`. The remove guard reads the primary
  slots and the master id, with the old names as a fallback for old data.

## Checks run

- 71 layout checks pass: roles, time words, gaps, primary names, the master.
- The other suites pass: checks, discover, facts, library, MCP, pulse, rack and
  traffic.
- `node --check` passes for `netcraft.js`, `commands.js`, `layout.js` and
  `app.js`.
- In the browser:
  - The list read `PRIMARY + ROOM`, `PRIMARY + RACK`, `MASTER + LAYOUT` and
    `RACK` for a plain rack board.
  - A role change on Rack room worked, and the tag changed to `LAYOUT`.
  - Room 1 was renamed to Rack A: after a reload the app made no new Rack
    room 1, and the primary tag stayed. The name went back.
  - **Needs a look** showed 1 of 4 boards and only bad and warn rows.
    **Gaps only** showed 2 of 4 and only info rows.
  - A card read `down for 7 h`.
  - A device was added, cleared with **Archive and clear**, and the Library page
    appeared. **Restore this board** put the device back; undo cleared it again.
    After a reload, the page stayed in that board's Library, and Restore brought
    the device back again.
  - **Present** hid the top bar, the ribbon, the tabs, the footer and the panel,
    opened the master and fitted it. Escape returned, and lean view went back to
    off.
  - No page error.

## Not tested

- A real probe. The https page blocks the local probe.
- A second board with a snapshot.
- A phone or a narrow window.
- Two tabs at once.
- A snapshot when the browser storage is full.

## Still open

- The filter hides list rows, not the cards on the master.
- A rename of a primary board does not ask first.
- A snapshot for a whole board file, with its sheets.
