# Items, and the rules for sharing them

A board is one JSON file: `{ name, surface, view, sheet, sheets, items }`. Everything
visible is an item in `items`, in paint order (last drawn on top). This page is the
contract between the board and anything that reads or writes it — the CLI, the
page, a script through `window.CraftBoard`, or another Craft app.

## What an item is

```jsonc
{ "id": "i-7f3a", "type": "note", "text": "Ship it", "x": 120, "y": 90,
  "w": 190, "h": 150, "color": "yellow", "layer": "base" }
```

`type` is one of `note`, `text`, `box`, `stroke`, `image`, `arrow`. Every item
carries its own geometry; nothing is positioned by its neighbours.

## The rules

1. **The id is the only handle.** Ids are unique within a board and are never
   reused. Everything that refers to an item does it by id, never by position or
   index. A copy gets a new id.
2. **One item, one place.** An item is on exactly one sheet (an id: `base`,
   `tracing` and `film` keep their names) and, once inside a group, in exactly one box (`boxId`).
   An item's sheet travels with it wherever it is copied.
3. **References stay inside their world.** `note.boxId`, `arrow.from` and
   `arrow.to` name items that are present in the same board or the same packet.
   A reference that cannot be resolved is cleared, not guessed: the field is set
   to `null` (a note) or the arrow is dropped (a link), and the count is reported.
4. **Geometry is top-left based.** `x`/`y` are the top-left corner in board
   coordinates, `w`/`h` the size; a stroke's `points` are relative to its own
   `x`/`y`. Arrows follow their ends when they have `from`/`to`, and fall back to
   `x1,y1,x2,y2` when they are free-floating.
5. **A board file is self-contained.** Pictures are `data:` URLs (an `http(s)`
   URL is allowed but not guaranteed to still exist). No item is only a pointer
   to something on a server that may not be there.
6. **Unknown fields survive.** An app that does not understand a field keeps it
   when it saves. An app that does not understand a type must not rewrite that
   item — leave it as you found it.
7. **Colours, sizes and fonts are board data**, not theme: a board opened
   anywhere should look the same. The look of the *app* is not stored in items.

## Traces

A trace is a live view of one item elsewhere, not a copy:

```json
{ "id": "t1", "type": "trace", "of": { "board": "b-…", "item": "n4" }, "x": 900, "y": 260, "w": 190, "h": 150 }
```

- It draws its source's colour and current words (a note's text, or a box's
  label) inside its own frame; move and resize it like a note, but you cannot
  type into it. Edit the source and every render updates the trace.
- If the source is gone, the trace stays where it is and says "source gone"
  instead of disappearing. Undoing the deletion brings the words back.
- `of.board` is required to resolve across boards; `of.item` is the item id.
- A trace is still an item: it selects, stacks, duplicates, deletes and takes
  arrows. It has no `text` of its own.
- A stroke trace shows the sketch itself, scaled into the card, redrawn on every
  render; its colour and pen width come from the source.
- Limits: note text, box labels and sketches are shown today, and only on the
  board that is open. Picture and arrow traces are follow-ups.

## Connections

An arrow carries its look on the item, so old boards keep the default:

```json
{ "type": "arrow", "from": "n1", "to": "n2",
  "line": "curve", "ends": "one", "dash": "solid", "width": 2.4, "color": "#8a5a2b" }
```

- `line`: `curve` (the hand-drawn bow) or `straight`.
- `ends`: `one` (head at the target), `both`, `none`, or `dot` (a filled dot at the target).
- `dash`: `solid`, `dashed`, `dotted`.
- `width`: 1–12; `color` is any CSS colour.
- Select a link and use **Line ▾** in the toolbar, or `update` with these fields.

## Packets: sharing items between boards and apps

`CraftBoard.run('share')` (or with `ids` for a selection) returns a **packet**:

```json
{
  "format": "wbcraft.items",
  "version": 1,
  "from": { "board": "Workshop", "at": "2026-12-07T01:24:00.000Z" },
  "items": [
    { "id": "i-7f3a", "type": "note", "text": "Ship it", "x": 120, "y": 90,
      "w": 190, "h": 150, "color": "yellow" }
  ]
}
```

- A packet is **self-contained**: arrows with an end outside the packet are
  dropped (`dropped` says how many), and a note's `boxId` is set to `null` when
  its box is not in the packet.
- The receiving side re-mints every id and remaps `boxId`, `from` and `to`
  through that map, so the same packet can be imported twice and the copies stay
  separate items. Nothing else is touched — text, colour, size and `layer`
  arrive as they left.
- `from` says where the packet was made, not who made it.

`CraftBoard.run('import', { json })` accepts a packet, or a whole board file
(its `items` are used). The arrivals are selected and land as one undo step.

The right-click menu's **Copy as items (JSON)** copies the selection as a packet,
ready to paste into another board or another app.

## Provenance

Every item carries where and when it first appeared:

```jsonc
"origin": { "board": "b-1ac766907ee0", "at": "2026-12-07T01:38:24.143Z", "by": "you" }
```

- Stamped once, when the item is first added. Copies, pastes and packet imports
  keep the origin they arrived with, so a note can say where it came from.
- `by` is a display name only: `localStorage['wbcraft.by']`, default `"you"`.
  There are no accounts and no security promised.
- The server keeps `origin` through its item normalisation, so it survives sync.

## Not rules yet

- **Links, not copies.** Sharing a live board is still by board id
  (`/b/<id>` on a server). A packet is a deliberate copy; there is no link that
  follows later edits.

Both are on the roadmap in [docs/PLAN.md](PLAN.md).
