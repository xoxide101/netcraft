# Plan

The short version of [VISION.md](VISION.md), ordered, with what is already
true. Sizes are rough: **S** a sitting, **M** an evening, **L** a few sittings.

## Where we are

| Piece | State |
| --- | --- |
| Board, notes, text, boxes, ink, images, arrows | done |
| Sheets (board, tracing paper, clear film) | done, as three fixed layers |
| Sheet tabs instead of a dropdown | done — tabs drawn from the sheet list |
| Undo/redo, save, live sync, base path | done |
| `window.CraftBoard` command layer | done — 25 commands |
| Board as JSON, sample board, CLI | done |
| Export a PNG or the board JSON | done (`export`) |
| Item packets for sharing between boards/apps | done (`share` / `import`) |
| Provenance | done — `origin: { board, at, by }` (`at` is the moment), kept through sync; no UI yet |
| Sheets as their own objects | done — ids, names, kinds, per-sheet world and tint; `+` adds a sheet |
| Traces that remember what they came from | not started |
| Tearing a piece off as its own board | ⧉ detaches a sheet, undoable; tearing a selection is not built |
| Pictures stored on the server | not started |
| Board switching off the bottom tabs | not started |
| JSON Canvas import/export | not started |
| Rust core | later, deliberately |

## The plan, in order

### 1. Sheets as objects (**M**) — the next structural step

Today a board has exactly three sheets and a `sheet` name. Make it a list:

```jsonc
"sheets": [{ "id": "base", "name": "Board", "kind": "board" },
           { "id": "s-1", "name": "Tracing paper", "kind": "tracing", "shown": true }]
```

- Items keep `layer: <sheet id>`; the three old names are ids, so old files load
  unchanged (a migration fills in the list when it is missing).
- The tabs read the list; `+` adds a sheet, double-click renames, the eye shows
  and hides, and new marks land on the active one.
- Everything that filters by `sheetShown(layerOf(it))` keeps working because the
  ids do not change.
- This unlocks every later sheet step; do it before traces or tearing.

### 2. Provenance (**S–M**)

- Every item carries `origin: { board, at, by }` — `at` is the moment, `by` a
  display name kept in `localStorage` (default "you"); there is no login.
- New items are stamped on create; `import` keeps the sender's `origin` and adds
  `via: { packet, at }`; `duplicate` and paste point at the item they came from.
- The right-click menu shows "from Workshop, 2 Dec" and an option to jump there
  when the board still exists.
- Packets already carry `from: { board, at }`; items get the same shape.

### 3. Traces that remember (**M**)

- A snapshot made with **Snap** stores `traceOf: { board, sheet, ids, at }` of
  what it caught, not just pixels.
- "Show source" dims everything but those items; "Re-snap" replaces the picture
  from the same ids if they still exist.
- The board file stays self-contained (the picture is still pixels); the source
  block is the extra.

### 4. Tearing (**M**)

- A marquee selection can be torn off: **Tear off** makes a new board from the
  selection (and the arrows/boxes inside it), removes it from this one as one
  undo step, and leaves a note behind with a link chip to the new board.
- ⧉ already does this for a whole sheet; reuse the same code path.
- Needs 1 (sheet ids) and 2 (so the note can say where it came from) to feel right.

### 5. Pictures on the server (**S–M**)

- `POST /api/media` stores a data URL under `data/media/<hash>.<ext>`, returns
  `/media/<hash>.<ext>`; the item keeps the URL.
- Keeps boards small and sync fast; the client still works on a local board with
  data URLs when there is no server.
- Needs a size cap and a delete-when-unreferenced pass; no auth, as agreed.

### 6. Board switching moves off the bottom tabs (**S**)

- The bottom bar is the status bar; boards belong in a small switcher at the top
  left (name + count). Three tabs at the bottom stay the sheets.
- A URL per board (`/b/<id>`) so a board can be linked to.

### 7. JSON Canvas (**S–M**)

- Export and import `.canvas`: notes → `text` nodes, pictures → `file` nodes,
  boxes → groups, arrows → edges. Ids map both ways; anything unknown is kept in
  the node's `wbcraft` key.
- Worth doing after 1 so groups map to sheets sensibly.

## Additions to the plan

- **Real traces (step 3, started in 0.10.0).** A `trace` item —
  `{ type: 'trace', of: { board, item }, layer }` — draws the
  source item live on the sheet and can be moved, resized and combined. Keep Snap
  as the "freeze it as a picture" option.
