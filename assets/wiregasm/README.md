# Wiregasm assets

These files come from the npm package `@goodtools/wiregasm` (Wireshark compiled
to WebAssembly). NetCraft uses them to read a `.pcap` or `.pcapng` file in a
worker and turn its conversations into import rows.

| File | Size | Use |
| --- | --- | --- |
| `wiregasm.js` | 369 kB | The Emscripten loader |
| `wiregasm.wasm` | 73 MB | Wireshark and its dissectors |
| `wiregasm.data` | 3.0 MB | Wireshark's data files |

License: GPL-2.0-or-later, like Wireshark. The full text is in `LICENSE`. These
files are not NetCraft's code; if you give NetCraft to someone else, this folder
and the LICENSE go with it.

## How they got here

```sh
npm install @goodtools/wiregasm
npm run fetch-wiregasm     # copies the four files from node_modules to here
```

The page fetches them only when a person chooses a capture file, so a board
without a capture never pays for them. The first load takes about 30 to 60
seconds on a local server; the browser caches the file after that.

To leave the 73 MB out of a small copy, remove `wiregasm.wasm` and
`wiregasm.data`; the Import window then says that the engine is not here.
