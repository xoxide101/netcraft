# View or edit: where each action goes

NetCraft has many actions. Before v178 they sat in five rows of buttons, so a
person had to know the name of a window to find it. v178 puts two doors at the
top of the panel: **View** and **Edit**. This note says where each action goes
and how it flows.

## The rule

- **View** reads the map, the record or an outside system. It does not change
  the board. A display choice belongs here too: it changes only the look.
- **Edit** adds, removes or changes an object, a device fact, a page or the
  rack. Every such change has an undo step.
- A window that does both sits in **Edit**. Its read part is still read-only
  until a Save, Approve or Run button is pressed.

The **View** tab of the ribbon is not this View. That tab belongs to FlowCraft:
grid, guides, zoom and the other drawing aids. The NetCraft View is in the
NetCraft panel.

## Where each action goes

### View

| Action | What it shows | Flow |
| --- | --- | --- |
| **View…** | A still picture of the board, the status counts, a row for each tile with its place and marks, and the display choices | Opens the window. **Take it again** after an edit. **Open the picture** reads the words at full size; **Save the picture** writes a PNG. |
| **Status…** | The full-screen list of every device | Press a row to select its tile and close the list. |
| **Host map…** | One hexagon for each device, by state or maker | Press a hexagon to select and centre its tile. |
| **History…** | The SQLite record: polls, ports, states | Type a query, press Run. Read only. |
| **Path…** | The shortest chain of needs between two tiles | Pick two tiles. **Select the chain**, **Export CSV** or **Copy Mermaid**; nothing on the board changes. |
| **Traffic…** | A Prometheus query, and the scrape targets | Run the query. **Show** selects a tile. Read only. |
| **Debug…** | The log of the scan, the sort, the record, the map and the log | Copy, save or clear the log. It does not touch the board. |
| **Probe…** | Whether the probe answers, and a ping | Test the address. It writes no fact. |
| **Subnet…** | Network, hosts, broadcast and mask of a prefix | Type an address; read the answer. |
| **DNS…** | A name or a PTR record, and the owner of a public address | Look up; copy a value if needed. |
| **Merge table…** | What each row of the last import did | Read only. The import itself is in Edit. |
| **Icon board…** | The tile icons in the layout of the board | Press an icon to select its tile. |
| **Maps…** | The master layout: one card for each board, the role of each board, and its status | Add missing cards, tidy them, or save a picture. A layout board can become the one master. **Present** hides the tools. A filter shows all, the faults or the gaps. **Clear this board** keeps a snapshot. A card press selects it; a press twice opens its board. |
| **Board card** (Properties) | The board that the card stands for, and its problems | **Open the board**, **Refresh status**, or **Remove the card**. The objects are edited on their own board. |
| **Fill by** | The colour rule of the tiles: state, ports or fault score | Changes the look only. The choice is kept per browser. |
| **Plates: on / off** | The title plate above each tile | Hides or shows the plate. The objects keep their badges. |
| **Pulse this device** (in the card) | An echo and the first open port, each with its age | Press in the card. It reads only; it writes no fact. A green pip beats on a tile that answers. |
| **Live line** (panel) | How many devices answered, and when the newest answer came | A press opens Status. |
| **Pulse: on / off** (panel) | The pips and the live line | Hides them. The stored pulses stay. |
| **Pulse all** (panel) | An echo and the first open port for every device | Reads only. Each answer goes into the last 100 pulses. |
| **Pulse history** (panel count line) | The stored 100 pulses, with a filter by tone | Reads only. |
| **Lean view** (ribbon) | The map without the drawing panels and the editing tabs | A view choice, not a board change. |

### Edit

| Action | What it changes | Flow |
| --- | --- | --- |
| **Scan now / Stop** | The device facts from PluginsCraft | Starts or stops a poll. The map, the record and the log follow. Undo does not take back a poll. |
| **Scan setup…** | The ranges and ports of the next scan | Save the rows and sets; then **Scan now**. |
| **Refresh** | The device facts now | Asks PluginsCraft once. |
| **Add missing devices** | One tile for each device not on the board | One undo step. |
| **Import…** | Tiles from a CSV, a text file or a paste | Join by IP or MAC, preview, then apply. One undo step. |
| **Portals…** | The portal name of a tile | Import a Dashy or NPM export; one undo step. |
| **Use sample** | The whole map, as eight made-up devices | Replaces the board content. Undo takes it back. |
| **Forget links** | The link between a tile and its device | The tiles stay. One undo step. |
| **Defaults…** | The badges of the next new tile | Save the defaults. Old tiles keep their own look. |
| **Properties…** | Name, type, badges, size, ports, look of one tile | Save writes one undo step. |
| **Group…** | One setting for many selected tiles | Pick the setting, press Apply. One undo step per tile. |
| **Connect…** | A link, a need or a capture link | Pick the ends, the port and the reason. One undo step. |
| **Size…** | The width and height of a tile or a group | Pick a standard size or type one. One undo step. |
| **Zone…** | A named frame around the selected tiles | Name it, pick a colour, press Make. One undo step. |
| **Services…** | A small tile for each open port | One undo step per tile. |
| **Pin** | A point a link can pass through or end on | One undo step. |
| **Checks…** | The last result of six checks, as a fact on the tile | Run one or all six. The result is written through `status`. |
| **Rack…** | The rack layout: mounts and patches | Saved per board; not in the board file and not in undo. |
| **Library…** | The pages: title, body, tags, review, revisions | Save inside the window. Pages are per board in this browser. |
| **Discover…** | A tile for an approved host | Sweep, then **Approve** or **Hide**. Approve adds one tile. |
| Rename, move, resize, delete, copy, undo, redo | The board objects | The normal FlowCraft actions. Every one is an undo step. |

## How the doors flow

1. **Look first.** The panel opens on View. The state line, the counts and the
   probe line are always there.
2. **Open a view.** Each View button opens a window and changes nothing.
   A **Show** or a row press selects a tile, then closes the window.
3. **Change something.** Switch to Edit, open the window for the job, then
   press its Save, Apply, Approve or Run button.
4. **Look again.** A display choice repaints the map at once and the View
   picture follows. A board change makes the picture old; the View window says
   **Take it again**.

## The View window

The window is a still picture, not a second map. It has four parts:

- **The picture.** The same PNG that Export makes: every tile where it is, the
  links, the names, the marks and the status colours. It does not move.
  **Open the picture** shows it at full size; **Save the picture** writes the
  file.
- **The status.** Up, failing, down and maintenance, with a count.
- **The display.** Fill by, the title plates, where the words sit, which fields
  show, and the text template. Fill by and the plates can be changed here.
- **Tiles and their marks.** One row for each tile: name, state, `x, y` place,
  and the kind and spot of each mark, such as `type at inside-top`. Rows follow
  the map from top to bottom.

## Not changed

- The ribbon and its Network tab keep their shortcuts. They are the same
  actions, not a second set.
- A window can still be opened from a tile, a right-click or a key. The panel
  doors say where a person starts when they do not know the name.
