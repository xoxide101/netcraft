# Changelog

The version lives here, in `CraftBoard.version` (`js/commands.js`), in the README
and in the zip name. They should always say the same number.

## 0.12.4

- **Restyle a line after it is drawn.** Click a line with the select tool (or
  catch it with the marquee/pen loop), then open the **▾** beside the line tool
  or right-click and choose **Line style…**. Straight, squiggle, round, elbow,
  ink and width apply to the selected lines at once, as one undo step each, and
  the menu opens showing that line's current look. With nothing selected the
  same choices set the next line.
- **The mini editor has the same basics as the dialog.** Double-clicking a note,
  a shape label or writing now shows a small formatting bar above it: bold,
  italic, underline, left/centre/right and the six inks. Ctrl/Cmd+B, I and U work
  while typing, Esc throws the edit away, and the look is saved on the item, so
  it matches what **Edit in dialog…** shows.

## 0.12.3

- **Edit in dialog.** Right-click a note, shape, box or piece of writing and
  choose **Edit in dialog…** for a small word-processor panel: bold, italic,
  underline, left/centre/right alignment, a size list and quick inks, plus room
  to type longer text. The look is stored on the item itself (`fontWeight`,
  `fontStyle`, `underline`, `align`, `fontSize`/`size`, `ink`), so it survives
  reloads, board JSON, SVG export and the shared API.
- **Lines, point to point.** A new line tool draws a route with as many points
  as you click, finished with Enter, a double-click or a right-click (Esc
  cancels). The **▾** beside it picks the auto style — **straight**, **squiggle**,
  **round** (a flowing curve through the points) or **elbow** (right angles) —
  along with ink and width. Lines live on the board, export to SVG and PNG with
  the same geometry, and undo as one step.
- The existing link-style button is now labelled **Link style**, so it is clear
  it styles the selected arrows while the new tool draws free lines.

## 0.12.2

- **Colours for shapes and boxes.** A flowchart shape or group box can now be
  recoloured: select it and pick a colour in the toolbar, or right-click it and
  choose **Colour…** (the menu names its current colour). Notes work the same
  way, including in a mixed selection, and undo puts each item's own colour back.
- **New shapes arrive coloured.** A shape placed from the stencil takes the
  current colour instead of starting translucent.
- Imported exact fills are kept until you choose a palette colour, which clears
  the imported fill so the pick actually shows.

## 0.12.1

- **Middle-button panning everywhere.** The hand tool now runs on plain mouse
  events, so a press that starts on a note, a label or editable text pans the
  board instead of being swallowed, and the browser cannot take the gesture for
  its own autoscroll. Middle-click still never pastes or scrolls the page.
- **A quieter, icon-first toolbar.** Every tool, selection action and top-bar
  button is a compact icon; its name and shortcut appear on hover or keyboard
  focus, so the top row stays small and still says what each control does.
- **Office-style colour gallery.** The note colour menu is now a titled swatch
  grid: the current colour is ticked, hovering names the colour, and the dot in
  the toolbar keeps showing the colour that will be used.

## 0.12.0

- **Visio fidelity.** The importer now reads `StyleSheets` and their
  `FillStyle`/`LineStyle`/`TextStyle` chains, document `Colors`/`ColorEntry`,
  theme colour schemes, fills, line colours and weights, font size/weight/style,
  alignment and transparency. Hex colours are kept exactly and also mapped to
  the nearest existing note palette id.
- **Rotation.** `Angle` is read from ShapeSheet cells, boxes and their SVG
  outlines render around their centre, and arrow attachment intersects the
  rotated rectangle instead of the old upright bounds. Export bounds account for
  the rotated corners.
- **Connectors that look like connectors.** Geometry `MoveTo`/`LineTo` rows
  (including paths inherited from a master) become routed links; `RouteStyle`/
  `ShapeRouteStyle` chooses right-angle or straight, and line colour, weight,
  dash and arrowheads are kept.
