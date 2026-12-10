# Review of v180: the pulse log, the switch and Pulse all

v180 keeps the last 100 pulses, shows how many are ok, warn or bad, adds a
pulse switch, keeps the last answer in the card, lists the log, and reads every
device in one run.

## What is new

- **The log.** `js/pulse.js` has `cleanPulse`, `addPulse`, `pulseCounts` and
  `lastPulseFor`. One entry is one device at one time: its tone, its rows, its
  name and its address. The log holds the newest 100.
- **Storage.** The log is in `localStorage['netcraft.pulses.<board>']`, so two
  boards do not mix. A bad entry is dropped. A full storage drops the save, not
  the pulse.
- **The panel.** `14 of 100 kept · 14 ok · 0 warn · 0 bad`, under the View
  buttons. A press opens the history.
- **Pulse history.** A window with every stored pulse, newest first: time,
  device, tone and acks. A filter shows all, ok, warn or bad.
- **The card.** It opens with the last pulse of that device: `Last pulse 2 s ago
  · ok`, with the rows. A new pulse replaces it and goes into the log.
- **Pulse: on / off.** The switch hides the pips and the live line. The log
  stays. The choice is in `localStorage['netcraft.pulseOn']`. The card and the
  panel follow the switch at once.
- **Pulse all.** A window with one row for each device, three runs at a time, a
  Stop button, and `This run: 13 ok · 0 warn · 0 bad`. Each answer goes into the
  log. The rows change in place, so Stop keeps the focus.

## Faults found and fixed in this build

- `1 of 1 acks` in the Pulse all list. It now says `1 of 1 ack`.
- The card's pulse button lost its words in v179 (`markify` keeps the icon and
  drops the text). It is a plain labelled button.
- Every paint flashed every pip, so a selection looked like new data. The ack
  now runs only when the live set or its last answer changes, and the class
  clears at the end of the animation.
- The switch did not reach an open card or the panel's Pulse all button. Both
  follow it now.
- A failed run could leave Pulse all busy for good. The run has a `finally`.
- The Pulse all window rebuilt its body for each answer, which lost the focus
  and the scroll. It builds once and changes the rows in place.

## Checks run

- `node --check js/netcraft.js`: pass.
- `node tools/pulse-test.mjs`: 32 of 32 pass, including the 11 log checks.
- The other suites still pass.
- In the browser, with a stubbed `/ping` and `/tcp`:
  - The switch off gave 0 pips, a hidden live line and `netcraft.pulseOn = 0`.
    The switch on gave 11 pips again.
  - With the card open, the switch off disabled its pulse buttons and showed
    the note; the switch on put them back.
  - One pulse in the card gave `1 of 100 kept · 1 ok · 0 warn · 0 bad`. A
    second open of the card gave `Last pulse 2 s ago · ok` with both rows.
  - The history showed 28 stored pulses and `28 of 100 kept · 15 ok · 13 warn ·
    0 bad`. The Ok filter showed 15 rows.
  - Pulse all read 13 devices. The window showed `2 of 2 acks` for each,
    `This run: 13 ok · 0 warn · 0 bad`, and the log count rose to 41.
  - A selection left 0 pips in the ack state.
  - A reload kept the count and the switch state.
  - No page error.

## Not tested

- A real probe. The https page blocks the local probe, so the answers were
  stubbed.
- The 100 cap in the browser. The unit test fills 120 entries and checks the
  cut.
- A mixed run (ok, warn and bad in one Pulse all) in the browser. The tones are
  unit-tested.
- A full or blocked `localStorage`.
- The Stop button in the middle of a slow run.

## Still open

- A pulse on a schedule, with a line in the record.
- A CSV export of the log.
