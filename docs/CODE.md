# What the code does

This page is for a person who changes NetCraft. It names the files, the data
and the main functions. For the user view, read [USE.md](USE.md).

## The shape of the app

NetCraft is a fork of FlowCraft with a live network layer:

```
index.html          loads the CSS, app.js and netcraft.js
js/app.js           the FlowCraft host: board, objects, undo, view, files
js/netcraft.js      the network layer: panel, scan, facts, windows, layers
js/commands.js      window.CraftBoard: the board as commands
js/layout.js        pure map words and places (no DOM, no storage)
js/library.js       pages, tags, links, revisions and reviews
js/pulse.js         the pulse log and its words
js/rack.js          U slots, mounts, patches and the rack face
js/checks.js        six checks through the probe
js/discover.js      nmap rows and the range guard
js/traffic.js       Prometheus rows and bytes
js/facts-db.js      the local SQLite record (sql.js)
js/sync.js          the live board connection
server.js           a small server for the board and the collab mode
probe/probe.mjs     ping, trace, DNS, SNMP, Wake-on-LAN and TCP
mcp/server.mjs      the board as MCP tools
tools/*-test.mjs    Node tests for the pure parts
```

`app.js` owns the board and every object. `netcraft.js` never copies the board:
it writes through `window.CraftBoard` and the host's own actions, so undo, save
and the live connection behave as they do after a click.

### Load order and versions

`index.html` loads `app.js`, then `netcraft.js`. Each import carries a version
query, for example `./layout.js?v=6`. Change a file and bump its query in every
importer; the browser then reads the new file instead of the cached one.

`VERSION` lists the current numbers. `app.js` imports `commands.js`;
`netcraft.js` and `commands.js` import `layout.js`.

## The three layers

| Layer | Data | Code |
| --- | --- | --- |
| Room | device tiles, links and needs on a board | `app.js`, `netcraft.js` |
| Rack | `rack.mounts` and `rack.patches` in the board settings | `js/rack.js` |
| Overall | a card per board: a box with `boardRef` | `js/layout.js` |

A board card is a normal box with `boardRef = <board id>`. It has no copy of
the other board's objects. `summarizeBoard` reads those objects and returns the
counts, tone, gaps and times.

### Primary boards and roles

The primary boards are kept by id, not by name:

```
localStorage['netcraft.primaryRoom'] = <board id>
localStorage['netcraft.primaryRack'] = <board id>
localStorage['netcraft.roles']       = { <board id>: 'room' | 'rack' | 'layout' }
localStorage['netcraft.masterBoard'] = <board id>
```

`roleOf(id)` reads the role, or guesses it once from the name and the content.
`adoptPrimary(role, name)` takes the stored id; if there is none, it looks for
the old name, and only then makes a board.

`ensureBaseBoards()` runs after start and after a change. It:

1. renames a lone blank **First board** to **Room 1**;
2. adopts or makes the primary room and rack;
3. gives every board a role;
4. prunes dead cards on the master and adds a card for each new board.

`board.remove` refuses the master and the two primary ids. Old data with no
slots keeps the old name guard.

## The overall map

`openLayout()` draws the **Maps…** window. It lists every board, the role, the
tone, the gaps and the problems. The filter is one rule for the list, the
problems and the cards:

```
matchesFilter(summary, 'all' | 'trouble' | 'gaps')
```

`drawBoardCard(boxEl, card)` paints a card and writes its data:

```
data-bcard="1"    this box is a card
data-nctone       ok | warn | bad
data-ncgaps       number of gaps
```

`body.nc-lf-trouble` and `body.nc-lf-gaps` hide the cards that do not match in
CSS. The card is still on the board. The path shows **All cards** while a filter
is on.

The path is pure:

```
layerPath({ here, master, room, rack, names })
→ [{ label: 'System', id: master, current }, …]
```

`drawPath()` turns the steps into `#nc-path`. It runs on a change, and in the
panel loop when the board id changes.

## Time, gaps and the cards

`summarizeBoard(board, { pulseAt })` returns:

```
devices, down, maint, needsRisk, linksDown, noLink, unusedPorts,
gaps, tone, downSince, lastSeen, pulseAt, …
```