- **Containers and swimlanes** become dashed boxes with their children placed
  inside, rather than being flattened or treated as one opaque master icon.
- **Text fields.** `<fld>` entries resolve from `Field` rows, including page
  name/number/count, dates and shape data from `Shape Data`/`Property` sections.
  Labels fall back to `Comment` or a master name when no text is present.
- **Page picker.** Multi-page `.vsdx` files ask which pages to import, with
  shape/link counts and an all-pages toggle. `parseVisio(bytes, { pages })` is
  available to scripts too.
- **Visual stencil.** The Shapes menu is now a searchable grid of SVG previews
  with click-to-place, pointer drag-to-place and ★ favourites stored locally.
- **SVG export.** `⋯` → *Export board as SVG…* writes the current board using
  the same flowchart paths, rotated boxes, notes, ink and routed links, as does
  `CraftBoard.run('svg')` / `run('export', { format: 'svg' })`.
- **Real-file corpus.** Three genuine Visio files (rotation, colours,
  connectors) are checked in under `test/fixtures/vsdx` with their BSD-3-Clause
  licence and parsed by `node test/real-visio.mjs`; GitHub Actions runs that and
  the synthetic importer suite on every push and pull request.
- The shared server now preserves the new box styling/angle/container fields,
  routed arrow points and all 15 stencil shapes through a sync round trip.

## 0.11.10

- **Touch-friendly menu.** On phones and foldables (and narrow windows) the
  right-click/long-press menu is now a bottom sheet with a grab handle: 44px
  rows, 48px and 15px type under a coarse pointer, hidden keyboard hints,
  scrolling with overscroll containment, safe-area padding, a rise animation
  that respects reduced motion, and a popover that flips above the pointer on
  desktop.
- **Menu accessibility.** `role="menu"`/`menuitem`, labels on separators, focus
  moves to the first action, arrow/Home/End navigation, Escape closes, and focus
  returns to where it was.
- **Phone layout cleanup.** The tool strip and sheet tabs are swipeable strips
  instead of overflowing the page, the status bar wraps without widening it,
  touch controls are 44px, safe-area insets are respected, and the viewport no
  longer disables page zoom.
- Measured at 390×844, 700×900, 820×1180 and 1280×800: no horizontal page
  overflow, the menu fits and scrolls, 22 actions reachable; coarse-pointer test
  (touch context) gives 48px rows and long-press opens the sheet.

## 0.11.9

- **Right-click → Make into tracing paper / Make into clear film.** The item's
  `layer` moves to that sheet and the sheet is shown if it was hidden, so the
  note does not vanish. *Put back on the board* appears while an item is on a
  sheet. Works on one note or a multi-selection, one undo step.

## 0.11.8

- **Visio importer hardened against real files.** Page names and page setup come
  from `pages.xml`; missing `Width`/`Height` are resolved through
  `masters.xml`, its relationships and the master shape; master-backed group
  icons stay one item instead of exploding into their sub-shapes; `Comment`
  becomes a fallback label; connectors can be recognised by their master; Topic
  and Task map to circle/process.
- **Every page imports**, as one board per page, named from the drawing.
- **Shape stencil grows to 15**: Manual input, Delay, Display, Internal storage,
  Off-page link and Subprocess join the existing nine, in the toolbar menu and
  the `.vsdx` mapping.
- Tested against four real Visio files (LibreOffice libvisio sample, BPMN In
  Color, a PnP drawing, a marketing diagram): 4/5/3/12 shapes and 0/4/0/10
  linked connectors respectively, no NaN geometry. The test suite grew to 19
  checks, including masters, page names, multiple pages and master connectors.

## 0.11.7

- **Import Visio drawings (.vsdx).** The More menu and drag-and-drop now take a
  `.vsdx`, unpack it in the browser (no dependencies, store and deflate) and turn
  page 1 into a board: boxes keep position, size, text and the nearest flowchart
  shape; connectors become straight links between the shapes they touch. Theme,
  masters, rotations and extra pages are not carried over.
