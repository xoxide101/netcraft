# WBcraft engine — Rust/WebAssembly (alpha 0.1.0)

A headless version of WBcraft's board model and hand-drawn geometry, compiled to
WebAssembly. It is meant to be embedded in other apps: the host draws, the
engine owns the board.

**Status: alpha.** The board JSON is compatible with the app's format
(`../docs/FORMAT.md`), but the API may change between 0.1.0-alpha builds.
Release: `engine-v0.1.0-alpha.2`.

## Files

```
wasm/
  engine/                     Rust crate (source of truth)
  dist/wbcraft_engine.wasm    built artifact, 243 KB, no imports
  dist/engine.js              ESM glue: loadEngine(), engine methods
  test/smoke.mjs              Node smoke test (31 checks)
  example.html                canvas demo, no framework
  build.sh                    cargo build + copy artifact
```

## Quick start

### Browser, no build step

```html
<script type="module">
  import { loadEngine } from './wasm/dist/engine.js';
  const engine = await loadEngine();          // fetches ./wbcraft_engine.wasm
  engine.load({ id: 'b1', name: 'demo', items: [] });

  const note = engine.add({ type: 'note', text: 'Hello', x: 40, y: 40 });
  const box = engine.add({ type: 'box', shape: 'decision', label: 'Clear?', x: 260, y: 30 });
  engine.apply('add', { type: 'arrow', from: note.id, to: box.id, dash: 'dashed' });

  const scene = engine.scene();                // draw this
</script>
```

This requires HTTP. Browsers refuse to `fetch` a `.wasm` from `file://`, so
`node server.js` and open `/wasm/example.html`, or use any static server.

### Node, from bytes

```js
import { readFileSync } from 'node:fs';
import { loadEngine } from './wasm/dist/engine.js';

const engine = await loadEngine(readFileSync('./wasm/dist/wbcraft_engine.wasm'));
engine.load(JSON.parse(readFileSync('./board.json', 'utf8')));
console.log(engine.scene().links);
```

### Bundlers (Vite, esbuild, webpack)

`loadEngine()` with no argument resolves `./wbcraft_engine.wasm` relative to
`engine.js`. If your bundler hashes or moves assets, import the wasm as a URL
(`import wasmUrl from './wbcraft_engine.wasm?url'` in Vite) and pass it:

```js
const engine = await loadEngine(wasmUrl);
```

For a single-file build, inline the wasm as base64 and pass the decoded
`ArrayBuffer`; `loadEngine` accepts `ArrayBuffer`, typed arrays or a URL.

### Node package

`wasm/package.json` describes the publishable package (`wbcraft-engine`,
`type: module`, entry `dist/engine.js`, wasm included):

```bash
cd wasm
npm pack                # wbcraft-engine-0.1.0-alpha.2.tgz, ~87 KB
npm test                # node test/smoke.mjs
```

Once published (not on npm yet), hosts use `import { loadEngine } from
'wbcraft-engine'`. The tarball carries only `dist/engine.js`,
`dist/wbcraft_engine.wasm`, `README.md`, `LICENSE` and `package.json`.

### Traces in `scene()`

Every trace item appears in `scene().traces`, already resolved:

```json
{
  "id": "t1",
  "of": { "board": "b1", "item": "n1" },
  "box": { "x": 300, "y": 60, "w": 200, "h": 160 },
  "kind": "note",
  "missing": false,
  "source": { "id": "n1", "type": "note", "text": "hello", "x": 40, "y": 50, "w": 180, "h": 110 }
}
```

`source` is the live item (so edits show up on the next `scene()`), `kind` is its
type, and `missing` is true with `source: null` when the item was deleted or the
trace points at another board. The host still draws the ghost card; the engine
only supplies the data and the trace box.

### Web Worker

The engine is synchronous and stateless outside its own memory, so one engine
per worker is safe:

```js
// worker.js
import { loadEngine } from './wasm/dist/engine.js';
const engine = await loadEngine();
self.onmessage = (event) => {
  const { cmd, args } = event.data;
  self.postMessage(engine.apply(cmd, args));
};
```