`timeWords(summary)` writes `down for 2 h · scan 4 min ago`. A card, the list and
the PNG use the same words.

## Clear, snapshots and restore

A clear makes a snapshot in this browser and a page in the Library:

```
localStorage['netcraft.snapshots.<board id>'] = [snap, …]   newest five
localStorage['netcraft.library.<board id>']  = { docs: […] }
```

A snapshot holds `items`, `sheets` and `view`. A Library page holds the id, not
the objects, so the 20,000-character page body cannot cut it.

`archivePage(snap)` writes the page. **Restore this board**:

1. saves a "before restore" snapshot of the current board;
2. calls `CraftBoard.run('board.restore', { items, sheets, view })`;
3. the command pushes one undo and replaces the items and sheets.

The Library window remembers `libBoard`. A board switch closes it and `saveLib`
refuses to write into another board.

## Present

`setPresent(true)` opens the master, turns lean view on, fits the map and adds
`body.nc-present`. CSS hides the top bar, the ribbon, the tabs, the footer, the
rulers and the panel. **Escape** or the exit button returns the view and the
panel to their earlier state.

## Commands

`window.CraftBoard.run(name, args)` is the bridge. The full list is in the code;
the map uses:

| Command | What it does |
| --- | --- |
| `add` | add a note, shape, link or other object |
| `update` | change fields of one object |
| `status` | paint facts on an object, with no undo |
| `select` | change the selection |
| `view` / `fit` | read or set the view; fit the map |
| `board.add` | make a board |
| `board.rename` | rename a board |
| `board.remove` | remove a board, unless it is primary or the master |
| `board.open` | open a board |
| `board.clear` | clear the current board, with undo |
| `board.restore` | put a snapshot back, with one undo |
| `board.placeCard` | put a card on another board |
| `board.pruneCards` | remove cards for boards that are gone |
| `board.save` / `board.load` | the board file as JSON |

Every command that a person can do also works from a script. A fact command
uses `status`; a user command pushes undo.

## Storage

| Key | What it holds |
| --- | --- |
| `netcraft.map` | old boards, before the device field |
| `netcraft.masterBoard` | the master board id |
| `netcraft.overallBoard` | the old master key, still read |
| `netcraft.primaryRoom`, `netcraft.primaryRack` | the primary ids |
| `netcraft.roles` | board id → role |
| `netcraft.snapshots.<id>` | the five snapshots of a board |
| `netcraft.library.<id>` | the pages of a board |
| `netcraft.pulses.<id>` | the last pulses of a board |
| `netcraft.hidden.<id>` | devices hidden in Discover |
| `netcraft.display`, `netcraft.lean`, `netcraft.facts`, `netcraft.plates` | view choices |
| `netcraft.probe` | the probe address |
| `netcraft.api` | the PluginsCraft address |

The boards and their objects are kept by the host. Facts are also kept in
IndexedDB by `facts-db.js`. A different browser has different local data.

## Tests

Run the pure tests:

```
cd netcraft
node tools/layout-test.mjs
for t in tools/*-test.mjs; do node "$t"; done
```

`layout-test.mjs` covers the roles, time words, gaps, filter, layer path, card
places and the master rules. It needs no browser.

A syntax check is enough for a small edit:

```
node --check js/netcraft.js
node --check js/commands.js
node --check js/layout.js
```

The page is the real check. Load it, open **Maps…**, and try the change.

## Add a field or a command

- A new object field: add the name to `FIELDS` in `commands.js`, clean it in the
  matching `clean*` function, and draw it in `app.js`.
- A new command: add it to the command table in `commands.js`. Call the host
  action; do not write the board directly, so save and undo still work.
- A new window: `makeWindow(id, title, body)` in `netcraft.js`, then
  `openWindow(id)`. Add a button to the panel.
- A new layout rule: put it in `layout.js` as a pure function and add a check to
  `tools/layout-test.mjs`. The browser and the test then use one rule.

## Licence and public copy

This folder is a fork of [FlowCraft](https://github.com/xoxide101/flowcraft).
The public copy is at
[github.com/xoxide101/netcraft](https://github.com/xoxide101/netcraft).
No licence file is included; ask the owner before you reuse the code.
