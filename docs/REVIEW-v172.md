# Review of v172: needs, Impact, capture links, poll digest

## What changed

| Area | Change |
| --- | --- |
| A link | `dep`, `port` and `why` in `js/commands.js`, so a link can say a need. A need is dashed. The link window shows them. |
| Connect window | **Kind: Cable \| Needs**. Needs takes a port and a reason, draws the arrow from the tile that needs to the tile that is needed, and calls it "needs 3306". A cable and a need can join the same pair. |
| Card | **Impact**: the tiles that need this one, one and two hops, with the port and its state now (open, closed, not open). An empty list says how to make one. |
| Capture | **Draw N links** after a capture. Pairs become dotted links with the ports, bytes and protocol. Conversations on the same pair make one link. |
| Record | `polls()`: one line for each poll with its count of changes. The History window shows the last 12. A poll time is written once. |
| Live record | One line per poll, not one per change. A repaint of the same scan writes nothing; a new poll writes a line even when nothing changed. |
| Empty states | The History window and the card say what an empty list means, including that sample data is never recorded. |

## Findings

### 1. The 60-day trim hid a test that looked right

The first live proof used a made-up poll time of February 2026. The new poll row
and its events were deleted by the same transaction's 60-day trim, while `dev`
and `port` stayed. The record then read "1 device, 2 ports, 0 polls". The trim is
correct; the test was wrong. The second run used a time 10 minutes before now,
and the poll, its two changes and the later close all stayed.

### 2. The capture drew one link where the button said two

The test capture holds two conversations between `10.0.0.5` and
`192.168.1.1`: port 53 and port 80. The first version drew the first and skipped
the second as "already linked", so the button said "Draw 2 links" and one
appeared. Now the pairs are grouped first: one link, both ports in its words
("port 53, 80 · 270 B · udp/tcp"), and the button says "Draw 1 link".

### 3. A signature is the wrong key for a poll

`recordScan()` used to keep a signature of the last scan in `localStorage` and
skip an identical one. That is why the record had no quiet polls, and why the
digest could not be true. The scan's own time (`data.at`) is the right key: it
names the poll, so a new poll is new even if the picture is the same, and a
repaint is not. The record also refuses a second row for the same `at`, so two
callers cannot make a duplicate.

## What I checked

`node tools/facts-test.mjs`: 24 checks, all pass. New checks: one digest line
per poll, a count of changes in a line, a quiet poll as a line, and no digest
line on an empty record.

In the browser (Chromium, local server, `netcraft.js?v=172`):

1. **Live record.** The scan endpoint was answered by a stub inside the browser;
   the real poll path (`refresh` → `paint` → `recordScan`) ran unchanged. First
   poll wrote one poll line with 2 changes. The same poll again wrote no line.
   A new poll time with port 3306 gone wrote one line with 1 change, and the
   record held the closed port. After a reload the record still had 4 polls,
   4 devices and the closed port.
2. **Needs.** Two tiles, the Connect window, Kind: Needs, port 3306, "web app
   database". The stored arrow was
   `{ dep: true, port: 3306, why: 'web app database', dash: 'dashed',
   label: 'needs 3306' }`. The card of the needed tile read
   "Needed by · Web app · port 3306 · closed" after the port closed.
3. **Capture links.** `shots/test.pcap` was read in the Import window
   ("2 addresses from 4 packets, 2 conversations"), **Draw 1 link** was visible
   and made one dotted arrow `port 53, 80 · 270 B · udp/tcp`.
4. **History.** The window showed 4 polls, 4 devices, 6 open ports, 1 closed
   port, 12 changes, and a digest of four polls (1, 8, 1 and 2 changes).
5. **Empty states.** The History window's own **Clear** button, then the
   confirm: every count went to 0, the window said "The record is empty…", and
   each list said what it meant ("No poll yet", "No port has closed…"). A live
   poll after that wrote the first line again, so Clear resets the live path.
6. **A cable** made after the change had no `dep`, `port`, `why`, `dash` or
   label, so the plain link is unchanged.
7. **No page errors** after a reload of the v172 page. The only console lines
   were the static server's 501 for `POST server/api.php`, which is expected
   with no PluginsCraft server.

Screenshots: `shots/v172-map.png`, `shots/v172-card-impact.png`,
`shots/v172-history.png`, `shots/v172-history-empty.png`.

## Still open

- No real PluginsCraft server was available. The live path was tested with a
  stubbed `scan.state` answer in the browser, not with a real scan.
- The digest counts changes by the poll's exact time. If a server sends a time
  with a different offset or a coarse value (whole seconds), two polls in the
  same second are one line. The page uses `data.at` when it is a number, else
  the read time in milliseconds.
- **Path**, the single-point list, and a capture that asks before it stores a
  need are not built.
