# WBCraft API and CLI

WBCraft runs two ways:

- **Local only** — open `index.html` from any static server (or the zip) and the
  board lives in `localStorage`. No API.
- **Shared** — run `node server.js` in this folder. It serves the app and keeps
  the boards in `data/boards.json`, so the browser, the CLI and agents all work
  on the same boards at the same time.

```
sudo node server.js            # http://localhost/  (port 80, plain HTTP)
node server.js                 # not root: falls back to http://localhost:8080
PORT=8080 node server.js       # pick a port
PORTS=80,3000 node server.js   # serve on several ports at once
WBCRAFT_DATA=/tmp/wb.json node server.js
WBCRAFT_BASE=/craft/wbcraft node server.js   # behind a path prefix
```

There is no HTTPS and no TLS setup: the server speaks plain HTTP on purpose, so
point clients at `http://host/` (port 80) rather than `https://`.

**Behind a path.** The page finds the API beside itself (`api/health` relative to
the page), so a proxy that strips the prefix (nginx `location /craft/wbcraft/ {
proxy_pass http://127.0.0.1:3000/; }`) needs no configuration. If the proxy keeps
the prefix, set `WBCRAFT_BASE=/craft/wbcraft` and the server strips it for both
the app and the API. `live` in the status bar is the proof either way.

---

## In the page: `window.CraftBoard`

The same board can be driven without a server. Every command runs through the
app's own actions, so undo, saving and live sync follow exactly as they do after
a click, and a command is the smallest thing a person can do. Commands are
synchronous and return JSON.

```js
const note = CraftBoard.run('add', { type: 'note', text: 'Ship it', x: 120, y: 90 }).item;
CraftBoard.run('update', { id: note.id, color: 'mint' });
CraftBoard.run('stack', { id: note.id, mode: 'back' });   // front | forward | backward | back
CraftBoard.run('add', { type: 'arrow', from: note.id, to: otherId });
CraftBoard.run('board.save').json                       // the same JSON a board file holds

console.info(CraftBoard.commands);
document.addEventListener('wbcraft:change', (e) => console.log(e.detail.command));
```

| Command | Arguments | Does |
| --- | --- | --- |
| `info` | — | board, item counts, sheet, sheets, selection, live |
| `boards` | — | every board, with ids and item counts |
| `items` | `board?` | the items, with their ids |
| `add` | `type`, item fields, `layer?` | makes one item, selects it |
| `update` | `id`, any fields | changes text, colour, size, points… |
| `move` | `id`, `x`/`y` or `dx`/`dy` | moves it |
| `resize` | `id`, `w`/`h` or `factor` | sizes a note, box or picture |
| `rm` | `id` or `ids` | deletes, with its arrows |
| `stack` | `id`/`ids`, `mode` | front, forward, backward, back |
| `select` | `id`/`ids` | sets the selection |
| `clear` | — | empties the board (undoable) |
| `sheet` | `sheet`, `show?`, `draw?` | picks the drawing sheet, shows/hides one |
| `board.add` | `name?`, `surface?` | a new board |
| `board.open` | `board` (id or name) | switches to it |
| `board.rename` | `name` | renames the current board |
| `board.remove` | `board?` | closes a board |
| `board.save` | `board?`, `pretty?` | the board as JSON text |
| `board.load` | `json` or board object | adds it as a new board |
| `export` | `format?`, `id`/`ids`? | `png` (a data URL), `svg` (markup) or `json`; ids export just those items |
| `svg` | `id`/`ids`? | the board as an SVG string, using its flowchart geometry |
| `share` | `id`/`ids`? | a self-contained item packet (see [ITEMS.md](ITEMS.md)) |
| `import` | `packet`, `json` or board object | adds a packet's items, with fresh ids |
| `fit` | — | fits everything on screen |
| `undo`, `redo` | — | history |

Unknown commands and malformed arguments throw, and nothing is half-applied.
Commands that change items (add, update, move, resize, rm, stack) take an undo
step, so Ctrl/Cmd+Z unwinds a script exactly as it unwinds a hand.

The browser shows `live` in the status bar when it is connected, `local` when
there is no server, and `sync…` while it is reconnecting.

## Layers

A board has an optional **tracing paper** sheet and a **clear film** sheet.
Items created while a sheet is the board's current sheet land on it
(`item.layer = "tracing" | "film"`). Sheets save with the board, can be shown or
hidden per board, and can be taken off as a board of their own.

## REST API

Base URL: `http://localhost` (port 80). All bodies are JSON, all responses are JSON.
`GET /api` returns this map, `GET /api/health` is the liveness probe.

| Method | Path | Body / result |
| --- | --- | --- |
| GET | `/api/health` | `{ ok, name, rev, boards, clients }` |
| GET | `/api/state` | `{ rev, boards }` — the whole document |
| PUT | `/api/state` | `{ baseRev, boards }` → merged `{ rev, boards }` |
| GET | `/api/events` | SSE stream, `event: rev` with `{ rev }` on every change |
| GET | `/api/boards` | `{ rev, boards: [summary] }` |
| POST | `/api/boards` | `{ name?, surface? }` → `{ rev, board }` |
| GET | `/api/boards/:id` | `{ rev, board }` |
| PATCH | `/api/boards/:id` | `{ name?, surface?, sheet?, sheets? }` → `{ rev, board }` |
| DELETE | `/api/boards/:id` | `{ rev, boards }` |
| POST | `/api/boards/:id/items` | one item or `{ items: [...], layer? }` → `{ rev, items }` |
| PATCH | `/api/boards/:id/items/:itemId` | fields to change → `{ rev, item }` |
| DELETE | `/api/boards/:id/items/:itemId` | `{ rev, item }` |
| POST | `/api/boards/:id/clear` | empties the board |

