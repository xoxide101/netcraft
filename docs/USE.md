# How to use NetCraft

This guide shows what NetCraft does and how to do the common jobs. For the full
reference, read [README.md](../README.md). For the code, read
[CODE.md](CODE.md).

## 1. Open NetCraft

NetCraft is static files. There is no build step.

```
cd netcraft
python3 -m http.server 3000
```

Open `http://localhost:3000/`. The NetCraft panel sits at the bottom right of
the map. To run it on a server, a QNAP or a Synology NAS, see
[CONTAINERS.md](CONTAINERS.md).

A scan needs PluginsCraft beside NetCraft:

```
/craft/netcraft/     this folder
/craft/pluginscraft/ the scanner
```

NetCraft asks `../pluginscraft/server/api.php` for `scan.state`. The login token
comes from `localStorage['craft-account']`, the same one PluginsCraft sets.

With no server, press **Sample** in the panel. NetCraft adds eight made-up
devices, so you can try every window.

## 2. The three layers

NetCraft is one system with three layers:

| Layer | What it holds |
| --- | --- |
| **Room** | device tiles, zones, links and needs |
| **Rack** | the rack face for a room: U slots, mounts and patches |
| **Overall map** | one card for each board, and the state of that board |

A card is not a copy. It holds the id of the board and a small picture. The
devices stay on their own board. Press a card once to select it; press it twice
to open that board.

The path at the top left shows where you are:

```
System › Room 1 › Rack room 1
```

Press a step to open it. The current board is bold.

## 3. Primary boards and roles

Three boards are always there:

- **Room 1**: the first room, marked **Primary**;
- **Rack room 1**: the rack room, marked **Primary**;
- **Overall map**: the master, marked **Master**.

A primary board keeps its **id**. You can rename **Room 1** to **Living room**;
it stays the primary room, and NetCraft does not make a new blank Room 1.

A board has a **role**: **Room**, **Rack** or **Layout**. In **Maps…**, the
line **This board is for** sets the role of a board that is not primary and not
the master. A room holds devices. A rack holds the rack face. A layout holds
board cards.

**Add a room board** makes another room. Its role is Room. It can be removed.
It gets a card on the master at once.

## 4. Scan and place devices

1. Press **Scan setup…** and set the range and the mode.
2. Press **Scan now**. The panel shows the state of the scan.
3. Press **Add devices** to put each new device on the current board. This is
   one undo step.
4. Press **Fit** or the `F` key to fill the screen.

**Use sample** loads made-up devices when there is no scanner.

The tile keeps the whole record of the device: address, MAC, maker, open ports,
the state and the time the state began. NetCraft writes the facts, not a person,
so a poll adds no undo step.

**Pulse all** sends one echo and the first open port to every device. Each
answer goes into the last 100 pulses.

## 5. Read a card

A card shows:

- how many devices the board has, and how many are down;
- a small map of the board;
- the first problem, such as `2 needs at risk`;
- the time: `down for 2 h`, `scan 4 min ago` or `pulse 2 min ago`.

Colours:

- **red**: a device is down, or a need names a port that is closed;
- **amber**: a bad check, a link to a down device, a missing link end, or a
  device in maintenance;
- **green**: all clear.

The **Maps…** window lists every board and every problem. It shows **gaps** too:
devices with no link, and open ports that no need uses. A gap is work, not a
fault.

## 6. Filter the map

In **Maps…**:

- **All**: every board and every card.
- **Needs a look**: boards with a red or amber state.
- **Gaps only**: boards with at least one gap.

The filter hides the cards on the layout, not only the list. The cards stay on
the board. When a filter is on, the path shows **All cards**; press it to bring
every card back. This also works in Present.

## 7. Present the map

Press **Present** in the **Maps…** window. NetCraft:

- opens the master;
- hides the ribbon, the tabs, the rulers, the status bar and the panel;
- fits the map to the screen.

Press **Escape** or **Exit presentation** to return. The filter stays on, so you
can present only the faults or only the gaps.