## API

`loadEngine(source?) → Promise<Engine>` — source may be omitted (fetch the
default path), a URL, an `ArrayBuffer`, a typed array, or a
`WebAssembly.Instance`.

Methods on `Engine`:

| Method | Does |
| --- | --- |
| `load(boardOrJson)` | Replace the board. Accepts the board object, JSON text, or `{ board }`. Throws if `items` is not an array. |
| `apply(cmd, args = {})` | Run any command (below). Returns the command result. |
| `add(item)` | Convenience for `apply('add', item)`, returns the new item. |
| `update(id, patch)` | Convenience for `apply('update', { id, ...patch })`, returns the item. |
| `move(id, dx, dy)` | Convenience for `apply('move', …)`. |
| `resize(id, w, h)` | Convenience for `apply('resize', …)`. |
| `remove(id)` | Convenience for `apply('rm', { id })`. |
| `state()` | The board JSON. This is the contract to persist. |
| `scene()` | Render data: `{ version, board, links, traces, bounds }`; traces resolve their source. |
| `info()` | `{ version, items, counts }` — counts by item type. |

Errors throw `Error` with the engine's message (`no item with id …`,
`stroke.points needs…`, `unknown command: …`). Successful calls return objects;
`add`/`update` results include `{ ok: true, item }`, `rm` returns
`{ ok: true, removed, ids }`.

### Commands

| Command | Args | Result |
| --- | --- | --- |
| `add` | Any item (see below); `id` optional and generated as `w1`, `w2`, … | `{ ok, item }` |
| `update` | `{ id, ...fields }`; only known item fields are applied | `{ ok, item }` |
| `move` | `{ id, dx, dy }` or `{ id, x, y }` | `{ ok, id }` |
| `resize` | `{ id, w, h }` or `{ id, factor }` | `{ ok, id, w, h }` |
| `rm` / `remove` | `{ id }` or `{ ids: [...] }`; arrows attached to removed items go too | `{ ok, removed, ids }` |
| `clear` | — | `{ ok }` |
| `stack` | `{ id }` or `{ ids }`, `mode: "front" \| "back"` | `{ ok, ids, mode }` |
| `info` | — | `{ version, items, counts }` |
| `state` | — | the board |
| `scene` | — | `{ version, board, links, bounds }` |
| `geometry` | `{ kind, … }` — see below | geometry result |

`update` accepts: `x, y, w, h, text, label, color, shape, rot, size, line,
ends, dash, width, from, to, x1, y1, x2, y2, of, layer, points, src, boxId`.
Unknown fields are ignored rather than stored, so invalid shapes and styles
cannot leak into a board.

### Item shapes

All items have `id`, `type` and pass through unknown keys (such as `layer`,
`origin`, `boxId`) untouched.

```jsonc
// note — the default
{ "type": "note", "text": "…", "x": 0, "y": 0, "w": 190, "h": 150, "color": "yellow", "rot": 0 }

// box — a plain box, or a flowchart shape
{ "type": "box", "label": "Clear?", "x": 0, "y": 0, "w": 320, "h": 240,
  "shape": "process | decision | terminator | data | document | database | hexagon | circle | cloud" }

// loose text
{ "type": "text", "text": "…", "x": 0, "y": 0, "size": 26 }

// ink
{ "type": "stroke", "points": [[0, 0], [10, 12]], "color": "#23262d", "width": 3, "kind": "pen" }

// link; style fields are optional and normalised
{ "type": "arrow", "from": "w1", "to": "w2", "line": "curve", "ends": "one",
  "dash": "solid", "width": 2.4, "color": "#8a5a2b" }

// picture — the host owns loading; the engine stores the src
{ "type": "image", "src": "data:…", "x": 0, "y": 0, "w": 420, "h": 310 }

// live trace of another item
{ "type": "trace", "of": { "board": "b1", "item": "w1" }, "x": 0, "y": 0, "w": 190, "h": 150 }
```

