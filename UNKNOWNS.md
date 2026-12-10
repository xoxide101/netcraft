# Unknowns

Every open point stays here until it is answered. Nothing is dropped because the
build is a prototype. Each line says what would close it.

## Needs your server

- **Real PluginsCraft is untested.** The panel has run against a fake server
  that answers `scan.state`, `scan.start` and `scan.stop` with the same fields
  (6 devices, one down, one of no known type; a 60-address job). It placed the
  right tiles, colours and shapes, showed the scan progress, and stopped a job.
  The real API on `.8` or `.41` is not reachable from this workspace. Closed by:
  one run on your server with the panel open.
- **The shape of `ranges` and `ports` is unconfirmed.** The panel sends one
  entry for each address row (`192.168.43.1-192.168.43.50`, `192.168.43.0/24`,
  or one address) and the ports as a list of numbers, with port ranges taken
  apart first. An empty list lets the server keep its own choices. The real
  server never answered here. Closed by: one scan on your server that shows the
  addresses and ports it used.
- **A big port list may be slow or refused.** NetCraft sends up to 4096 ports in
  one `scan.start`. A /24 with 4096 ports is 1,048,576 probes, and the server
  slices the work. The server may have a lower cap of its own. Closed by: the
  largest list your server takes, then a limit in the panel.
- **The port sets are NetCraft's lists.** The names and numbers in Major, Web,
  Remote, Files, Print & AV, Database and Extended are chosen here, not by
  PluginsCraft. A port that matters on your network may be missing. Closed by:
  adding it to a group of your own, or a set the server sends.
- **A scan runs on the server, not the page.** Closing the tab does not stop it;
  the panel finds it again through `scan.state` when it comes back. Stop only
  works while the page is open. Closed by: decide if that is enough.
- **`?api=` with a full URL on another host is untested.** It has only been
  used with a path on the same host. Closed by: one run with a full URL.

## Device identity

- **A device with no MAC is keyed by its address.** It loses its tile when DHCP
  moves it. Closed by: decide if such a device should be hidden, or keyed by
  name.
- **Two devices with the same MAC become one key.** A scan that reports a
  duplicate MAC puts both on one tile. Closed by: a scan-side check, or an
  order suffix on the second key.
- **A randomised MAC looks like a new device.** Phones that rotate their MAC
  make a new tile each time. Closed by: a rule on the first byte (locally
  administered bit) and a decided policy.
- **A renamed device breaks adoption by label.** Tiles are now linked by the
  `device` key, so this only affects an old, unlinked board. Closed by: nothing;
  note it and move on.

## Objects and undo

- **"Since" starts at the first poll that NetCraft saw.** It is not the real
  start of the outage; it is when this browser first recorded the state. A
  cleared board starts the clock again.
- **The change list holds six entries.** Older changes fall off.
- **Failed checks come from the server.** If PluginsCraft does not send
  `status.checks`, the card has no row for them. NetCraft does not run its own
  checks.
- **Maintenance mode is per tile, not per server.** It does not tell
  PluginsCraft to stop polling; it only changes the colour, the label and the
  reading on that object.

- **The record is as fresh as the last poll.** With no server, a tile shows the
  record it holds, and the card says so. It does not say what the network does
  now. Ports, state and uptime are a snapshot; only an open scan changes them.
- **A record is capped at 4 KB.** 128 ports and 8 IPv6 addresses are kept; the
  rest is dropped.
- **The record holds what the scan sends.** The maker from the MAC table is
  worked out when it is shown, not saved, so replacing the table also changes
  the makers on old tiles.

- **Hidden writes are not undoable.** Linking a tile, adopting a tile and
  forgetting a link change no pixels, so they use `status` and stay out of the
  undo history. Visible work is normal commands and undoes as expected. Closed
  by: a decision that hidden writes should undo too.
- **One device on two boards is two objects.** The board owns the object, so
  the same device drawn twice keeps two layouts. Closed by: decide if a shared
  device list is wanted, or if this is correct.
- **The scan owns the stencil only until you choose another.** A device tile
  follows its guessed shape (`server`, `router`, `switch`, `firewall`,
  `workstation`). If you pick any other shape by hand, the scan leaves it. A
  tile you force back to `process` will be re-guessed on the next paint. Closed
  by: a “locked look” flag on the object, if that turns out to matter.

## PluginsCraft scan

- **88 answered, 76 devices.** The hit set is counted before the merge by MAC
  and before a later silence. Closed by: a per-pass hit set, counted at the end.
- **`device.watch` skips the target rewrite** while a job runs. Closed by:
  write the union of job addresses and kept/watched devices.
- **`scan_build_oui()` returns early** when `data/oui.json` exists. Closed by:
  a version field, then a rebuild on both servers.
- **MA-M and MA-S maker prefixes** are not read: only 24 bits are looked up.
  Closed by: normalise the prefix, then look up 36, 28, 24.

## Map and UI

- **One network card per device.** The scan sends one address and one MAC, so a
  token such as `{mac:2}` reads blank. The tokens are ready for a scan that
  sends a list; the map will not invent a second card.
