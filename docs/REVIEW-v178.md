# Review of v178: View and Edit

v178 answers one question: where does each action belong? The panel now has two
doors. **View** reads the map, the record and the display. **Edit** changes the
board. A new **View…** window shows a still picture of the board, the status, the
place of every tile and mark, and the display choices.

`docs/VIEW-EDIT.md` holds the rule and the table of every action.

## What is new

- A **View / Edit** switch at the top of the panel. The choice is kept in
  `localStorage['netcraft.panelMode']`; the default is View.
- View holds: View…, Status…, Host map…, History…, Path…, Traffic…, Debug…,
  Probe…, Subnet…, DNS…, Merge table…, Icon board…, Fill by and Plates.
- Edit holds the devices (scan, stop, setup, add, refresh, import, portals,
  sample, forget), the objects (properties, group, connect, size, zone,
  services, pin) and the tools (checks, rack, library, discover, defaults).
- **View…** (`#nc-win-view`):
  - A still PNG of the board from `CraftBoard.run('export')`, with **Take it
    again**, **Open the picture** and **Save the picture**.
  - State counts: up, failing, down, maintenance.
  - Display: fill by, title plates, where the words sit, the fields and the
    template text.
  - A row for each tile, sorted top to bottom: name, state, `x, y`, and the
    kind and spot of each mark.
- The fill rule and the plates are now one function each, so the panel and the
  View window cannot disagree.
- Every panel action is a labelled pill: icon and word. View has 13, Edit has
  21. A person finds a tool by its name, not by a hover.
- The View window names the picture size and has **Open the picture** and
  **Save the picture**. The panel scrolls back to the top when the door changes.

## Faults found and fixed in this build

- The first picture was 4× the export size and its words were too small to
  read. The window now names the pixel size and has **Open the picture** for the
  full size.
- The tile rows followed the board's item order, not the map. They now follow
  `y`, then `x`.
- The View window was not in the `window.NetCraft` API. It is `NetCraft.openView()`.

## Checks run

- `node --check js/netcraft.js`: pass.
- In the browser:
  - The panel opened on **View** with the note and 12 View buttons; **Edit**
    showed the scan row and the other edit buttons. The choice switched both
    ways.
  - **View…** made a `data:image/png` picture (9128 × 4256) with the counts
    `10 Up · 1 Failing · 2 Down · 0 Maint`, 22 tile rows, the fill select at
    `state`, the plates ticked, and the display text `Words inside the tile ·
    fields: name, ip, mac, v6, ports, state`.
  - **Fill by** changed to `ports` in both the window and the panel. The plates
    checkbox took the plates off and back on.
  - No page error.
- The other suites are unchanged and still pass: 26 facts, 15 rack, 22 checks,
  21 traffic, 31 library, 33 discovery, 22 MCP.

## Not tested

- **Open the picture** in a real second tab. The button is present; the browser
  test did not open it.
- A very large board. The export has a 48-megapixel budget; the picture and the
  row list on a board of hundreds of tiles are not measured.
- A phone width. The window is `min(640px, 100vw - 28px)`.

## Still open

- A zoom control in the View window, so a dense board reads without a second
  tab.
- The same View/Edit shape on the Network tab of the ribbon, if the panel proves
  the better home.