## 8. Clear a primary board, and get it back

**Clear this board** shows on a primary board that has no cards. It:

1. saves a snapshot in this browser;
2. writes a page in **this board's Library**;
3. clears the board.

Undo brings the objects back at once. Later, open that board, press
**Library…**, open the page, and press **Restore this board**. A restore first
saves a "before restore" page, then puts the snapshot back in one undo step.
The newest five snapshots on a board stay.

## 9. Racks

Open a rack room, then press **Rack…** in the panel.

- Set the rack name, size and U count.
- A mount takes a U slot and a width on a 12-column face.
- A patch joins two ports: copper, fibre or power.
- A device tile can sit on the rack face.

The overall map card of a rack room reads its state, like any other board.

## 10. The other windows

| Window | What it does |
| --- | --- |
| **View…** | Facts, plates, lean view, the display fields |
| **Status…** | The state of every device, and a scan |
| **Hosts…** | The devices on the board and their facts |
| **History…** | The local SQLite record: polls, ports, away and back |
| **Path…** | A route through the probe: ping and trace |
| **Traffic…** | Live bytes from Prometheus |
| **Debug…** | The raw scan answer |
| **Probe…** | Test the local probe: ping, trace, DNS, SNMP, Wake-on-LAN |
| **Maps…** | The layers, the cards, the roles, the filter and Present |
| **Subnet…** | The addresses in a range |
| **DNS…** | DNS over HTTPS and RDAP |
| **Merge…** | Merge an import into the board |
| **Icons…** | The icon pack and the badge rules |
| **Plates** | Show or hide the title plate |
| **Scan setup…** | Range, mode and speed |
| **Properties…** | The selected object |
| **Group…** | Group a set of tiles |
| **Connect…** | A link between two devices, with a need and a port |
| **Size…** | A standard size for one object or a group |
| **Zone…** | A zone or a section |
| **Services…** | The services on a device |
| **Pin** | A cable pin or a port mark |
| **Checks…** | Six checks through the probe |
| **Rack…** | U slots, mounts and patches |
| **Library…** | Pages, revisions, reviews and snapshots |
| **Discover…** | nmap through the probe, with an approve step |
| **Defaults…** | Default sizes and port data |

Each window changes the board through the normal commands, so **Ctrl/Cmd+Z**
works. A fact from the network paints the tile without an undo step.

## 11. Save and back up

- **File → Save board file** writes a JSON file.
- **File → Open** loads one.
- The browser keeps the current boards in local storage. A different browser
  has different boards.
- The roles, primary ids, master id, libraries and snapshots are per browser.
  A board file does not carry them.
- A snapshot is for the board it was made on. Open that board first.
- Clear the browser data and the local record is gone. Export the board file
  and keep a copy.

### The probe and MCP

The page cannot send ICMP, UDP or SNMP. `probe/probe.mjs` can. Start it:

```
node probe/probe.mjs
```

The default address is `http://127.0.0.1:7077`. The **Probe…** window tests it.
On a server or NAS, set the address to that host, for example
`http://192.168.1.20:7077`. `127.0.0.1` means your own computer. Run the probe
with `HOST=0.0.0.0` so other machines can call it. See
[CONTAINERS.md](CONTAINERS.md#8-the-probe).

An `https` page may block the `http` probe; serve both over HTTPS, or use HTTP
inside the LAN.

`mcp/server.mjs --board <file>` gives an AI a small set of board tools. See
[mcp/README.md](../mcp/README.md) and [API.md](API.md).

## 12. Limits

- A real scan needs PluginsCraft and its token.
- The probe needs Node, and the browser must allow the address.
- Roles, primary ids and snapshots live in one browser.
- A secondary room has no rack step in the path yet.
- The map is a web page: it reads HTTP and HTTPS, not raw packets.
- No page can read the operating system or the ARP table.

Open points and the reason for each are in [UNKNOWNS.md](../UNKNOWNS.md).