- **The port table does not know port names.** It fills from the open ports the
  scan found, first to last. It cannot say which port on the switch a link uses.
- **The health score is NetCraft's own polling.** One sample per poll, at most
  one in twenty seconds. It does not read the server's checks or its uptime
  numbers, and a closed tab adds no samples. Closed by: use `status.up24` when
  the scan sends it.
- **There is no report page yet.** The score and the last 100 ping samples stay
  on the object, so a report can read them, but nothing lists them across the
  board. Closed by: a report page that sorts devices by score.
- **A port is a square, not a cable.** A line can now end on a square, and the
  card reads it as `port 7`. The square still has no name of its own and does
  not know the device at the other end. Closed by: a port record with a name and
  a link, filled from the switch or from you.
- **A 50 by 50 table is a dot matrix.** A cell is at least 1 px, so the biggest
  tables read as a dense block: you see the green open ports, not each square.
  Closed by: a zoomed table view, or a bigger tile for big tables.
- **Only the router has a port face of its own.** A router starts with 2 across
  by 3 down; a switch, a firewall and the rest start with no table. Closed by: a
  face for each type, once you see what the devices in your rack need.
- **The table is capped at 50 by 50.** A server with more ports than 2500 needs
  a second object. Closed by: a raised cap and a slower paint, if it is needed.

- **The host name is one field, not a list.** A device has one host name. A
  second name from another source replaces nothing: the scan wins, then the
  import, then your words. Closed by: a list of names, if a device needs more
  than one.
- **The status screen has no host column.** The host name shows in the device
  card and in the Properties window. Closed by: a column in the status list.
- **A bend is a straight part, not an elbow.** The line joins the bends with
  straight segments. Two bends make a corner; one bend makes a slant. Closed by:
  an elbow router between the bends, if the slants are not wanted.
- **The saved badges live in this browser.** They are in localStorage, not in
  the board file, so another person on the same board does not see them. Closed
  by: a saved badge list on the board, or a small file to share.
- **A saved badge is a copy, not a link.** Change the saved badge and the copies
  on the tiles keep the old look. Closed by: a badge that names a saved badge.
- **Fan out shows the wires that are glued to the device.** A wire that only
  passes near the device is not in the fan. Closed by: a rule that also takes
  the wires whose route passes through the device.
- **Fan out does not zoom the map.** It draws its own view over the board. The
  board keeps its own zoom and place.
- **A pin is a drawn circle with a cross.** It is a box with `shape: 'pin'` and
  `pin: true`, 22 px wide, with no words. The drawing is one path, so it cannot
  show a hole. Closed by: a ring drawing with a real hole, if the cross is not
  wanted.
- **A pin has four sides, not eight.** A line end takes left, right, top or
  bottom. The corners are not used, so a run leaves a pin straight.
- **A line can pass through a point, but the point does not list its lines.**
  Right-click the line to change the route. There is no "which lines use this
  point" list yet.
- **The windows step down, they do not tile.** Scan setup, Defaults and Import
  can all be open. Each new one moves down and to the right, so the three cover
  part of each other. Closed by: a tiling or snapping rule for the windows.
- **A ribbon tab reads NetCraft when you press it.** Open a NetCraft tab before
  NetCraft is ready and its buttons say "NetCraft is still starting." Press the
  tab again after a second.
- **Only a text badge takes a click to write.** An icon badge has no words; its
  picture, size and spot live in the device card. Closed by: a badge editor for
  every kind, if it is needed.
- **The CSV export follows the screen.** It holds the rows the filter and the
  search show, not always the whole network; clear both for every device. The
  file is a browser download, and it starts with a byte order mark so a
  spreadsheet reads the accents.
- **The status search is plain text.** It looks for the words you type inside
  the address, names, MAC, maker, ports and service. It has no wildcards and no
  regular expressions.
- **An import lives in this browser.** The rows are kept in `netcraft.import`
  in localStorage, not on the server, so another browser or a phone does not see
  them. Closed by: a server field for the imported facts.
- **An import only adds ports.** A port the import gave stays until the device
  record is replaced; a later row with fewer ports does not take it away.
- **Names come from the import only when you ask.** The default fills a missing
  name and keeps the scan's own name. **Replace the names** turns that around.
- **The status screen rebuilds its list.** Every five seconds it makes the rows
  again; at a few thousand devices that cost will show. Closed by: an update of
  the rows that changed only.
- **The text bar lives in the panel.** The bold, italic, alignment and ink
  tools are in the NetCraft panel, so a hidden panel hides them; the keys
  Ctrl+B, I and U still work. Closed by: a small floating bar for a narrow
  screen, if it is needed.
- **A service mark is a note, not a check.** You say `ssh 22` with the
  right-click menu; NetCraft does not test the port again. If the port closes,
  the mark stays. Closed by: a poll that reads the open ports and clears the
  mark.
- **An open needs a reachable address.** The page or terminal opens from this
  browser, so it works only where the address answers: no VPN, no other network.
  A database port has no page, so the address is copied instead.
- **The right-click link takes the automatic ends.** Connect does not ask which
  port square to use; it uses the best pair of body points. Closed by: a second
  step in the list, if the square matters.