`rev` is the document revision. Every write bumps it and pushes the new revision
to every connected browser over `/api/events`.

### Item shapes

```jsonc
{ "type": "note",  "text": "Ship it", "x": 120, "y": 90, "w": 190, "h": 150,
  "color": "yellow" }                     // palette: yellow pink blue green orange
                                          // white mint lavender peach sky rose lemon sage grey

{ "type": "text",  "text": "Big idea", "x": 120, "y": 300, "size": 26 }

{ "type": "box",   "label": "group", "x": 80, "y": 60, "w": 320, "h": 240 }

{ "type": "box",   "shape": "decision", "label": "Is it clear?", "x": 80, "y": 60,
  "w": 200, "h": 110 }   // shape: process decision terminator data document
                          // database hexagon circle cloud

{ "type": "stroke", "points": [[0,0],[40,12],[80,0]], "color": "#23262d",
  "width": 3, "opacity": 0.9, "kind": "pen" }   // pen marker finetip highlighter

{ "type": "stroke", "kind": "line", "line": "elbow", "points": [[0,0],[120,0],[120,90]],
  "color": "#b23a2f", "width": 2.6 }   // line: straight squiggle round elbow

{ "type": "note", "text": "Ship it", "fontWeight": 700, "fontStyle": "italic",
  "underline": true, "align": "center", "ink": "#1f5fbf" }   // dialog styling

{ "type": "image", "src": "https://… or data:image/…", "x": 80, "y": 80, "w": 420, "h": 310 }

{ "type": "arrow", "from": "i-abc123", "to": "i-def456" }
```

Ids are optional on create (the server makes them). `layer` is optional and
defaults to the board's current sheet when that is `tracing` or `film`.

## CLI

```bash
node cli.js status
node cli.js boards
node cli.js show "First board"          # id or name
node cli.js items --board "First board"

node cli.js note "Talk to the team" --color pink --x 120 --y 90
node cli.js text "THE BIG IDEA" --x 60 --y 460 --size 34
node cli.js ink "0,0 30,12 60,0" --color "#1f5fbf" --width 4
node cli.js box "Cluster" --x 60 --y 40 --w 420 --h 300
node cli.js image "https://example.com/sketch.png" --x 500 --y 80
node cli.js link i-abc123 i-def456

node cli.js update i-abc123 --text "Revised" --color mint
node cli.js rm i-abc123
node cli.js clear
node cli.js sheet tracing --show
node cli.js board add "Workshop"
node cli.js snapshot --json             # the whole document
node cli.js api                         # endpoint map
```

Flags: `--json` (raw JSON replies), `--url` (server), `--board` (id or name),
`--layer base|tracing|film` on creates. `WBCRAFT_URL` and `WBCRAFT_JSON=1` are
the environment equivalents. Exit codes: `0` ok, `1` API error, `2` usage,
`3` server unreachable.

## Agent recipes

An agent only needs the API. Read, decide, write, verify:

```bash
# 1. what is there?
curl -s localhost/api/state

# 2. add a note and keep the id
curl -s localhost/api/boards/BOARD_ID/items \
  -H 'content-type: application/json' \
  -d '{"type":"note","text":"Agent was here","x":300,"y":200,"color":"mint"}'

# 3. change it later
curl -s -X PATCH localhost/api/boards/BOARD_ID/items/ITEM_ID \
  -H 'content-type: application/json' -d '{"text":"Agent updated this"}'

# 4. watch for human edits while you work
curl -N localhost/api/events
```

The same through the CLI, with JSON for parsing:

```bash
node cli.js snapshot --json | jq '.boards[0].items[] | select(.type=="note")'
node cli.js note "Generated idea" --json
```

Notes for agents:

- Treat the document as shared: re-read `/api/state` (or `/api/boards/:id`)
  before computing item ids, rather than assuming your last write is current.
- `POST …/items` is additive and safe to retry with a fresh read; `PATCH` and
  `DELETE` need a real item id and are idempotent for the same payload.
- Long-lived agents can keep `GET /api/events` open and refresh on a new `rev`.
- Exports are a browser feature; the API is the board's data, not its pixels.

## Collaboration model

- The browser pushes its document after each local change (`PUT /api/state`
  with the `baseRev` it last saw).
- The server does a three-way merge by board id and item id:
  - additions from both sides are kept;
  - an edit wins over an untouched copy (last writer wins per item);
  - a delete is applied unless the other side edited the same item;
  - zoom/pan and the sheet you are drawing on stay local per browser.
- After merging, the server broadcasts `rev`; browsers pull the merged document
  and re-render. While a note is being edited the pull waits for the field to
  blur, so typing is never stomped.
- `data/boards.json` is the single source of truth for the server and is
  rewritten atomically. Back it up by copying the file; reset by deleting it.

Limits worth knowing: the whole document travels on every push, so very large
image data URLs make sync heavier. It is an open whiteboard: no accounts, no
auth, no TLS.
