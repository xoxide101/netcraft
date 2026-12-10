# SQLite assets

These files come from the npm package `sql.js` (SQLite compiled to WebAssembly).
NetCraft uses them for the local record behind the **History** window: polls,
ports, and the day each one opened or closed.

| File | Size | Use |
| --- | --- | --- |
| `sql-wasm.js` | 48 kB | The Emscripten loader |
| `sql-wasm.wasm` | 648 kB | SQLite |

License: MIT. The text is in `LICENSE`.

## How they got here

```sh
npm install sql.js
cp node_modules/sql.js/dist/sql-wasm.js node_modules/sql.js/dist/sql-wasm.wasm assets/sqljs/
```

The page loads them on the first scan, not at page start. The database file sits
in IndexedDB and is written 1.5 seconds after a change. A copy without this
folder still draws the map; the History window then says the record did not
load.