- `node test/visio.mjs` builds .vsdx packages in memory and checks the parser;
  `test/fixtures/flow.vsdx` is the same drawing for trying the UI.

## 0.11.6

- **The app renders its hand-drawn geometry through wasm** when `?engine=wasm`
  is set. `js/vendor/wasm-sketch.js` routes rough rects, paper clips, arrow
  curves and tilts to the engine and falls back to the JS kit per call if wasm
  is absent or errors. Verified identical output to the JS kit for all four.
- **npm publish workflow**: `.github/workflows/npm-publish.yml` tests and packs
  `wasm/` on `engine-v*` tags or by hand, then publishes with the repo's
  `NPM_TOKEN` secret under the `alpha` tag.

## 0.11.5

- **Traces resolve in the engine's `scene()`.** `scene().traces` now carries the
  trace box, its `of`, the resolved live `source` item, its `kind`, and
  `missing: true` for deleted or cross-board sources. Editing the source shows
  up on the next `scene()`; 31 engine checks cover it.
- **Optional wasm bridge in the app.** Open the page with `?engine=wasm` and
  `CraftBoard.run('engine', { cmd: 'scene' })` answers from Rust; supported
  commands are `info`, `state`, `scene` and `geometry` (read-only). Without the
  flag, or if the wasm fails to load, the app stays entirely on the JS path and
  the command says so.
- Engine 0.1.0-alpha.2: rebuilt artifact (247,715 bytes) and npm metadata.

## 0.11.4

- **Engine has npm metadata.** `wasm/package.json` (name `wbcraft-engine`,
  0.1.0-alpha.1, ESM entry, wasm in `files`, test/build scripts) packs to an
  ~86 KB tarball; `npm test` runs the 26 engine checks. Not published to npm.
- The download zip includes the package file, so the engine can be packed from
  the unzipped folder too.

## 0.11.3

- **The download now includes the engine.** The zip carries `wasm/` (Rust
  crate, built `wbcraft_engine.wasm`, JS glue, smoke test and demo) so one
  download has the app and the alpha library. Rust's `target/` is excluded from
  packaging; `wasm/build.sh` rebuilds the artifact.
- The app still does not load the engine; it remains a separate alpha package.

## 0.11.2

- **The “latest” link was being served stale.** GitHub's `raw/main/...` path
  cached the replaced zip and kept handing back 0.11.0; `raw/refs/heads/main/…`
  resolves fresh. The README now uses that form for `wbcraft-latest.zip` and
  `SHA256SUMS`, so the stable link really does follow the newest build.

## 0.11.1

- **The download link works again.** The README's “current build” link pointed at
  the 0.9.0 zip even when its text said 0.11.0. The Download section now leads
  with `build/wbcraft-latest.zip` (replaced on every release, so that URL never
  changes), lists the versioned builds, and links `build/SHA256SUMS`. The README
  inside the zip carries the same absolute links, so it works after unzipping.
- Builds: `wbcraft-latest.zip` plus `wbcraft-<version>.zip`; `build/SHA256SUMS`
  lists both, updated on each release.

## 0.11.0

- **Connection types.** An arrow now stores `line` (curve/straight), `ends`
  (one/both/none/dot), `dash` (solid/dashed/dotted), `width` (1–12) and
  `color`. Select a link and use **Line ▾** — Ends, Line, Style and Weight
  groups — or pass the fields to `update`. The server normalises them, and old
  arrows keep the curve-with-one-head default. Export draws the chosen style.
- **Strokes trace.** A trace of a sketch shows the ink itself, scaled into the
  card in its own colour and width, redrawn whenever the source changes; the
  words are hidden. Traces also count sketches in their box.
- **Export clipping fixed.** Trace cards clipped everything, including their
  words and ink, because the clip path was empty; word traces export again and
  a stroke trace exports with real ink (verified in the PNG pixels).
