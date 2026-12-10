# Status after v181: maps, looks and data

This note answers three questions: what is done, what is not done, and what can
come next. It covers the map layers and the visual work in v181.

## Done

### The map layers

- A **room map** is a board with device tiles, zones and links. **Add missing**
  puts the scan devices on it.
- A **rack map** is **Rack…** on that board: a 19" or 10" frame, U slots,
  mounts, copper and fibre patches, and a PNG.
- An **overall map** is a board of cards. One card stands for one board. The
  card carries the board id, a tone, the device count, a mini map and the first
  problem.

### The overall map, in detail

- **Maps…** makes the overall board and one card for each board.
- **Add missing cards**, **Tidy the cards** and **Save a picture** work from the
  same window.
- A press twice on a card opens its board.
- The card's Properties window reads the board status and offers **Open the
  board**, **Refresh status** and **Remove the card**. It does not edit the
  objects of that board.
- The panel shows `Overall: N boards · M need a look`.
- A renamed board renames its card, unless the card has a name of its own.
- The cards and their mini maps follow a change on another board. The page
  reads the other boards every 2.5 s and paints the cards again.

### The problems that the overall map names

- A device is down.
- A need names a port that is closed on the serving tile.
- A device has a bad check.
- A link touches a device that is down.
- A link end has no object.
- A device is in maintenance.
- A device has no link.
- A port is not in a need.

The tone is red for a down device or a need at risk. It is amber for a bad
check, a down link, a missing link end or maintenance. It is green when the
board is clear. A device with no link and a port that no need uses are shown as
info, not as a fault.

### Looks

- A card is a paper card: a tape label with the board name, a tone line, a small
  map of the board's objects and links, and a foot with the first problem.
- The mini map uses the state colours: green for up, red for down, amber for
  maintenance, grey for a plain object, and a grey-green for a board card inside
  another board.
- The overall window has a three-step flow: Room map, Rack map, Overall map.
- A picture of the whole view is one press: **Save a picture**.

### Checks

- `js/layout.js` is pure: no DOM, no fetch. `tools/layout-test.mjs` has 43
  checks for the summary, the tones, the problem words, the card places and the
  mini map.
- All existing test suites pass: checks, discover, facts, library, MCP, pulse,
  rack and traffic.
- In the browser: made three boards, made the overall map, read the two cards,
  pressed a card twice to open its board, read the card in Properties, tidied
  the cards, and saved the PNG. No page error.

## Not done

- **A real probe.** The https preview blocks the local probe. The pulse and the
  checks still use a stub in a browser test.
- **A mini map in the board export.** A FlowCraft PNG or SVG of the overall
  board shows the frame and the name only. The window's **Save a picture** has
  the mini maps.
- **A real thumbnail.** The mini map is a simple set of boxes and lines, not a
  picture of the board's own labels and badges.
- **Automatic places by state.** **Tidy** uses the board order. It does not put
  the boards with a problem first.
- **A card for the overall map on itself.** The overall board is left out of its
  own card list, so the system cannot show a loop.
- **A lock at the FlowCraft object layer.** The NetCraft windows do not edit the
  objects of a card's board. The generic board tools still move or relabel the
  card frame itself, which is the placement, not the objects.
- **A room and a rack from one press.** A person makes a board, adds devices and
  opens Rack… in three steps.
- **Rack data in the board file.** The rack is kept per board in this browser
  and is not in undo. This was true before v181.
- **A problem for every port.** "A port is not in a need" counts the ports of
  the board against the ports that needs name. It does not say which service
  should use a free port.

## What can come next

### Data

1. A real thumbnail from the board render, kept as a small image on the card.
   Then a board export keeps the picture.
2. A layout order by state: down, at risk, then clear.
3. A time in state on each card, from the facts that the tiles already hold.
4. A room and a rack template: one press makes the two boards and their cards.
5. A problem filter: show only the cards that need a look, with a count.
6. A card for the pulse: how many devices answered in the last hour.
7. LLDP and SNMP neighbours from the probe, so the links can come from the
   network and not only from a person.
8. A scheduled scan and a scheduled pulse, with a line in the record.
9. An alert rule with one webhook, such as "a device that answered for seven
   days is now down".
10. A rack summary on the room card: the used U and the free U.

### Looks

1. A presentation mode that hides the ribbon, the shapes dock and the tabs, and
   shows only the overall map.
2. A soft shadow and a paper fold on each card, in the same look as the windows.
3. A thin state strip on the top edge of a card: green, amber or red.
4. A sparkline of the last pulses under the card foot.
5. A hover card on a board card: the board name, the problem rows and the last
   scan time.
6. A zone colour on the mini map, so a room card shows its sites.
