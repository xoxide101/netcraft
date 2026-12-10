# Review of v173: poll time, Path, Debug, capture needs

## What changed

| Area | Change |
| --- | --- |
| Poll time | One reader for a time: seconds, milliseconds or an ISO string. A poll is stamped with the time this page read it, not the scan time, so an old snapshot still makes a new, quiet poll. Repaints of one snapshot write nothing. |
| Path | A window (panel or Network tab) shows the shortest chain of needs between two tiles, one row a hop, with the port and the reason. It selects the chain on request. |
| Capture needs | A capture pair with two tiles gets **Needs…**. It asks first, then stores the need as a said fact (`source: said`, `why: from a capture`). The row says **Said** after that. |
| Digest | The panel shows the last hour: "3 polls · 13 changes". It follows the record, including Clear and a port-history Clear. |
| Debug | A window with the newest 15 lines, a digest by kind, a filter, the whole log in a scroll, Copy, Save and Clear. The last 160 lines persist in this browser. |
| Flow | A five-stage strip (Scan, Sort, Record, Map, Log) in the panel and in the Debug window. A dot crosses it when a line is written, and the stage lights up. Reduced motion turns it off. |
| Log | The scan ask and answer, the sort, the record write, the map, imports, captures, needs, a path, and every failure. Console output is a switch, off by default. |

## Findings

### 1. A poll time in seconds landed in 1970

The server's time can be seconds (PHP), milliseconds or an ISO string. The card
turned seconds into milliseconds, but the record used the raw number: a poll in
seconds showed 1970 in the card and was trimmed as older than 60 days by the
record. One `stamp()` now reads all three, and `ago()` uses it too.

### 2. The poll time was the scan time (found by the audit)

The poll row took `data.at` — the scan time. A server that has not scanned for
two hours answers with the same old time, so every Refresh wrote a poll two
hours old, and the panel digest said "no poll yet" while two polls existed. The
poll time is now the time of the read: the read happened now, whatever the
snapshot says. The device and port dates still come from the scan, through the
device's own `at` and `last`. A repaint of one snapshot writes nothing, because
the snapshot object is compared, not a time.

### 3. Two polls in one second were one line

`record()` refuses a second poll with the same time. With a time in whole
seconds, a manual Refresh inside that second was lost. A read time that is not
newer than the last steps one millisecond forward.

### 4. A capture link pointed the wrong way

The head of a capture link should be the side that answers on the port. The
comparison chose the opposite side, so the arrow pointed from the server to the
client. Found in the v173 test of "Needs…": the dialog asked whether the gateway
needs port 53 on the client. Both the drawn link and the asked need now put the
head on the side that serves more of the ports. Checked: client → gateway.

### 5. A need could be asked for twice

The capture list did not look at the links already on the map, so a second press
added a second dashed arrow with the same words. The row now checks for the same
pair and port and says **Said**, disabled.

### 6. A path select drew `[object Object]`

The first version of the Path selects passed `{ value }` as a child of `el`,
which appends `String(object)`. The value is now set on the element after it is
made.

### 7. The debug time column wrapped

At a 12-hour locale, "03:16:42 PM" broke over two lines. The log now prints a
24-hour time, and the column does not wrap.

### 8. The race test depended on the old duplicate-time rule

The test for two callers at once recorded two different port lists under one
poll time, and expected the second to win. With the new rule, the second call is
the same poll and is refused, so the test failed. The test was wrong: it now
records the same device under two times, so the order they finish in cannot
change the answer, and it also checks that a repeated poll time is refused.

### 9. The digest did not follow Clear (found by the audit)

The History **Clear** emptied the record but left the panel at "3 polls · 13
changes". Clear now refreshes the digest, and so does a port-history Clear on the
card.

### 10. Path opened with one tile twice (found by the audit)

With one tile selected, From took it and To fell back to the second tile in the
board, which could be the same one. The To list now leaves out the From tile.

### 11. A capture need had no source (found by the audit)

The need said `why: from a capture`, but `DATA-LAYERS.md` asks for the source of
every fact. The link carries `source: said`; the link window shows it.

### 12. The Debug window redrew on every line (found by the audit)

A burst (an import, a capture and a record together) redrew up to 415 rows for
each line. The redraw is now one frame at a time, and the log is saved on
`pagehide`, so the last lines of a burst survive a close.

## What I checked

`node tools/facts-test.mjs`: 26 checks, all pass. New: a poll time is written
once, and a refused repeat leaves the poll count alone. The race test now uses
two times (finding 8).

In the browser (Chromium, v173, local server):

1. **Poll time.** A stubbed `scan.state` with `at` two hours old, and a refresh:
   the poll was stamped `20:26:16.323Z`, the read time, not two hours earlier.
   Two repaints (Facts on and off) left the poll count at 1. A second refresh
   made `20:26:20.333Z` with 0 changes. Two reads with one whole-second `at`
   made `…04.000Z` and `…04.001Z`.
2. **Digest.** "Last hour: 2 polls · 5 changes" after the reads. The History
   **Clear** then read "Last hour: no poll yet. A scan adds one line for each
   read."
3. **Debug.** 15 newest lines, the digest by kind, the time column in one line,
   and the 24-hour time. The errors listed were the static server's 501 for
   `POST server/api.php`.
4. **Path.** Web app needs 3306 on QNAP-8, QNAP-8 needs 631 on Printer: two rows
   and "2 hops". With only the Printer selected, From was Printer and To was a
   different tile.
5. **Capture need.** Client → gateway on port 53, the confirm text, and the
   stored link `{ dep: true, port: 53, why: 'from a capture', source: 'said' }`.
   The row then said **Said**.
6. **No page errors** on load or after the actions.

Screenshots: `shots/v173-panel.png`, `shots/v173-debug.png`,
`shots/v173-path.png`, `shots/v173-import-need.png`.

## Still open

- No real PluginsCraft server was available. The scan answer was a stub in the
  browser; the poll path itself is unchanged.
- The log keeps 400 lines in memory and 160 in the browser. A very busy hour can
  push an older fault out.
- `netcraft.js` is now about 8,900 lines and one `start()` closure owns the
  record, log, digest, flow, Path and Debug. A split into a log module and a
  window module is the next structural step; it is not needed for any feature
  here.
- **Path** follows needs only, not cables. A chain that crosses a cable is "no
  path", which is the design: a cable is not a need.