Defaults and rules: notes clamp to at least 110×80, boxes 320×240 by default
and 48 minimum when resized, arrow width 1–12, unknown shapes dropped, trace
without `of.item` rejected, strokes need at least two points. All coordinates
are board pixels.

### Geometry

`engine.apply('geometry', …)` for hosts that want the hand-made look without a
board:

```js
engine.apply('geometry', { kind: 'roughRect', x: 0, y: 0, w: 100, h: 60, seed: 'a' });
// → { points: [[x, y], …] }

engine.apply('geometry', { kind: 'paperClip', id: 'n1' });
// → { clipPath: "polygon(…)" }

engine.apply('geometry', { kind: 'arrow', x1: 0, y1: 0, x2: 100, y2: 0, line: 'straight', ends: 'both' });
// → { curve, head, dot, dashArray, … } (SVG path data)

engine.apply('geometry', { kind: 'edge', item: { x, y, w, h, shape: 'decision' }, towardX, towardY });
// → { x, y } — where a link meets the shape

engine.apply('geometry', { kind: 'tilt', item: { id: 'n1' } });
// → { tilt } — stable angle derived from the id
```

Seeds come from item ids, so the same board always draws the same wobble.

### Scene

```json
{
  "version": "0.1.0",
  "board": { "id": "b1", "name": "demo", "items": [ … ] },
  "links": [
    { "id": "w3", "curve": "M… Q… …", "head": "M…L…L…", "dot": null,
      "line": "curve", "ends": "one", "dash": "solid", "dashArray": "",
      "width": 2.4, "color": "#8a5a2b" }
  ],
  "bounds": { "x": 40, "y": 30, "w": 700, "h": 400 }
}
```

`curve` and `head` are SVG path data (a canvas host can use `Path2D`), `dot` is
`{x,y,r}` for `ends: "dot"`, `bounds` is `null` for an empty board.

## Raw ABI (non-JS hosts)

The wasm exports no imports; drive it with UTF-8 JSON through linear memory:

```
alloc(len) -> ptr              // reserve len bytes
dealloc(ptr, len)              // release them
load(ptr, len) -> i32          // 0 ok, 1 error; result in output buffer
apply(ptr, len) -> i32         // payload {"cmd":"add","args":{…}}
state() -> i32                 // board JSON in output buffer
scene_out() -> i32             // scene JSON in output buffer
out_ptr() -> ptr               // last result bytes
out_len() -> len
```

Output is always JSON; on error it is `{ "ok": false, "error": "…" }`. One
engine state per wasm instance; create a new instance for a second board.

## Build and test

```bash
wasm/build.sh                  # rustup target add wasm32-unknown-unknown; cargo build --release
node wasm/test/smoke.mjs       # 31 checks, exits non-zero on failure
```

Only `serde_json` is used; no wasm-bindgen, so the artifact can be loaded by any
runtime with a WebAssembly implementation and a JSON parser.

## Demo

```bash
node server.js                 # in the app folder
# open http://localhost:3000/wasm/example.html
```

Buttons add notes and a decision, link the last two, fit and clear; the
right-hand pane is the live `scene()` JSON.

## Limits (alpha)

- No undo, packets, provenance timestamps or sheet visibility rules — commands
  change state directly; a host that needs undo should snapshot `state()`
  before applying (a `state` string is the whole board, so this is cheap).
- `stack` only supports front/back (not forward/backward by type).
- Arrow geometry is recomputed against item centres/edges at scene time; no
  waypoints or orthogonal routing yet.
- Cross-board traces resolve to `missing` in `scene()`; only same-board sources are available to the engine.
- No `updatedAt`; no PNG export (host renders `scene()` itself).
- The wasm is ~240 KB beyond `opt-level="s"` + LTO; a `wasm-opt` pass and a
  smaller JSON stack can shrink it later.
- The app does not use this engine yet — it is a separate alpha package.

## License

MIT (see `LICENSE` in this folder).