- **Only a level run hops.** A crossing gets the upside-down U when the line
  that takes it runs level; a vertical or slanted run crosses with no U. Three
  wires that meet at one point share one bump. Closed by: a decision to hop
  vertical runs too, or to keep the flat look.
- **A link has no traffic of its own.** Its rate is one number a person sets,
  not the bandwidth measured between the two ends. It colours from the states of
  the two tiles; it is not a measurement.
- **The box under the picture is text.** It does not reflow, wrap or shrink to
  fit a very long name; a long line makes a wide box.

- **A Down layout can still touch a tile you placed by hand.** NetCraft adds
  row room only when it places tiles. A tile you move yourself, or one whose
  card adds a long Down layout after the row was set, can overlap the tile under
  it. Closed by: a backing plate behind the line, or a “make room” button.
- **Save device fixes the text list of that tile.** **Follow the default** takes
  it back. Closed by: nothing; the button is the answer.
- **A link on a port square is a place, not a cable.** The square is `p:7`, the
  seventh square of the table, not the seventh port of the device. If the scan
  finds fewer ports, the line stays on the same square and now marks another
  port. Closed by: a port record with a name, so a square can hold one port.
- **A link on a square that is gone shows at the edge.** A smaller table after a
  change to the rows leaves no square 30. The line then ends at the nearest
  point of the body. Closed by: a rule that moves the end, or hides the link.
- **A badge spot is a fraction of the tile**, not a point on its outline. On a
  triangle or a hexagon an outside corner can land in empty space. Pick another
  spot for those shapes.
- **Six badges is the cap.** Each one is a small picture or a plate; a busy tile
  can look cluttered. Two or three is the readable number.
- **The default look lives in one browser.** The three default badges and the
  title colour are kept in this browser, not on the board and not on the server.
  A second browser starts with the three standard badges. Closed by: a field on
  the board, or a setting the server holds.
- **The pill line is 8% thicker by rule.** It is not a control. If 8% is too
  little or too much, change `border-width` on `.box-badge.kind-title` in
  `app.css`. Closed by: a size control for the plate line, if you want one.
- **A mark has no picture and no words.** A diamond or a triangle says "look
  here" by its colour. It does not say what is wrong. The card gives the facts.
- **The badge pictures are the stencil drawings**, scaled small. At 30 px a
  router reads as a ring with two arrows. Your own picture is sharper.
- **The icon pack is not a licence.** NetCraft ships one icon it drew itself.
  Icons from Flaticon and similar sites have their own terms, and some need a
  credit line. You keep the licence when you copy a file into the pack.
- **The pack is read once per visit.** After you change `index.json`, reload.
  A file that is gone leaves an empty badge, not an error.
- **An inward badge covers words.** The centre spot sits on the facts. Put the
  badge on the line or outside for a tile with a full label.

- **Lean view hides five ribbon tabs.** Insert, Design, Process, Mind Map and
  Review are hidden by CSS. If you are on one of them when lean turns on, the
  ribbon moves to Network. Closed by: a decision that some of them should stay.
- **The facts line shares the label with your words.** NetCraft writes it only
  while the first two lines are its own. If you rename a tile, the facts stop
  updating on that tile. Closed by: a separate facts element on the box.
- **Open ports are a count, not a list.** The tile says `4 ports`; the numbers
  are only in the scan data. Closed by: a device panel, or a tooltip with the
  list.
- **The MAC table is a snapshot.** `assets/mac-vendors.csv` is the IEEE MA-L,
  MA-M and MA-S registry as of 2026-12-09 (54,709 prefixes). New prefixes are
  missing until the file is replaced. Vendor names are the raw IEEE names
  (`Brother industries LTD.`), not tidy ones.
- **A scan without names has no real titles.** The name line uses the name,
  then the PTR record, then the maker, then the last two octets of the MAC
  (`Device 00:55`), then the address. Two devices from one maker read the same.
  Closed by: reverse DNS on the LAN, or a name field in the scan.
- **The shape rules are guesses.** Twenty-five shapes are matched from the
  name, PTR record and maker. A host called "web-01" gets the globe, even if it
  is a database server. Closed by: a type menu on the tile, or a `kind` field
  from the scan.
- **The new shapes are icons, not photos.** Each one is a line drawing in
  `js/core/shapes.js`; the SVG export, print and the stencil search all use the
  same path. Closed by: nothing, unless a shape reads badly at tile size.
- **The panel covers the right edge sliders.** Closed by: a dock slot for it.
- **Name clash.** "Netcraft" is also a company (netcraft.com). Closed by: a
  decided name before anything public.
- **The type is guessed from name, PTR and maker.** The scan sends no device
  type. A device called "lab box" stays a plain box. Closed by: a `kind` field
  in the scan, or a manual type menu on the tile.

## Later layers

- **Proxmox and SNMP layers are not built.** The layer model is agreed (0
  reachability, 1 discovery, 2 SNMP, 3 platform API, 4 agent) but no code.
- **Per-device Dynu names and the `aaaaIs8` check** are untouched until devices
  get public names.