- **`updatedAt` on every item.** Cheap now, painful later: a trace can say "the
  original changed", merges can pick the newest edit per field, film gets replay
  data.
- **Two kinds of tear (step 4).** *Tear off*: selection → new board. *Tear
  sheet*: a piece of a sheet → its own sheet, which can lie over other boards.
- **Media path (step 5).** The container runs the app folder read-only with
  boards in `/data`, so `data/media/` must be derived from the folder holding
  `WBCRAFT_DATA`, not from the app folder, or uploads fail in the container.
- **One shared model file.** Normalise, ids, merge and item checks belong in
  `js/model.js`, loaded by both `app.js` and `server.js`, so the rules cannot
  drift — and it is the seam a Rust core would slot into.
- **A small test script.** `node test/commands.mjs`: run `CraftBoard` commands
  against the sample board through the API on :8093 and check the results.
- **Traces of more than words.** Trace a stroke, picture or arrow, not just a note's text or a box's label; and let a trace survive its source being deleted by becoming an ordinary note.
- **Trace diffs.** A trace could show what changed in its source since it was taken, not just that it changed.
- **Connection types (built in 0.11.0).** An arrow chooses
  a line (straight, curve), ends (none, one arrow, both arrows, dot), style (solid, dashed, dotted), width and
  colour — stored as `{ line, ends, dash, width, color }` on the arrow so old boards keep the default. Then a
  palette for connections in the toolbar and `update` accepting those fields.
- **Orthogonal routing.** Connection types give the look, not the path: keep a link's elbow route around boxes, and let a mid-point be dragged.
- **Per-sheet links.** Draw a connection between items on different sheets, and show it faintly where it crosses.
- **Trace pictures and arrows.** Trace an image or a whole arrow next to a sketch, not just notes, boxes and ink.
- **Arrow labels and waypoints.** Route around shapes, let a link carry a word (yes/no), and keep a mid-point you can drag.
- **Command palette soon.** An S job now that the command layer exists: a `?`
  palette over `CraftBoard` commands gives keyboard users a front door.
- **`CHANGELOG.md` and one version.** `CraftBoard.version`, the README and the
  zip name say the same number.

## Running it

- Live boards: **:8093** on `.8` and `.41`, each with its own boards.
- `/craft/wbcraft/` is LOCAL (no server behind that prefix).
- Restart the `wbcraft-server` container after a `server.js` change.
- The boards file lives outside the web folder — keep it that way.

## Follow-ups worth keeping in mind (not built)

- An undo history panel that names steps ("moved 3 items"), built on the same
  snapshots.
- Reconnect queue: when the server goes away mid-session, hold the last bad save
  and retry, instead of falling back to local silently.
- Selection rules: alt-drag to duplicate, shift-drag to constrain, arrow keys by
  a grid step.
- A "household view": read-only URL per board for the other people in the house.
- QR to edit, once there is a phone-friendly server URL.
- Performance: spatial index for hit-testing and marquee on boards with
  thousands of items; measure before changing anything.
- Ink: pressure (already in the pen events) and a smoothing pass for fine tip.
- Rust core only when a board we care about gets slow in the browser.
- **Per-sheet worlds** (the next slice of step 1): a paper tint and container
  group per added sheet, so `+` can add more than the three fixed ones.
- **Export SVG** as well as PNG: notes, text, boxes and ink are vectors, so a
  board can print sharp and be edited elsewhere.
- A **command palette** (`?` or `:` ) that lists `CraftBoard` commands — the
  command layer already exists, this is just a keyboard front door.
- Packets with a **preview PNG** and a **Send to board…** menu item, so sharing
  inside one browser is two clicks.
- **Board timeline**: a named snapshot every so often, kept with the board, on
  top of the existing undo stack.
- **Provenance in the UI**: a "from Workshop, 2 Dec" line in the right-click
  menu, and a jump to the origin board when it still exists.
- **Sheets in the tab menu**: duplicate, rename, and remove a sheet (with its
  marks, one undo) rather than only adding.
- **Tear a selection** into a new board and leave a link note behind, reusing
  the sheet-detach path that undo already understands.

## Decided, for the record

- **Which step first:** the command layer and the base path (done), then sheets
  as objects.
- **Sheets:** one ordered list, ids stable, three old names kept as ids.
- **Provenance:** `origin` (where) and `moment` (when) on the item, `by` as a
  display name only — no accounts, no security promised.
- **Sharing:** packets are explicit copies with rules in
  [docs/ITEMS.md](ITEMS.md); links to live boards come later.
