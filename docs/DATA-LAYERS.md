# Data layers: what NetCraft knows and where it came from

A network map gets hard when a fact has no source. "Port 3306 is open" can come
from a scan at 09:12, from a person who typed it, or from a capture of last
night's traffic. The three mean different things, and a troubleshooting answer
must say which one it used.

This note sets out the layers, the rule for a conflict, and how a dependency
edge uses them. It uses two QNAP boxes as the example: `192.168.43.8` and
`192.168.43.41`, both with MySQL and containers.

## The five layers

| Layer | Name | Who writes it | Example | Can be wrong? |
| --- | --- | --- | --- | --- |
| 1 | **Heard** | The scan (PluginsCraft), each poll | `3306` answers on `.8`; TTL 64; loss 0 | Yes: a firewall can hide a port |
| 2 | **Seen** | The board, from the polls | `3306` first open on 3 Dec; `9000` closed on 8 Dec | Yes: only as good as the polls |
| 3 | **Worked out** | NetCraft, from 1 and 2 | role "database", state "up", this is the gateway | Yes: a guess from a port number |
| 4 | **Said** | The person | name "QNAP-41", "holds the web containers", this tile needs that one | No, but it can go stale |
| 5 | **Outside** | An import or a capture | `192.168.43.8,8080 3306,"capture: 4.2 MB, 610 frames"` | Yes: a capture is a moment |

The board is a sixth thing, but it holds no truth: tiles, colours, badges and
links are made again from layers 1 to 5 on every paint. A tile you move is a
board fact (position), not a device fact.

### Rule for a conflict

A fact never overwrites a fact from a higher layer without a word from the
person:

- A scan may add a port. It may not remove a port a person typed.
- A scan may set a name only when the device has none, or when "Replace the
  names the scan already has" is on.
- A capture may add a port and a comment. It may not change a name or a role.
- A person may always change anything. Undo takes it back.

Every fact carries three things: the value, the source (`scan`, `said`,
`import`, `capture`) and the time. The card shows the time for a port and for a
name when they differ. "Seen 3 Dec, not in the last poll" is a different answer
from "never seen".

## Ports are edges, not properties

A port is the only place where three views meet:

| View | Question | Where it comes from |
| --- | --- | --- |
| Open | Does something answer on this port? | Scan |
| Talking | Who talks to it, and how much? | Capture (conversations) |
| Needed | Which thing breaks if it stops? | The person, or a capture |

So a device record keeps the port as a small object, not a number:

```js
ports: [3306, 8080],
portSeen: { "3306": "2026-12-03T09:12:00Z" },   // first day open
portSpeeds: { "3306": ["1G"] },                  // optional, from the person
```

A port that closes stays in `portSeen`, so the card can say "closed 8 Dec,
open for 5 days". That is the "Draw closed ports" follow-up.

## A dependency is a link with a reason

The board already makes a link with `connect` (`from`, `to`, `line`, `ends`).
A dependency is that link with four more fields, and nothing new in the engine:

```js
{ type: 'arrow', from: 'tile-app', to: 'tile-qnap-8',
  dep: true, port: 3306, proto: 'tcp', why: 'web app database', source: 'said' }
```

Read it as "the app needs port 3306 on QNAP-8". The arrow head is the thing that
is needed; the tail is the thing that needs it. That direction is the one a
troubleshooting answer walks:

1. The web app is slow. Press the app tile, press **Impact**.
2. Impact lists the direct needs: `3306 on 192.168.43.8`, `8080 on .41`.
3. If `.8` shows failing, the answer is "the app needs .8:3306, and .8 fails".
4. A capture from the app host can confirm that the app really talks to `.8`,
   and how many bytes. That turns a said fact into a seen flow.

Three views fall out of the same edges, and they are cheap to build:

- **Impact** (one tile): everything below it, one hop first, then two.
- **Path** (two tiles): the shortest chain of needs between them.
- **Single points**: a tile with two or more dependents and no second copy of
  its port. Your two QNAPs are the case: if both serve 3306, neither is a single
  point; if only `.8` does, `.8` is.

## The QNAP example, layer by layer

| Fact | Layer | How it is used |
| --- | --- | --- |
| `.8` answers 22, 8080, 3306 | Heard | Port squares, role guess "database + admin" |
| `.41` answers 22, 8080, 9000, 3306 | Heard | Role guess "database + containers" |
| `3306` on `.41` is a copy of `.8` | Said | The dependency arrow .41 → .8, with `why: replica` |
| The web container talks to `.8:3306`, 4.2 MB | Outside (capture) | Confirms the edge; the card shows the byte count |
| `.8` was down 4 minutes on 6 Dec | Seen | A downtime record; the card can say "down 4 min" |
| "These two are my database tier" | Said | Group, colour, one board |

What this buys you in a fault: the scan says *what* is down, the capture says
*who* was talking to it, and the said edges say *what else* will break. One
answer, three sources, each one named.

## What this needs in the code

Nothing large. The order that keeps every step shippable:

1. Keep the source and the time on each port fact. Today `portSeen` has the
   time; add `portClosed` for the day a port stops answering. No new window.
2. Draw the closed ports on the card as hollow squares with the date, and give
   the card a **Clear port history** press. (This is the "Draw closed ports" and
   "Clear port history" follow-up.)
3. Add `dep`, `port`, `why` to a link. The Connect window gets one choice,
   "Kind: cable | needs". A needs link draws dashes. **Done in v172.**
4. Add **Impact** to the device card: a list of dependents, one and two hops,
   with the ports. Reuse the fan-out walk that already exists. **Done in v172.**
5. Let a capture add a needs edge when a person presses "This talks to that"
   on a pair in the note. The pair data is already there. **Done in v173: the
   capture offers Needs… on a pair, asks first, and stores it as said.**
6. Keep a poll digest: one line per poll, "09:12 up 8, down 1, new port 3306 on
   .41". **Done in v172, in the History window; the panel line is open.**

## What it must not do

- It must not guess a dependency from a capture alone. Traffic once is not a
  need. Show it, ask, then store it as `said`.
- It must not let the scan erase a said port, name or edge.
- It must not show a derived value (state, role, impact count) as if it were
  measured. The card says "guess" where NetCraft guessed.