- Follow-ups added: orthogonal routing, per-sheet links, tracing pictures and
  arrows.

## 0.10.1

- **Trace from the toolbar.** Select anything and press **Trace** in the
  selection actions: each source gets a live trace placed just below it, the
  traces become the selection, and the status line says the original is what
  you edit. Duplicate now keeps traces too, and `resize` accepts them.
- **Trace text fits.** A trace shrinks its words from 17px down to 7px to stay
  inside its card — a 110×90 trace of a 95-character note is readable without
  clipping.
- **Traces export.** The PNG painter draws trace cards (dashed edge, paper
  colour, current words, "trace" tag), and traces count towards the export
  bounds, so exporting a trace on its own no longer comes back empty.
- Follow-ups now plan **connection types**: line shapes, none/one/both arrow
  ends, solid/dashed/dotted, width and colour stored on the arrow.

## 0.10.0

- **Traces.** `{ "type": "trace", "of": { "board", "item" }, "x", "y", "w", "h" }`
  draws another item live: a note's text or a box's label, in the source's
  colour, inside a dashed `trace` card. Move and resize it like a note; edit the
  source and it follows. A missing source says "source gone" and is restored by
  undo. Traces are ordinary items for selection, stacking, duplicating, deleting
  and arrows, and they save through the server like any other type.
- **Every shape checked.** All nine outlines were rendered with labels at the
  same size; the fit check now measures width as well as height, so a circle or
  cloud label shrinks instead of touching its rim.

## 0.9.3

- **Shape labels fit.** A flowchart label now uses the whole inside of its
  shape (less room in a diamond or a hexagon), wraps instead of running over
  the outline, and shrinks a little when the words are long, down to 8px. It
  was 14px on one line before, so "Does the text fit inside the diamond
  comfortably?" spilled across the edges.
- **Editing a label behaves.** The text stays centred while you type, the caret
  starts at the end, clicking inside the editable label places the caret rather
  than dragging the shape, and the edit no longer shows a full-box dashed
  outline that spilled outside a diamond.
- Removing a board while one of its labels is being edited no longer leaves a
  render error behind.

## 0.9.0

- **Visio-style shapes**: Process, Decision, Start / end, Data, Document, Store,
  Prepare, Circle and Cloud, from the **Shapes ▾** toolbar menu or
  `CraftBoard.run('add', { type: 'box', shape: 'decision', label: 'Is it clear?' })`.
  A shape is a box with an outline: it moves, resizes, restacks, takes a label by
  double-click, links with arrows, exports and syncs like everything else.
- Server accepts `shape` (and an optional `color`) on boxes.

## 0.8.1

- Close board asks in an in-page `<dialog>`; `window.confirm` could hang or be
  ignored in a sandboxed frame.

## 0.8.0

- Detach (⧉) is undoable: undo removes the torn-off board, redo restores it.
- `origin: { board, at, by }` on every item, kept through sync and packet imports.
- Dead tint CSS removed.

## 0.7.0

- Every sheet is its own world (tint + layers), so sheets can be added: `+` by the
  tabs, or `sheet.add`.

## 0.6.0

- `export` takes ids; right-click → Export selection as PNG.

## 0.5.0

- Sheets as objects: list of `{ id, name, kind, shown }`, tabs drawn from it,
  double-click renames, `sheet` takes an id or a name.

## 0.4.0

- `export` command; item packets (`share` / `import`) with [rules](docs/ITEMS.md);
  sheet tabs instead of a dropdown; plan in [docs/PLAN.md](docs/PLAN.md).

## 0.3.0

- Works under `/craft/wbcraft/` (API beside the page, `WBCRAFT_BASE`);
  `window.CraftBoard` with 22 commands.

## 0.2.0

- Sample board, board JSON format, load/save/open/clear, rotation kept by the
  server.

## 0.1.0

- The board: notes, writing, boxes, ink, pictures, arrows, three sheets, undo,
  live sync, PNG export, CLI.
