# NetCraft MCP

A small server that lets an AI client read and change one NetCraft board file.
No dependencies. It speaks MCP over stdio: one JSON-RPC 2.0 object on a line.

## Start it

```
node mcp/server.mjs --board /path/to/netcraft-board.json
```

`NETCRAFT_BOARD` works in place of `--board`. With neither, it uses
`./netcraft-board.json` beside the folder you start it from.

The board file is the app's own JSON export: **File → Export → JSON**, or
`CraftBoard.run('board.save')` in the browser console. The shape is:

```
{ "format": "wbcraft.board", "version": 1, "savedAt": "...",
  "board": { "id": "...", "name": "...", "items": [ ... ] } }
```

A bare `{ "items": [...] }` is accepted and stays in that shape. If the file
does not exist, the server starts with an empty board and writes the file on
the first change. Every write goes to a temp file and is then renamed, so a
crash cannot leave half a board.

The server writes only that file. It does not touch the app, the network or
anything else on disk.

## Tools

| Tool | Does |
| --- | --- |
| `board_summary` | counts: items, devices, links, needs, and each type |
| `list_items` | the items, optionally one type; at most 200 |
| `get_item` | one item as JSON, by id |
| `add_note` | add a note with `text`, `x`, `y` |
| `move_item` | move an item to `x`, `y` |
| `link_items` | link `from` to `to` with `label`, `port`, `why`, `dep` |
| `export_needs` | the links with `dep`, `port` or `why`, as CSV |

A bad argument comes back as an MCP tool error with a clear sentence
(`isError: true`), not as a crash. An unknown method is JSON-RPC `-32601`.

## Client config

For a client that starts MCP servers from a JSON file, for example:

```json
{
  "mcpServers": {
    "netcraft": {
      "command": "node",
      "args": [
        "/path/to/netcraft/mcp/server.mjs",
        "--board",
        "/path/to/netcraft-board.json"
      ]
    }
  }
}
```

Then ask the client for a `board_summary`, or for the needs:

> List the devices on the board, then export the needs as CSV.

## Test

```
node tools/mcp-test.mjs
```

It starts the server on a temp board and checks initialize, tools/list, a
summary, two notes, a bad link, a good link, the needs CSV, a move, an unknown
method and the file on disk.

## Limits

- It sees only the board file. It does not start the app, poll a network or run
  a scan.
- The file is the source of truth. If the app is open and saves later, the app
  wins for the fields it writes.
- A note is a simple object: `text`, `x`, `y`, `w`, `h`. Text is capped at
  4,000 characters, and a list at 200 items.
- Run one server for one board file at a time. Two writers have no lock: the
  last write wins.
- A file that is not JSON, or has no item list, is read as an empty board. Keep
  a copy before you point the server at an unknown file.
