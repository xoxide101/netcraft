# Review of v169

Three things: a Clear that starts a clean record, the closed ports on the device
card, and words on the buttons of the History window. A code review follows.

## 1. Clear

The button worked, but it left the record half dead: `recordScan()` keeps the
last signature of a scan (in memory and in `localStorage`), so after a Clear the
next poll with the same addresses and ports wrote nothing. The window said "no
scan is in the record yet" for ever, and no one could tell why.

*Fix:* Clear now drops the signature, the stored key and the closed-port cache,
hides the last query result, and says "The next poll starts a new one." The next
poll writes the first line.

The card also got a Clear of its own: **Clear** next to the closed ports of one
device clears the history of that device only, after a confirm. It removes the
closed rows and the open and close lines, and keeps the open ports.

## 2. Closed ports on the card

Under **Open now**, the card shows the ports that stopped answering, from the
record, as hollow squares. The hover names the day: "port 9000 · closed 10 Dec".
Up to 20 squares, then a `+N`. The record is read once and kept in a small cache
by address, so the card draws at once and the frame stays cheap.

A port closes in a scan, and the card says so on the next poll. A port that was
never open in the record does not appear.

## 3. Words on the buttons

The History buttons were marks with a name only on a hover. That is fine for a
row of six panel marks; it is not fine for **Clear**, which cannot be undone.
The window now uses a button with a mark and its word: Run, Copy, Refresh, Save
the file, Clear. Clear is red. The black board keeps a light red.

## 4. The bugs the review found

The first pass of this review was too kind. An independent audit found four
real faults, and they are fixed in this version:

1. **The record could vanish.** `open()` had no single flight: two callers that
   started together each built a database and the last one won, so a scan that
   raced a card or the History window wrote into a copy that no one kept. *Fix:*
   one `opening` promise. A Node test now records two snapshots and reads the
   summary at the same moment; one record survives.
2. **A failed write blocked the scan for ever.** `recordScan()` saved the scan
   signature before the write. *Fix:* the signature is saved in `.then()`, after
   the write, with an in-flight guard.
3. **The lines were not in the transaction.** Event rows were inserted after
   `COMMIT`, so a crash in between left a poll without its changes. *Fix:* the
   rows go inside the transaction. The claim is now true.
4. **`DROP TABLE port` broke the window until a reload.** *Fix:* the query box
   refuses `DROP`, `ALTER` and `DETACH` with a clear message, and puts the
   schema back after any other write.

Smaller fixes: a poll with no change is still saved (the poll count is true), a
`pagehide` writes the file, the closed squares have an `aria-label`, and dead
code (`wipe`, `close`, an unused `sample` field) is gone.

The test expected two closed ports for `.41` where the truth is one; the test
was wrong, not the code. It now checks the one, and that the open ports stay.

## What I checked

- `node --check` on both scripts; `node tools/facts-test.mjs` passes 20 checks,
  including: `closed()` names port 9000, `forgetPorts()` removes the one closed
  port of `.41` and the open ports stay, a refused `DROP`, and two callers at
  once that keep one record.
- In the page (v169, sample board, record seeded with `192.168.1.1` and port
  9000 closed on 10 Dec):
  - the card shows `Closed 9000 Clear`, the square title reads
    "port 9000 · closed Dec 10";
  - the card Clear asks "Clear the port history of 192.168.1.1?", and then the
    group hides and `closed()` returns 0 rows;
  - the History window shows the five words, Clear asks its question, the counts
    go to 0, the query result hides, and `netcraft.recordSig` is gone.
- No page error.

## Code review

### Good

- `facts-db.js` has no DOM and takes the engine as a parameter. That is why the
  record can be tested in Node in one second, and it is the reason the
  `present` bug was found before a person saw it.
- One transaction per snapshot, lines included. A half-written poll cannot
  happen.
- The record is a diff, not a copy: a poll that changes nothing writes one
  `poll` row and nothing else.
- Every change to the board still goes through `status`; the record reads the
  scan, it never writes to the board.

### Fixed in this version

- **Clear left the signature.** A stale signature made the record look broken.
- **A `present` reset read too early** (v168) wrote a "came back" line for every
  device on every poll.
- **The port went to the wrong end** of a conversation in the capture import
  (v166): the client had the server ports.

### Open, in the order I would take them

1. `record()` does one `INSERT` per port inside the transaction. At 254 devices
   with 20 ports each that is 5,000 statements on the first poll; it took about
   90 ms here, so it is fine now, and it is the first thing to change if a
   person scans a /16.
2. `saveLater()` writes the whole file on every change. At 36 kB empty and about
   200 kB after a month, that is cheap. A year would want a cap on `event`.
3. The record keeps the scan name only. A name typed on the card lives on the
   tile, so the record cannot answer "what did I call this box".
4. ~~`run()` lets a person run any SQL, including `DROP TABLE`.~~ Fixed: `DROP`,
   `ALTER` and `DETACH` are refused. `DELETE` and `UPDATE` still work, which is
   enough to fix a wrong row.
5. The capture worker sends the whole JSON result in one message. A capture with
   50,000 conversations would build a 5 MB object; the row cap (400) keeps the
   rows small but not the pairs list.
6. `capture.js` has no worker restart on a crash: a second press starts a new
   worker, which is correct, but the first one is only stopped by `terminate()`
   on a timeout or a finish.

None of these blocks a user today. They are written down so the next change does
not have to find them again.
