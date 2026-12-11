# NetCraft

![The map with eight sample devices and the NetCraft panel](docs/screenshot-map.png)

A network map on top of FlowCraft. The board is the map. Each device from the
PluginsCraft scan becomes an object you can move, size, label and link.

This folder is a fork of [FlowCraft](https://github.com/xoxide101/flowcraft)
with one extra file, `js/netcraft.js`, a **Network** tab in the ribbon, and a
small `device` field added to boxes in `js/commands.js` and `server.js`.
Everything FlowCraft does still works: notes, shapes, links, sheets, undo,
PNG/SVG export, boards and local save.

**Start here:** [How to use NetCraft](docs/USE.md) ·
[What the code does](docs/CODE.md) · [Run it in a container](docs/CONTAINERS.md) ·
[Open points](UNKNOWNS.md)

The map has three layers: a **room**, a **rack** and the **overall map**. The
window shows the path `System › Room 1 › Rack room 1`. A person can filter the
cards, present the map, and clear a primary board only after a snapshot.

![The master with the layer path and the card filter](docs/screenshot-filter.png)

Open points are in [UNKNOWNS.md](UNKNOWNS.md). Nothing is dropped there.

## Run it

Static files, no build step:

```
python3 -m http.server 3000
```

Open `http://localhost:3000/`. The panel sits at the bottom right.

## Device data

The panel asks PluginsCraft for `scan.state`:

```
../pluginscraft/server/api.php   { "do": "scan.state" }
```

The login token comes from `localStorage['craft-account']`, the same one
PluginsCraft sets.

With no server, press **Use sample** to try the map with eight made-up devices.

## Put it on your server

NetCraft is static files. PluginsCraft does the scan. Copy both folders under
one web root:

```
/craft/
  netcraft/      this folder
  pluginscraft/  the scanner and its API
```

Open `https://your-server/craft/netcraft/`. The panel tries
`../pluginscraft/server/api.php` first, so this layout needs no setting. The
other two guesses are `../../pluginscraft/` and `./pluginscraft/`.

If PluginsCraft is somewhere else, give the address once:

```
https://your-server/craft/netcraft/?api=https://your-server/craft/pluginscraft/
```

The address is kept in `localStorage['netcraft.api']`. Open the page with `?api=`
(no value) to clear it and use the default places again.

The token needs a sign-in on the same site: open PluginsCraft in the same
browser and sign in. If the panel says it wants a sign-in, sign in there, then
press **Refresh**. The device list stays on the server; no list is kept in this
folder.

The scanner must have run at least once, so that `scan.state` has an answer.
The scan job itself belongs to PluginsCraft; see its README.

### Run it in a container

`compose.yaml` starts a PHP and Apache container and serves both folders. See
[docs/CONTAINERS.md](docs/CONTAINERS.md) for Docker, QNAP, Synology, a plain
web server, the optional probe and the ports.

```
docker compose up -d
```

Open `http://your-host:8088/craft/netcraft/`.

## The object model

A tile is not a picture. It is a box with its own key:

```json
{ "type": "box", "shape": "server", "device": "mac:aa:00:00:00:00:08",
  "label": "NAS\n192.168.1.8", "x": 360, "y": 60, "w": 200, "h": 112 }
```

- `mac:<address>` — a device followed by MAC. A new address from DHCP keeps the
  same tile.
- `ip:<address>` — a device with no MAC. It is not followed across an address
  change.

The key lives on the object, so it travels with the board: copy, undo, export,
the collab server and a saved board file all keep it. The scan only supplies
facts; the board owns the layout, the label and the look.

## Two layers: the body and the badge

A tile has two parts, and they say different things.

- **The body** is the role on the network. It is one of five shapes, and every
  one of them stretches to any width and height with the corner grip:

  | Body | Role | Types |
  | --- | --- | --- |
  | Square | A host that holds things | server, NAS, storage array, hypervisor, VM, container, web, mail, file share, backup |
  | Circle | An endpoint | workstation, laptop, phone, tablet, TV, printer, camera, IoT |
  | Hexagon | Many links | router, switch, access point, modem, load balancer, API gateway, patch panel, firewall |
  | Diamond | Guarded or powered | firewall, UPS, security |
  | Triangle | Free choice | any type you set it to |

- **Defaults for new objects:** the panel has a place of its own with the
  badges a new tile gets, in this order:

  1. the title, as words on a pill above the object;
  2. the type icon inside the object, under the title;
  3. the type icon outside, at the top right.

  Set the spot, the shape, the size and the title colour, then press **Save
  defaults**. The next tile from a scan takes them. **Use the 3 defaults** puts
  this set back. The defaults stay in this browser. A tile that is already on
  the board keeps its own look.
- **The badges** are the small pictures and marks on the object. A tile can
  carry up to six at once, each on a spot of its own: inside the body, on its
  line, or outside it, at the centre or one of eight sides.

  | Badge | What it says | Plate |
  | --- | --- | --- |
  | **What it is** | The type: server, NAS, router | A white plate with the line drawing |
  | **State ring** | Up, down or not seen | A ring in the state colour |
  | **Alert mark** | Something is wrong here | A solid diamond, triangle or square |
  | **Your picture** | Your own image | The plate you choose |

  The plate has a shape: circle, square, rounded square, diamond, triangle, or
  none. So one tile can show the type in a circle, the state as a red ring, and
  a warning as a small black triangle, all at the same time.

The shape then says how the thing sits in the network, and the badge says what
it is — the way a hexagon with a router badge on it reads as "this links many
things, and it is a router".

### The drawn icon set

NetCraft ships its own starting set: 25 small solid icons, one for each type.
Each is drawn on a 48 × 48 grid with a dark body and one accent colour:

| Colour | Family | Icons |
| --- | --- | --- |
| Slate | A host that holds things | server, hypervisor, rack |
| Amber | Storage or power | NAS, storage array, UPS, backup |
| Blue | Many links, or a service | router, switch, access point, modem, load balancer, API gateway, patch panel, queue, web, mail |
| Teal | An endpoint a person uses | workstation, laptop, phone, tablet, TV, printer, camera, IoT |
| Red | A guard | firewall, shield |

They are in `js/icons.js`. They are a starting point, not a final design: a
badge is 30 px on the map, so each icon is a shape with two tones and white
cut-outs, and no fine detail. Replace any of them with your own picture through
the icon pack, or edit the file.

**Upload…** in a badge row takes your own image, makes it 96 px at most, and
keeps it on the tile.

A badge is **S M L** (20, 30 or 44 px). Press **×** on a badge row to remove
it. A state ring you remove stays removed: NetCraft does not put it back on the
next poll.

### Your own icon pack

For icons like the ones on Flaticon, put the files in `assets/icons/` and list
them in `assets/icons/index.json`:

```json
{ "printer": "printer.svg", "switch-white": "switch-white.png" }
```

Reload the page. Each badge row then lists them under **Your icons**, and a type
with an entry uses that picture by default.

The index can also be a plain list, which suits a folder of downloads:

```json
["server.png", "router.png", "switch-white.png"]
```

Then the type comes from the file name: `server.png` is the server, and
`switch-white.png` is the switch. A name that is not one of the 25 types still
shows under **Your icons**.

PNG, SVG and WebP work. 64 or 128 px is the useful size; a transparent
background sits best on a plate.

Most icon sites have a licence. Flaticon free icons need a credit line, and some
need a paid plan. Read the icon page before you add the file. NetCraft ships one
example, `printer.svg`, drawn for it.

The state ring adds itself to a tile and keeps the truth even when a person
sets the colours. A poll changes its tone, through `status`, so it adds no undo
step.

## Stencils

The scan sends no device type, so the type — and with it the body and the badge
— is guessed from the name, the PTR record, the maker and the address:

| Type | Matched by |
| --- | --- |
| `firewall` | firewall, pfSense, OPNsense, FortiGate, Sophos, Untangle |
| `vm` | VM, virtual machine, guest, VirtualBox |
| `hypervisor` | Proxmox, ESXi, VMware, Hyper-V, XenServer |
| `container` | Docker, Kubernetes, k8s, container, podman, LXC |
| `nas` | NAS, QNAP, Synology, TrueNAS, Unraid |
| `san` | SAN, storage array, NetApp, Isilon, Ceph |
| `accessPoint` | access point, `AP-3`, UniFi, Wi-Fi |
| `modem` | modem, fibre box, ONU, DSL |
| `switch` | switch, `sw-12` |
| `router` | router, gateway; or an address on `.1` |
| `printer` | printer, scanner, Brother, Epson, Canon, Xerox |
| `camera` | camera, Reolink, Hikvision, Dahua, Axis, ONVIF |
| `phone` | phone, iPhone, Android, Pixel, Galaxy, Xiaomi |
| `tablet` | iPad, tablet, Kindle, Surface Pro |
| `laptop` | laptop, MacBook, ThinkPad, Chromebook |
| `tv` | TV, Roku, Apple TV, Chromecast, Fire Stick, Bravia |
| `ups` | UPS, APC, CyberPower, Eaton |
| `patchPanel` | patch panel, keystone |
| `iot` | IoT, sensor, smart plug, thermostat, Tasmota, Shelly |
| `mail` | mail, SMTP, IMAP, Exchange, Postfix |
| `web` | web, www, nginx, Apache, IIS, WordPress |
| `fileShare` | SMB, NFS, file share, Samba, Nextcloud |
| `backup` | backup, Veeam, Bacula, Borg, Restic |
| `server` | server, Supermicro, PowerEdge, ProLiant, IPMI |
| `workstation` | desktop, PC, iMac, monitor, workstation |

### The maker from the MAC

`assets/mac-vendors.csv` holds 54,709 MAC prefixes with the vendor name: MA-L,
MA-M and MA-S from the IEEE registry, converted on 2026-12-09.

```
macPrefix,vendorName,blockType
00:09:5B,NETGEAR,MA-L
C8:5C:E2:7,SYNERGY SYSTEMS AND SOLUTIONS,MA-M
```

When the scan sends no maker, NetCraft reads the MAC: 9 hex digits first, then
7, then 6. The maker then gives the title (`NETGEAR`) and feeds the type guess.
A scan with no names and no makers still gets a title and a shape.

The file loads once, on demand (2 MB), and is kept by the browser. Replace it
with your own export in the same columns; extra columns are fine. Without the
file, the scan maker is used, as before.

## The guess order

The type comes from the first of these that answers:

1. a word in the name or the PTR record (`NAS`, `printer`, `proxmox`);
2. a port only one kind of device opens (`9100` printer, `554` camera, `8006`
   hypervisor, `548` file share, `32400` TV);
3. the maker: Netgear, TP-Link, D-Link, Linksys → router; Cisco, Juniper,
   MikroTik, Zyxel → switch; Ubiquiti, Aruba, Meraki → access point; Synology,
   QNAP, TrueNAS → NAS; Dell, Lenovo, Acer, Raspberry Pi → workstation;
   Brother, Epson, Canon, Xerox → printer; Reolink, Hikvision, Dahua → camera;
   Apple, Samsung, Xiaomi → phone; HPE, Supermicro → server; APC, CyberPower →
   UPS;
4. an address on `.1` → router.

A device with no name takes the maker as its title (`Netgear`, `Dell Inc.`), so
the guess and the title arrive together.

A device that matches none of these stays a plain box. The shape follows the
device type when the scan changes it, and a shape you pick by hand is left
alone. Shapes are set through `status`, so a guess never fills the undo history.

To correct a guess, press the tile twice and use **Device type**, or select the
tile and use the **Type** list in the panel. Both write one undo step.

All of these shapes are in the **Network & Cloud** stencil group (30 shapes),
along with Server, Router, Switch, Firewall, Workstation, Rack, Load Balancer,
API Gateway, Message Queue, Security, Storage array and the rest.

## Undo

Two kinds of change:

- **What you do** — move, resize, relabel, add, delete, close a sheet, rename a
  section — is a normal command. Undo works. The Undo button says what the next
  step will undo, for example `Undo · Close “Temp” · First board · 20:53`. Redo
  says the same.
- **What the network does** — a device goes down — calls `status`, which paints
  the object and adds no undo step. You cannot undo a fact, and a poll must not
  fill your undo history.

Linking a tile, adopting a drawn tile, forgetting a link and the guessed stencil
also use `status`: they change no work of yours.

## Status colours

| State | Fill | Border |
| --- | --- | --- |
| up | `#e7f6ec` | `#2e7d4f` |
| down | `#fdeaea` | `#b23b3b` |
| not seen | `#f1f1f1` | `#9a9a9a` |

A tile is recoloured only when its state changes. Devices the scan no longer
reports keep their tile and turn grey. The panel never deletes a tile: the
layout is your work, not the scan's.

## Fill by

**Fill by** in the panel colours every tile by one view:

| Mode | The colour says |
| --- | --- |
| State | The state: up, down, maintenance or not seen |
| Open ports | The port count: grey for none, green for 5 or more |
| Fault score | The score: green at 0, red at 100 |
| Ping loss | The share of missed pings: green at 0%, red at 100% |

A tile with a colour of your own keeps it. The colour you set on the **Look**
tab is safe. The short key beside the list shows the colours. The choice stays
in this browser.

## The badge colour: a score from 0 to 100

The circle under the type icon is the status. One circle, with the icon on it;
there is no second ring.

Every poll adds one ping sample: 1 if the device answered, 0 if it did not. The
last 100 samples stay on the tile (`pings`). The score is the share that did not
answer:

```
score = round(downs / samples * 100)
```

So 1 miss in 10 pings reads 10. The samples stop at 100, and from then the score
is a rolling average of the last 100. A device that is down now reads 100.

| Score | Colour |
| --- | --- |
| 0–8 | green `#2e7d4f` |
| 9–20 | green-yellow `#6f9c2f` |
| 21–35 | yellow `#bfae1e` |
| 36–50 | yellow-orange `#d99b16` |
| 51–65 | orange `#dd7a12` |
| 66–80 | orange-red `#d7521c` |
| 81–100 | red `#b3261e` |

The score and the sample count are kept on the object, so they survive a
reload, travel with the board, and stay for the report. The panel and the device
card show them as **Fault score**. A low score is good: 0 means every ping
answered.

## Moving the map

Drag empty space to pan, or use the two bars on the canvas. The bar across the
bottom scrolls left and right; the bar down the right side scrolls up and down.
Drag the thumb, or press the track to move most of one screen. The thumb shows
how much of the map is in view.

The bars always move the map, even when the whole map is on screen. A panel or
the shapes dock can sit over the middle, and you can still push the map aside.
Each bar has half a screen of extra travel at both ends.

A drag on the board is not always reliable, so the bars are the second way.
`CraftBoard.run('view')` reads the view; `CraftBoard.run('view', { x, y, scale })`
sets it, so a script can move the map too.

## What the panel does

The panel has two doors: **View** and **Edit**. View reads the map, the record
and the display; Edit changes the board. The state line, the counts and the
probe line stay in both. A job has a window of its own. Every button shows its
word next to its icon, so a tool is found by name, not by a hover.

**View…** is the first button in View. It shows a still picture of the board:
every tile where it is, its marks and its status colour. Below the picture are
the state counts, the display choices (fill by, title plates, words and fields)
and a row for each tile with its place and marks. **Open the picture** shows it
at full size; **Save the picture** writes a PNG. The picture does not move.

[docs/VIEW-EDIT.md](docs/VIEW-EDIT.md) says where each action goes and how it
flows.

- **Scan now** / **Stop** — start or stop a scan on the PluginsCraft server.
  They are in Edit.
- **Down / Failing / Maint / Up** — the count of each state, in a row of four.
  Press one to open the status list at that state. The counts follow every poll.
- **Host map…** — every device as a small hexagon, grouped by state or by
  maker. Press one to select its tile and centre the map on it. **Show: Icon**
  puts the tile icon in each hexagon. Hover a hexagon, or hold it on a touch
  screen, for the name, the address, the state and the ports.
- **Icon board…** — the same icons in the layout of the board: each tile keeps
  its place and size. Hover or hold for the details; press to select the tile.
- **Subnet…** — type an address and a prefix. It shows the network, the first
  and last host, the broadcast, the host count and the mask.
- **Merge table…** — the rows of the last import, the device each row joined
  (by IP or MAC), and what changed. The icon on the left is the tile icon.
- **DNS…** — look up a name or an address with DNS over HTTPS. It needs no
  server of your own. A public address also shows its owner (RDAP).

See [docs/TODO.md](docs/TODO.md) for the tools that need a small probe on the
LAN, and the ideas for the next steps.
- **Portals…** — export a Dashy config, or import a Dashy config or an Nginx
  Proxy Manager export. A portal is the real page of a device, such as
  `https://app.example.com`. The device card gets a **Portal** button, and the
  port menu gets **Open portal**.
- **Status…** — the full-screen list of every device.
- **Scan setup…** — the window for the address rows, the ports, the presets and
the saved groups. **Import…** and **Defaults…** open their own windows.
- The windows are separate processes: more than one can be open. Each new one
  steps down and to the right, so its header stays in reach. **Properties**
  keeps its own spot at the top left.

- **Add missing devices** — one object per device not yet on this board, placed
  under the existing content in 22 columns: 255 devices fill a 22 × 12 block.
  One undo step. A box that is already drawn but not linked is adopted by its
  label, not copied.
- **Refresh** — ask PluginsCraft now. It also asks once a minute, or every four
  seconds while a scan runs.
- **Use sample** — eight made-up devices, no server needed.
- **Forget links** — the tiles stay; they stop following devices.
- **Plates: on / off** — show or hide the title plate above each tile. The
  plates stay on the objects, so the switch only hides them. The choice stays in
  this browser.

## Boards and sheets

A board is a part of the map, and the map shows its name as **Section · <name>**
at the top. The board tab carries the same name. Press the section title to
rename the board; the tab and the title change together, and Undo puts the old
name back.

When you pick objects and right-click, **Copy
selection to a new board** makes a new board with a copy of them, in the same
place, with the same badges and the links between them. The first board does not
change. The new board also keeps the zoom and the pan of the source board, so
the copy looks the same as the part you picked. It does not fit the map to the
few objects; the status line says "Press F to fit". Tick **Fit the new board to
the copy** in the name card to fit it at once.

Every copy into a section sits behind one menu item, **Copy as a section…**. A
right-click on the map or on a sheet tab opens it, and the small card lists the
choices that fit that spot: the selection, the sheet, the group. Pick one and
the usual name card follows, with the fit tick.

A sheet copy takes the sheet name as the section name and every object on the
sheet. A group copy takes the group, every object inside it, and the groups
inside it too, and offers the group name.

The same fit tick is in **Duplicate board** on the board tab menu. A duplicate
keeps the sheets and the zoom, or fits when you tick the box.

A copy counts the links it leaves behind: a link with one end in the copy and
one end outside does not come along, and the status line says "1 link stayed
behind". Tick **Copy the far objects too** in the question to keep it.

The zoom goes from 2% to 800% everywhere: the wheel, the pinch, the buttons,
the view command, a fit and a stored board. The range is one constant in
`js/core/zoom.js`. A fit may pass 10%, so a large map still fits on a small
screen. The bottom bar has the one zoom readout, such as "55% · F to fit";
below 20% it shows one decimal, and a press on it goes back to 100% and keeps
the middle of the screen on the same point of the map. The section title shows
the zoom too: "Section · First board · 55%".

A fit leaves 5% of each side free. Press **Defaults…**, open **Defaults for new
objects** and pick **Fit margin 5%** or **Fit margin 0%**. After a fit a thin
dashed frame shows that free edge for a moment, then fades. It is faint on the
paper board and light on the black board; at 0% it does not show. The fit tick
in a copy uses the same margin as a fit on the map.

Right-click a sheet tab to **Close this sheet**. Its objects go with it; the
dialog says how many. The last three closed sheets stay in this browser. The
Board tab menu can **Reopen** one, or open **Closed sheets…** for the list with
the time and the number of objects. The list says how many it keeps, such as
**2 of 3 kept**; a fourth close drops the oldest and the status line names it.
If the browser storage is full, the sheet still closes and stays until you
reload; the status line says so. **Ctrl+Z** right after a close puts the sheet
back, and Ctrl+Shift+Z closes it again. The board, the tracing paper and the
clear film cannot be closed.

A link can leave the selection. The copy asks whether to bring the objects on
the far side too, so the link stays whole. Say no and the link stays behind.

## Menus

The import window shows the rows it read before they join, with a **Change**
column: no change, a new name, a MAC address added, or more ports. The status
window has a **Group** list (no group, by maker, by open port) and a **Views**
list: save the filter, the group and the search under one name, then pick it
again later.

Menus use one narrow icon column and short rows. The common actions carry an
icon: Copy, Paste, Duplicate, Bring to front, Send back, Colour, Tidy, Export
and Copy to a new board.

## The windows

Every window and every dialog has the same form: a white card with a thin
border and a soft shadow, a title line with a × at the right, the body, and the
buttons at the foot. This is the same form as the scan box, the scan result and
the badge editor. The map stays behind them, and the colours do not change with
the board.

The dialogs that ask for a name take the same form: a title, one field, and
Cancel and Save. Sheet names, board names, group names, a link label, an image
link and a scenario name all ask in this card, not in a browser prompt.

The small dialogs stay short. A list row shows a name, a state word and one
quiet line of facts. The whole record is in the hover text, so a dense list
still reads at a glance and the detail comes when you want it.

Each window, the card and the fan carry a small grey tag with its id
(`nc-win-scan`, `nc-dev`, `nc-pick`, `nc-status`, `nc-fan`, and so on). The tag
is there for a bug report: name the window by its tag.

## Hover on a tile

Hold the pointer still over a tile for a moment and a small card shows its
name, address, host name, MAC, maker, open ports, state, service and last seen,
with a reminder that a double press opens the card. The panel follows the
pointer, stays inside the page, and goes away on any press or scroll. It stays
out of the way when a window covers the tile. It replaces the browser's own
tooltip: a tile shows no tooltip of its own.

Press the pin in the card to keep it open while you read it. Press the × or
Escape to close it.

Press a port in the card. A port a browser can open (web, SSH, FTP, remote
desktop, a camera stream) opens in a new tab. Any other port copies the address
with the port, such as `192.168.43.3:3306`.

Hold a port for half a second, or right-click it, for three jobs: **Open in a
new tab** (dim when the service cannot open in a browser), **Copy address**,
and **Scan this port**. Escape or a press outside closes the small menu.

## Keyboard on the map

Tab moves from one device tile to the next, and Shift+Tab moves back. A green
ring shows the tile. Enter opens its card. Escape closes the card and the hover
panel.

Press the pin at the top right of the card to keep it open where it is. A
pinned card does not move and does not close on a press or a scroll. Press the
pin again, or the ×, to close it.

## The keyboard on the map

A device tile takes a stop on the Tab key. Tab goes to the next tile and
Shift+Tab to the one before. The tile on focus has a green ring. Enter opens its
device card. Escape closes the card, and the hover card, too.

## One tile's facts

Select a device tile and the **Properties** window shows every fact the scan
reported: address, PTR, MAC, maker, IPv6, ports, uptime and state, with **Edit
device…**, **Write the name** and **Status…** below them. A new selection opens
the window; the same tile again does not reopen a window you closed. Select
nothing, or several things, and the window closes.

A click on a **text badge** opens a small box with the words on it. Enter saves
the words on that badge; its spot, size, shape and colour stay.

## Devices not on the map

Under the buttons the panel lists the devices in the last scan that no tile
follows yet. **Add** puts one tile on the board below the rest, as one undo step.
**Add all** adds every device that is left, also as one undo step.

The list shows 40 rows; **Add all** still covers every device. The full set stays
in `NetCraft.data`.

## The Network tab

The ribbon opens on **Network**, with the quick actions:

- **Scan:** Scan now, Add devices, Stop, Refresh, Use sample, Forget links.
- **Show:** Facts, Lean view.

The scan, the import and the defaults are processes of their own, with a ribbon
tab each:

- **Scan** — Scan now, Stop, Refresh, Scan setup, Add missing, Use sample,
  Forget links, Status…
- **Import** — Import window, Choose file…, Paste rows, By IP address, By MAC
  address, Import rows, Clear imported.
- **Defaults** — Defaults window, The 3 defaults, Small, Normal, Large, Selected
  object…

Each tab also opens its window. The window is where the detail lives; the tab
holds the one-press actions.

## Scan now

**Scan now** asks PluginsCraft to start a scan (`scan.start`) and then polls
`scan.state` every four seconds while it runs. The panel says which slice the
server is on:

```
Scanning 34 of 60 · 3 answered.
Scan finished: 5 of 60 answered.
```

**Stop** sends `scan.stop`. The scan runs on the server, so it keeps going if you
close this page.

**Scan range and ports** opens under the buttons. It takes addresses the way
Angry IP Scanner does, as "from" and "to":

```
from 192.168.43.1    to 192.168.43.50
from 10.0.0.5        to 10.0.0.20
from 192.168.43.200  to
```

One row is one range. An empty "to" is a single address. A network with a slash
also works in "from". **+ Add range** makes another row, up to 16. Each row has
an × to remove it. The rows are kept in this browser.

**Ports** starts with three clear choices:

| Choice | What the scan tries |
| --- | --- |
| Common | The 34 usual ports: web, mail, files, remote, database, print |
| Specific | Only the numbers you type in the box |
| All | Every port from 1 to 1024 |

**Common** is fast and finds most devices. **All** takes longer, and the cap of
4096 ports still holds. **Specific** puts the cursor in the box under the
buttons, so you can type at once.

The named sets below are the finer choice:

| Set | What it holds |
| --- | --- |
| Major | The common service ports, 21 to 27017 |
| Web | 80, 443 and the usual other web ports |
| Remote | SSH, Telnet, RDP, VNC, WinRM |
| Files | FTP, SMB, NFS, rsync |
| Print & AV | Printing and camera streams |
| Database | SQL, Redis, Elasticsearch, Memcached, Mongo |
| Extended | The usual service ports above 1024, plus 51820 for WireGuard |
| All 1-1024 | Every port from 1 to 1024 |

Press a set to add it, press it again to remove it. The box under the sets takes
numbers of your own: `22, 80, 443, 8000-8100`. The line under the box says how
many ports the scan will try. The cap is 4096 ports.

**Save group** keeps the list in the box under a name of your own, and adds it
as another button. A group is kept in this browser, with the other rows.

Leave both parts empty and the PluginsCraft server uses its own networks and its
saved ports.

## Facts on a tile

A tile carries the identity of the device, one item per line:

```
NAS
192.168.1.8
aa:00:00:00:00:08
2001:db8::8
139 443 445 8080 · 4 of 8 · up
```

1. the name
2. the IPv4 address
3. the MAC address
4. every IPv6 address (no line when the device has none)
5. every open port, how many are open of the total, then the state: `up`,
   `down` or `failing`

A scan without names still gives every tile words to tell it apart. The name
line uses the name, then the PTR record, then the maker, then the last two
Octets of the MAC (`Device 00:55`), then the address. A tile is 210 × 156 px so
all five lines fit.

**Facts** in the Network tab turns lines 3 to 5 on and off, and starts on. A
fact is written through `status`, so it adds no undo step. NetCraft writes the
lines only while the first two are still its own; rename a tile and your words
stay. A device that fails its checks says `failing` even while it answers.

## The record on the object

Every tile keeps the whole record of its device, not only the key:

```
facts: {
  ip, name, ptr, mac, vendor, v6[], ports[], alive, last,
  status{ ok, up24, up7 }, at, range
}
```

- **Always there:** add a tile and the record is written with it.
- **Always true:** each poll writes the new record through `status`, so a port
  that opens, a device that stops answering or a new scan time lands on the
  object. `status` adds no undo step; only your own work does.
- **Always with the board:** the record travels in the board file and through
  the server, so a tile is still true when PluginsCraft is away. The panel and
  the device card then say `saved on the tile` and the time of the last record.
- **What the map shows is a separate choice.** The record is complete even when
  a tile shows two lines.

A name you type in the device dialog is yours: `titlePicked` marks it, and a
poll keeps that first line while every line below it follows the network.

## What a tile shows

The scan collects everything. What the map shows is a separate choice, kept in
this browser (`netcraft.display`):

- **Fields:** Name, IPv4, IPv6, MAC, Maker, PTR, Type, Open ports, State. Tick
the ones you want.
- **Order:** the ↑ and ↓ buttons move a field up or down. The tile shows the
ticked fields in that order.
- **Tile size:** a single **S M L** button. Small is 120 px high, M 156, L 196.
- **Text size:** the same **S M L** button, for the words on the tile.
- **Words:** inside the object, or in a small box under the picture. The box
  style keeps the picture large in the body and puts the facts under it, the way
  a status map does. Rows get more room, so the boxes do not touch.

The panel block is **What the tile shows** under the device list. A tile is
never blank: Name and IPv4 stay even with Facts off. Changing the choice redraws
the labels through `status`, so it adds no undo step — the objects do not change,
only the view.

## The build number

The top of the NetCraft panel shows the build, for example **v51**. The browser
reads it from the `?v=` on `js/netcraft.js` in `index.html`, so it is the number
of the file the page really loaded. A copy left on a server from an older
bundle shows its own, older number. The same number is in the browser tab.

If your number is older than the bundle you downloaded, the old files are still
on the server: copy `js/netcraft.js` and `index.html` again, and reload with
Ctrl+F5.

## Text layouts

The words on an object come from a **layout**: a template with tokens. The
panel sets the default; a device card can give one object its own, or several.

```
{name}
{ipv4}
{mac}
{ports} · {open} of {total}
{state}
```

Tokens: `{name}` `{ipv4}` `{ipv6}` `{mac}` `{vendor}` `{ptr}` `{type}`
`{state}` `{ports}` `{open}` `{total}`. A number picks a later one:
`{ipv4:2}` is a second address, and reads blank while the scan sends only one.

Each layout has a place and a size:

| Place | Where the words go |
| --- | --- |
| **In** | In the body, in place of the name |
| **Box** | In a white box under the picture |
| **Up** | Plain text above the tile |
| **Down** | Plain text below the tile |

A tile can carry up to four layouts, each with its own place and size, the same
way it carries badges. An object with no layouts of its own follows the
default. Change the panel default and every tile that still follows it changes
with it. **Save device** gives that one tile its own list, and the default no
longer reaches it; **Follow the default** in the card takes it back. A board
made before layouts keeps the words it carried, in the box under the picture.

A **Down** layout needs room under the tile. When NetCraft places tiles it adds
that room to each row, from the number of lines in the default. Tiles you place
by hand keep their own places, so a Down line can still touch a tile you put
too close below.

## Port table

A device can show a table of its ports. Open the device card and look under
**Ports**. You give three things and the table follows:

- **Ports on the device**: how many ports it has, for example 24.
- **Rows**: how many rows the ports sit in, for example 2.
- **Runs**: **Across** or **Down**.

The columns come from those numbers. The note beside the controls says the
result, for example `24 ports · 2 rows × 12 columns`.

| Ports | Rows | Runs | Table |
| --- | --- | --- | --- |
| 24 | 2 | Across | 2 rows of 12 (a switch face) |
| 24 | 2 | Down | 12 rows of 2 (a tall strip) |
| 8 | 1 | Across | 1 row of 8 |
| 6 | 3 | Across | 3 rows of 2 (the router face) |
| 100 | 2 | Across | 2 rows of 50 |

One square for each port. Green means the scan found the port open; grey means
it did not. A square past the number of ports is spare and reads as empty. A big
table uses smaller squares, so it still fits inside the tile. **Off** hides the
table, and a refresh does not put it back.

A router starts with the 2 across by 3 down face. Every other type starts with
no table.

## Links

A line between two device tiles is a link, and it carries the network: the
colour goes to the worse end, and the label says the rate and the state.

```
1 G · down
```

- **Colour:** green when both ends are up, red when one is down, amber when one
  is in maintenance.
- **Rate:** press the link once. The panel shows **Link**, with the two ends,
  their states and a **Rate** pull-down: 10 M, 100 M, 1 G, 2.5 G, 10 G, 25 G,
  40 G, 100 G. One undo step.
- **Your own label:** a label you type stays. NetCraft writes the label only
  while it owns the text, the same rule as the tile label.
- **Ports:** a link can start and end on a named port of a switch or a device.
  The panel shows the two port names.
- **Crossings:** two links that cross draw as separate wires. The level run
  takes a small upside-down U over the line it crosses, so the crossing does not
  read as a join. A vertical run and a slanted run cross with no U.

The link writes use `status`, so a poll re-colours the lines without an undo
step.

## Write on a tile

The first click on a tile only selects it, so a tile never lands in an editor by
accident. The next click on its words opens them for writing:

- A **device tile** opens a small name box over the words. It changes the name
  only; the facts below stay the scan's and come back after a poll.
- A **plain box** opens the words themselves. A drag still moves the tile.

The text tools sit in the panel, under the state line, while words are open:
**B**, **I**, **U**, left/centre/right and the inks. Select words first to style
only those words. Ctrl+B, I and U work too. The bar used to float over the map.

A device card opens from two quick presses anywhere on the tile, the words
included, from **Edit device…** in the Properties window, or from **✎ Edit** in
the right-click menu. One press on the words of a selected tile writes the name
instead; the name box waits a moment, so a quick second press opens the card.

The card is long, so it shows one part at a time: **Facts**, **Badges**, **Text**
and **Look**. The name, the tab strip and the two buttons stay in view; only the
part between them moves. A short window no longer pushes the badges off the top
of the screen.

## Start here on a device

The right-click menu of a device tile opens with the four likely moves, and the
menu takes the name of the device:

**Write the name** · **Open the device card** · **Scan more ports** · **Connect to
a system**

After that come the open ports, the copy and the status screen. The app's own
row (Edit, Duplicate, Holder, Delete) comes after the device row.

## Select more than one tile

**Shift-click** adds a tile to the selection; **Shift-click** it again takes it
out. The selection keeps the order you picked. Two windows work on all the
selected device tiles:

- **Group…** sets one setting on every selected tile: the body shape,
  maintenance, the state colour or a colour of your own, and the port table.
  Tick a row, then press Apply. Each tile is one undo step.
- **Connect…** draws links between them: a chain (each to the next), a star (the
  first to each other) or every pair. The order is the order you picked, across
  the map, or down it. The arrow points down the list, up it, or at both ends.
  A pair that is already connected is skipped.

  **Kind: Needs** makes a different link: the arrow head is the tile that is
  needed, the tail is the tile that needs it. Set the port and a short reason,
  such as 3306 and "web app database". The link draws as a dashed arrow with
  the words "needs 3306", and the card of the needed tile lists it under
  **Impact**. A need and a cable can join the same pair.

**Path…** (the panel or the Network tab) shows the shortest chain of needs
between two device tiles: **From** and **To**, one row for each hop, with the
port and the reason on the link. **Select the chain** selects every tile on it.
A cable is not a need, so a path does not follow one.

The device card follows one tile at a time, so it stays on the last tile you
pressed.

## A standard size

**Size…** sets one object, or every object in the selection, to a standard
size:

| Size | Width × height |
| --- | --- |
| Compact | 210 × 104 |
| Small | 210 × 120 |
| Normal | 210 × 156 |
| Large | 210 × 196 |
| Wide | 300 × 120 |
| Default | 210 × this board's height: as a new tile |
| Same | the size of the first object |
| Fit | the width stays, the height follows the words |
| Custom | your numbers, 48 to 320 wide and 48 to 240 high |

A copy that lands at an odd size is fixed in one press. Small, Normal and Large
are the same numbers the panel uses for a new tile, so such a tile keeps in step
when the default changes. **Default** puts an object back in step with this
board now: the mark goes away and the height follows the panel again.

One press is one undo step for a standard size or a custom size, however many
objects take it. **Same** and **Fit** are one undo step for each object, because
each one keeps a size of its own.

**Set the whole board** gives every object on the board the picked size, as one
undo step. Use it after a paste that brought odd sizes with it.

**The odd sizes are named.** The window opens with a line such as
"2 objects are not on a standard size: 150 × 90 (2)." The **Fix** button gives
the picked size to those objects only, in one undo step.

**A default for each board.** The default height belongs to the board in front
of you, not to the browser. A map board can start a tile at Large and a rack
board at Small. Press a size on the **S** / **M** / **L** buttons in Defaults, or
use **Default** in this window; each board keeps its own choice.

**Keys.** With the window open, **1** to **5** pick Compact to Wide, and
**Enter** sets the size.

**Lock a size.** A right-click on a tile has **Lock the size**, and the device
card has **Lock size**. A locked tile keeps its size through a press, a poll and
a drag of the corner, and shows a small padlock. Press it again to unlock.

A drag of the size grip keeps its size: the panel does not put the default back
over a tile you sized by hand.

The window also opens from the device card (**Size…** in the quick row) and the
right-click menu (**Standard size…**).

**The size is on the card.** Under the address, a small line reads
"210 × 196 · Large", or "271 × 197 · nearest Normal" after a hand drag. A press
on the line opens the Size window. A locked tile says "· locked" in the same
line.

## Ports on a tile

The port table is a grid of small squares, one for each port. Green means the
scan found the port open. The device card sets the table, and it also names the
ports:

| Setting | What it does |
| --- | --- |
| Rows, Runs | How many rows, and whether the table runs across or down |
| Size | The square size: **S**, **M** or **L**. M is the size of a tile that never chose one |
| Place | Where the table sits: inside the body, on the line, or outside it |
| Speed | The speeds of one port: 10M to 100G, more than one at a time |
| Plug | RJ45, SFP, SFP+, SFP28 or QSFP+ |
| Duplex | Auto, Full or Half |

A port can take a list of speeds, because a 10G port often also takes 1G. A
press on a speed chip turns it on, and a second press turns it off. The card
saves a list per port, such as `portSpeeds: {"80": [1000, 10000]}`, and a duplex
such as `portDuplex: {"80": "full"}`.

A hover on a square names the port, its state, the speeds and the plug, such as
"Port 80 · open · 1G/10G · SFP+ · full duplex". The speeds, the plug and the
duplex are what you say they are; the scan does not report them.

**The speed on the tile.** The Size window has a checkbox, **Show the main port
speed on the tile**. When it is on, a tile with a port speed shows its highest
speed as words under the name, such as "10G". The setting belongs to the board.

**Port history.** The first poll that sees a port open writes its date on the
tile, in `portSeen`, and keeps it. A port first seen in the last day says "new"
on its square. The card adds a line under the open ports: "New: 80 (just now),
443 (just now) · Seen before, now closed: 8080". A port that closes keeps its
date, so the card can still name it. The map holds up to 128 ports for a tile;
the oldest date goes first.

## The settings of a board

The Size window has a **This board** part. It holds the speed word checkbox, a
**Save the settings** mark and a **Load the settings** mark.

The settings file is a small JSON file. It carries:

- the default size of the board;
- the speed word setting;
- the port size, the port speed lists, the plugs and the duplex of every tile,
  keyed by its address.

A load puts the default size and the speed word setting back on this board, and
puts the port data on the tile with the same address. Each tile is one undo
step. Use it to bring a rack of port facts to another computer.

## Buttons, as marks

The NetCraft panel is a row of marks, one for each action. A hover names the
action ("Scan now", "Size…"), and so does a screen reader. The marks are one
set: the same line weight, the same 24 × 24 grid and the same drawing rules, so
a row reads as one panel. A green mark is the main action of its row. A mark
with a dark ring is a setting that is on, such as **Plates: on**.

The marks reach past the panel. The quick row in the device card holds up to ten marks,
and the card foot is two: a green tick for **Save device** and a cross for
**Close**. The Size window, the Group window, the Connect window, the probe, the
Import window, the fan window and the Icon board use the same set.

A count sits on the corner of a mark, in a small chip: **Set the sizes 3**, **Set
the whole board 11**, **Fix the odd sizes 2**, **Import 5 rows**. The name of the
press goes to the hover and to the screen reader, and the chip shows the number
without a word.

On a touch screen there is no hover. A press and hold (420 ms) shows the name of
the mark in a small dark label under it, then the label goes away when the
finger lifts or the board moves.

Menus and the fields of a window keep their words: a menu of marks would make a
person guess. A choice also keeps its words, such as Common, Specific and All in
the scan window, or XS to L for a badge size.

The scan and defaults windows are marks too: Add a range, Save the group, Add a
badge, Save the defaults, Use the three defaults. A file picker has no mark of
its own in the browser, so the window shows a label with a mark and the words
"Choose a file"; a press on the label opens the picker.

On a black board the same cards turn dark: the window, the panel, the table
cards, the speed chips and the file label keep their shape and swap their
light and dark values. The touch tip turns over as well: a light label with
dark words, the same contrast as the hover card. The fan, the host map, the
status screen, the icon board, the probe and the scan windows follow the same
rule; on the fan the scrim, the card and the labels are dark, and the name is
light.

The device card fits a narrow screen. Under 640 px it takes the width it has:
8 px at each side, no fixed 352 px, and nothing sticks out of the page.

## The merge table

The table of the last import is a card of its own: a line, a 9 px corner, a
quiet stripe on every second row, and padding on every side. Its rows no longer
touch the edge of the window.

The import preview, the DNS list, the portal list, the subnet answer and the
status list follow the same rule: a card with a 9 px corner, a stripe on every
second row and padding on every side. On a phone the preview card keeps all six
columns and a sideways swipe moves it; the window itself never runs wide.

## Copy to another board

A right-click on a tile has **Copy to board…**. The window lists the other
boards and the count of objects on each. One press copies the selection there,
with its sizes, its badges and any link whose two ends are in the copy. You stay
on this board, and the copy is one undo step on the board that took it.

## The Properties window

A device has one window: its card. **Properties** on a device tile opens the
card, and the card carries every move a device has: the tabs of facts, of
badges, of text and of look, and the quick row at the top.

The Properties window serves the other objects: a line, a pin, or a plain box.
A line shows its ends, its rate, its label and a button to delete it. A pin
shows a button to route a line through it, and a button to delete it.

It does not open by itself when you select an object. A window that opens on a
press can cover the tile you are about to press again. With nothing picked it
opens nothing and says so.

The selection toolbar (the small bar with **Group**, **Format**, **Duplicate**)
sits clear of the object: above it, or below it when there is no room above. It
never covers the words of the tile.

## The host name and the other columns

A device has a place for its host name, and for the other columns a scanner can
give:

| Field | Where it shows |
| --- | --- |
| Host name | Identity in the device card, and the Properties window |
| TTL | Identity, when the scan or the import has it |
| Comments | Identity |
| Packet loss | Identity, as a per cent |
| HTTP proxy | Identity |
| NetBIOS name | Identity |
| Web detect | Identity |
| HTTP sender | Identity |
| Filtered ports | Identity |

- **From the scan:** NetCraft reads `host` or `hostname` on the device record.
- **From an import:** the import reads the columns of Angry IP Scanner and the
  same names from other tools: `Hostname`, `TTL`, `Comments`, `Filtered Ports`,
  `Packet Loss`, `HTTP Proxy`, `NetBIOS Info`, `Web detect`, `HTTP Sender`.
- **By hand:** the device card has a **Host name** field. Write the name and
  press **Save device**. The name is kept in the record on the tile, so it stays
  with the board when the scan is gone.
- **The scan wins:** a value the scan gives is not replaced by an imported one.

## Bends on a line

A connector can go where you want it to go. Each bend is one point the line
must pass.

- **Add a bend:** press the line twice, or right-click the line and choose
  **Add a bend here**. The line splits at that spot.
- **Move a bend:** drag its small square.
- **Remove a bend:** press its square twice. The rest of the line stays.
- **Remove all bends:** right-click the line and choose **Remove the N bends**.
  The line snaps to its two objects again.

The two ends stay elastic: they stay on their objects and follow them when a
tile moves. The bends are static, so the middle of the line stays where you put
it. This is the setting you asked for: a static section, with dynamic ends.

A bend is a straight part of the run. Add two bends to make a clean corner.

## Properties window and keys

The **Properties** window follows the picked object and shows what you can do
with it, above the facts.

- A device: the card. Its quick row has Rename, Scan…, Link…, Fan out, Pin,
  Copy address and Status.
- A link: a Label field, Select the line, Delete link, the rate and the ends.
- A pin or a plain box: Route a line…, Copy title, Delete.

With nothing picked, Properties says so and opens no window. The **Pin** button
puts the pin beside the picked object, so the line has a short way to go.

The device card has the same moves at the top: Rename, Scan…, Link…, Fan out,
Pin.

Keys, when one object is picked and no field has the keys:

| Key | Does |
| --- | --- |
| N | Write the name |
| S | Scan this device |
| D | Open the device card |
| P | Open Properties |
| F | Fan out the wires |
| L | Connect to a system |

A script can change one thing:

```js
NetCraft.rename(id, 'edge-1')
NetCraft.scan(id, [22, 80, 443])
NetCraft.badges(id, [{ kind: 'type', src: 'type:router', shape: 'circle', at: 'outside-top-right', size: 30 }])
NetCraft.type(id, 'router')
```

## Scan one device

Right-click a device tile and press **Scan**. A small window asks what to try:

- **All** — the common ports NetCraft knows.
- **Range** — from one port to another, up to 1024 ports.
- **One port** — a single port.
- **Open now** — the ports the device has open now.

The window shows the number of ports. Press **Scan**. NetCraft asks the
PluginsCraft server to scan that address only, and says what it started. The
list looks again at 2, 7 and 14 seconds.

The window remembers your last choice, with its range or port, in this browser.
Open it again and press **Scan**: the same ports are tried on the new device.

A small **scan result** card opens at the right of the map. It shows the address,
how many ports were tried, the ports open before, the ports open now, and which
ports are new or closed. **Look again** asks the server for the latest state.
**Copy** puts the line in your clipboard. **Close** takes the card away. NetCraft
looks again at 2, 7, 14, 24 and 40 seconds.

A scan needs a PluginsCraft sign-in (owner or admin). If the server cannot
start, NetCraft says why in the panel.

## Saved badges

A badge you made once can go on another tile.

- Open a device card and press **Badges**.
- **Save** keeps a badge in the saved list. The list shows its picture and its
  plate shape, so you know it again.
- **Edit** changes the saved badge itself: its kind, its plate, its spot, its
  size, its words, its picture and its colour. **Save** writes the change. A copy
  that is already on a tile keeps its own look.
- The badge on a tile opens the same window: click the badge, then press
  **More…**. The title of the window says **Badge on the tile**; **Save** writes
  it to the tile as one undo step.
- **Place** puts a copy on this tile. **Save device** keeps the copy.
- **Copy** puts a second badge on the same tile, in a free spot.
- A placed or copied badge is a badge of its own. Change it and the saved badge
  stays as it was.
- The saved list is in this browser. It is not in the board file.

## Badge words and the name

A text badge and the name of the object are often the same words.

- **From title** copies the name of the object into the badge words.
- **To title** copies the badge words to the name of the object.

Both buttons are in the badge row and in the small box that opens when you press
a text badge on the map. The words field is wide, so the words you edit are
clear.

## The order of the badges

Every tile keeps one order: the **title** first, the **icon inside** second, the
**icon outside** third, and the other badges after them. A service mark stays
last. NetCraft puts the badges of an older tile in this order when the page
loads, and the card saves them that way. The order writes no undo step.

A tile that lost its title plate gets one back when the page loads. The plate
has no words of its own, so it follows the name of the object. A tile with no
badge at all is left alone.

## Two presses

Two quick presses on a badge open its own row in the device card. Two quick
presses anywhere else on a device tile open the card. A double press on a link
label writes the label; a double press on the line adds a bend.

## Fan out

A switch can carry more wires than a map can show. **Fan out** puts one device
in the middle and sends every wire to the outside, so each wire is easy to pick.

- Press **Fan out** in the Network tab, or right-click a device and choose
  **Fan out the wires…**.
- The device sits in the middle with its address and open ports. Hover the
  middle card to read its whole record.
- Every wire goes to a label at the edge: the other device's name and the port.
  Hover a label for that device: host, MAC, maker, ports, state and last seen.
- Press a wire or its label. The bar at the bottom says which wire it is, and
  gives **Disconnect**, **Open the other end** and **Close**.
- **Disconnect** removes the link. Undo puts it back.
- Escape closes the view.

Fan out is a view. It does not move the board, and it does not change a wire
until you press **Disconnect**.

## Pins

A pin is a small dowel a line can pass through, or end on. It keeps a run tidy
when many objects are in the way. It is a small circle with a cross, 22 px wide,
and it has no words.

1. Press **Pin** in the panel, or in the **Network** or **Scan** tab of the
   ribbon. A small pin lands in the middle of the view. It has no words. Press
   **Pin** in Properties to put it beside the picked object.
2. Route a line through it in one of two ways:
   - Right-click the line and choose **Route through a point…**, then click the
     pin.
   - Right-click the pin and choose **Route a line through this pin…**, then
     click the line.

The line now passes through the pin. The pin is bound to the line: move the pin
and the line follows it. The ends stay on their own objects.

A pin also takes a line end on any of its four sides: left, right, top and
bottom. Start or end a line on the pin with the link tool; the end snaps to the
side you point at.

## Status screen

**Status…** in the panel opens a full-screen list of every device in the scan,
and of the records the tiles carry when there is no scan.

- A state word and a colour dot: **Up**, **Down**, **Failing**, **Maint**. The
  word stays, so the state never rests on colour alone.
- Down devices come first, then failing, then maintenance, then up; inside a
  state the list runs in address order.
- The header counts them: `254 devices · 235 up · 19 down`.
- The filter shows one state; **List** adds the MAC, the maker, the service, the
  fault score and the last time seen. **Compact** takes them away again.
- The search box takes an address, a name, a PTR, a MAC, a maker, a port or a
  service. It reads as plain text, not as a pattern, and it works with the
  filter.
- **Export CSV** saves the rows on show, with the filter and the search applied:
  state, address, name, PTR, MAC, maker, open ports, service, health, last seen
  and whether the device is on the map. The file has a header row and opens in a
  spreadsheet program.
- A click on a row selects its tile on the map and closes the screen.
- Hover a row to read the whole record, even in **Compact**: address, host, PTR,
  MAC, maker, open ports, service, state and the last time seen.
- The screen fills the window, so it works on a phone and on a small gadget. At
  a width of 640 px and less, each device takes two lines: state and address,
  then name and facts.
- It reads the data again every five seconds while it is open; Esc closes it.

## Service checks

**Checks…** in the panel, in a device card or in the quick row of a tile runs
six checks of one device. The probe does them, because a page cannot send ICMP
or read a banner:

| Check | Answer |
| --- | --- |
| Ping | `2 of 2 answered · loss 0% · 3 ms` |
| HTTP | the code, the time and the size |
| HTTPS | the TLS version, the days left on the certificate, the name |
| SSH | the first line of the banner, e.g. `SSH-2.0-OpenSSH_9.6` |
| TCP | one port, open or closed |
| Prometheus | the code and a count of metric lines from `/metrics` |

- Each check has its own target, so you can try another port or path.
- **Run all six** does them in order. The window names the probe and says when
  it cannot answer. **Probe…** has the address.
- The last result of each check is a fact on the tile (`checks`), written
  through `status`. It stays after a reload, and the device card shows it under
  **Service checks**.
- A green word passes and a red one fails. A failed check does not change the
  state of the tile: the scan says whether the device answers.

## The rack

**Rack…** in the panel opens the physical page beside the network page.

- A **19"** rack has 48 U by default; a **10"** rack has 12. The U count can be
  set from 1 to 48, and it is kept per board.
- **Mount** takes a device tile, a width and a height, and a top U. U `0` finds
  the first free spot from the top. A width is `full` (12), `half` (6), `third`
  (4) or `quarter` (3) of the face, with a left, middle or right slot.
- A mount follows its tile: the state of the tile colours the mount, and the
  name of the tile is the label. It says "not on the map" when the tile is gone.
- **Mount every tile** fills the rack from the top with each device that has no
  mount. A device can be mounted once.
- **Patches** are copper or fibre runs from one port to another. **Import
  links** turns a network link between two mounted devices into a copper run.
- **PNG** saves the rack as a picture. Every change is kept in this browser, per
  board, so the rack comes back with the board.
- The rack is a layout, not a change to the map: it is not in an undo step and
  it does not go into the board file.

## Zones

**Zone…** draws a named, coloured frame around two or more selected tiles. It is
a board container: move the frame and the tiles inside move with it, and the
frame saves, copies and exports with the board. Rename it in Properties.

## Service tiles

**Services…** on one device makes a small tile for each open port, to the right
of the device, with a dashed link that says `port N`. This is the shape of the
Homelable canvas: a service is a node, not only a row in a table. Each tile is a
plain board object, so undo, copy and export work one tile at a time.

## Traffic

**Traffic…** reads a Prometheus instant query through the probe. The default
query is the archived TZSP exporter that a Homelable setup often uses:

```
sum by (from) (rate(tzsp_observed_bytes_total[5m]))
```

- The probe asks Prometheus, so CORS and a page on `https://` do not block it.
- The answer is a list, biggest first: source, bytes a second for a rate query
  (bytes for a counter), and whether the address is on the map.
- A row that matches a tile has **Show**, which selects the tile.
- The Prometheus address is kept in `localStorage['netcraft.prom']`.
- **Targets** reads `/api/v1/targets` and lists every exporter Prometheus
  scrapes, a down target first, with its last error. A target address on the
  map has **Show**. The YMatrix setup names `matrixdb_exporter` (9273),
  `node_exporter` (9100) and `gate_exporter` (9275), with Prometheus on 9090.
- Both calls go through the probe, so CORS and a page on `https://` do not block
  them.

Homelable is the source of these ideas. [HOMELABLE.md](docs/HOMELABLE.md)
lists all of its features and what is next for NetCraft.

## Library

**Library…** keeps pages beside the map: a page for the board, for one device,
or for a zone. Each page has a title, a body, tags, an owner, a review interval
and 50 revisions.

- `[[A page title]]` in the body is a link. The page lists its **links** and its
  **backlinks**: every page that points here.
- The search box finds a word in a title, a tag or a body.
- **Page for this device** starts a page from the scan facts: address, host
  name, MAC, maker and ports, then a **Notes** heading.
- A page with a review interval appears in the due count. **Reviewed today**
  moves it forward.
- **Save** keeps the old body as a revision. **Diff** shows the lines that
  changed; **Restore** puts the old body back, as a new revision.
- Pages are in this browser, per board: `localStorage` key
  `netcraft.library.<board id>`. A page is not in the board file or in undo.

## Discover with nmap

**Discover…** sweeps a private range with nmap, through the probe:

- The range starts as the /24 of the first device on the map. Only a private
  IPv4 range passes the guard.
- The probe runs `/sweep?range=` with `nmap -sT --top-ports 200` and reads the
  XML answer. It needs `nmap` on its computer.
- A host that no tile follows is in the list, with the MAC, the maker and the
  open ports the sweep found. **Approve** adds a tile with the sweep facts and
  a device key. **Hide** keeps it out of the next list.
- Hidden addresses are in `localStorage['netcraft.hidden.<board id>']`.

## The risk line and the needs file

A **need** is a link with `dep`, `port` and `why`: this tile needs that port on
that tile. When the port is not open on the serving tile, the panel shows a red
line: `1 need at risk: port 3306 on NAS is closed. Open Path.` The card of the
serving tile says the same under **Impact**.

**Path…** has **Export CSV** (a row for each need) and **Copy Mermaid** (a
`flowchart LR` graph for a document). Both read the needs on the board.

## The live pulse

A green pip beats on every device tile that answered the last poll. It gives a
short ack when a poll or a pulse brings data. A tile that is down has no pip.

**Pulse this device** in the device card asks the probe for an echo and the
first open port:

```
Echo      2 of 2 echoed · 4 ms · just now
Port 80   port 80 open · 7 ms · just now
```

Each line has a dot and its age. The pulse reads only; it does not change the
tile. The card keeps the answers until it closes. The pulse button is also in
the card's quick row.

The panel has a live line: `Live: 11 of 13 answered`, with the age of the newest
answer when one is known. Press it to open Status. The View window has a pip on
each row, beating for a device that answers now.

The pulse keeps the last 100 answers in this browser, with the board. The panel
shows `14 of 100 kept · 14 ok · 0 warn · 0 bad`. Press that line to open **Pulse
history**: every stored pulse, newest first, with its time, device, tone and
acks. A filter shows one tone. The card shows the last pulse of the device,
also after a reload.

**Pulse: on / off** in the panel turns the pips and the live line off. The
stored pulses stay.

**Pulse all** runs the echo and the port test for every device on the board,
three at a time. Stop ends the run after the current answers. Each answer goes
into the same log. The window shows `This run: 13 ok · 0 warn · 0 bad`.

## The overall map

NetCraft has three layers:

- a **room map**: one board with the device tiles, the zones and the links;
- a **rack map**: **Rack…** on that board, with U slots, mounts and patches;
- an **overall map**: one board with a card for each board.

The overall map is a presentation layer. A card stands for a whole board. It
carries the id of that board and a small picture of its objects. The objects
stay on their own board, so the overall map never holds a second copy of a
device.

Three **primary** boards are always there, even when they are blank:

- **Room 1**: the first room map, marked **Primary**;
- **Rack room 1**: the room for the rack map, marked **Primary**;
- **Overall map**: the master layout, marked **Master**.

A primary board keeps its **id**, not only its name. Rename **Room 1** to
**Living room** and it stays the primary room. NetCraft does not make a new blank
Room 1. A board has a **role**: **Room**, **Rack** or **Layout**. The list shows
the role beside the tag. The window lets a person set the role of a board that
is not primary and not the master.

A primary board does not move and is not deleted. It can be cleared when
needed: the board stays. NetCraft saves a snapshot in this board's Library first:
`Room 1 · cleared 10 Dec 2026, 18:20`. Open that page and press **Restore this
board** to put the objects back. Undo also brings them back at once. NetCraft
will not remove a primary board. If a board file loads without one, it makes it
again.

A new app renames its first blank board **First board** to **Room 1**. NetCraft
makes the other two. The master holds one card for every board, and it takes a
card for a new board at once. A card for a board that is gone does not stay.

One board is the master. Other layout boards can exist beside it. A layout
board shows **Make this board the master**; the old master keeps its cards and
stays a layout. The window tags the master and every other layout board. The
panel line reads `Master: 4 boards · 1 needs a look`.

**Maps…** in the panel opens the overall map window. **Add missing cards** adds
a card for a board that has none. **Tidy the cards** puts them in a grid, three
to a row. **Save a picture** writes a PNG of the cards, their mini maps and
their status. **Clear this board** empties a primary board and keeps the board.
**Present** hides the tabs, the ribbon and the panel, opens the master and fits
the map to the screen. Escape or **Exit presentation** returns.

The **All**, **Needs a look** and **Gaps only** buttons filter the board list,
the problems and the cards on every layout board. A hidden card is still on the
map; press **All** to show it again. A **gap** is not a fault: it counts a device
with no link and a port that no need uses.

A path at the top left of the map shows the layers:
`System › Room 1 › Rack room 1`. A press opens that board. The board in view
has a bold name. A room or layout outside the primary pair shows its own name
after System. When a filter hides a card, the path shows **All cards**, so a
person can bring every card back without a window.

A card says how many devices the board has, its tone, the first problem, and
the time: `down for 2 h`, `scan 4 min ago`, or `pulse 2 min ago`. A fault with
a time shows how long it is there.

- red: a device is down, or a need names a port that is closed;
- amber: a bad check, a link to a down device, a link end with no object, or a
device in maintenance;
- green: all clear.

The panel line says `Overall: 5 boards · 2 need a look`. Press it to open the
window. The window lists every board and every problem: devices down, needs at
risk, links down, link ends with no object, devices with no link, and ports that
no need uses.

The card is a placement. Move it or resize it to lay out the whole system. A
press twice opens that board. The card's own **Properties** window says the same
and offers **Open the board**, **Refresh status** and **Remove the card**. It
does not offer object edits, because the objects belong to the other board. A
renamed board renames its card, unless a person gave the card a name of its own.

A mini map is drawn on the page, so a zoom keeps it sharp. A FlowCraft PNG or
SVG export of the overall board shows the frame and the board name, but not the
mini map. **Save a picture** in the window writes the full view, mini maps
included.

## MCP

`mcp/server.mjs` is a small MCP server with no npm packages. It reads one board
file and gives a client seven tools: `board_summary`, `list_items`, `get_item`,
`add_note`, `move_item`, `link_items` and `export_needs`.

Export the board as JSON (File → Export), then:

```sh
node mcp/server.mjs --board ~/Downloads/board.json
```

`mcp/README.md` has the client config, the tool shapes and the limits.

## Import from another scanner

**Import from another scanner** in the panel takes what Angry IP Scanner and
other tools export:

- paste the rows, or choose a `.csv`, `.tsv` or `.txt` file;
- **Join by** IP address or MAC address;
- tick **Replace the names the scan already has** if the import is the better
  source for names.

NetCraft reads the address, the host name, the MAC, the maker, the open ports,
the TTL, a comment, the filtered ports, the packet loss, the web detect and the
HTTP sender. CSV with a header row, tab rows and plain rows all work; a row
without a header is read as the first address, the first MAC, and the rest as
the name.

An Angry IP text export lines up its columns with spaces. NetCraft cuts each row
at the header starts, so an empty cell stays empty and a full cell does not move
into the column beside it. An overlong web-detect value that runs into the HTTP
sender is put back in its own column. The word `[n/a]` means an empty cell.

The preview shows the first rows before any of them join. A row with more cells
than the header gets a small warning, and the line above counts those rows. A
value in the MAC column that is not six pairs of hex is left out, with a warning
on the row: the device keeps its own MAC. The Import button says how many rows
it will read, such as **Import 254 rows**.

The panel also remembers the last import: the time, the file name and the row
count. A paste counts as "Pasted rows". The report says how many rows joined and
how many are kept for the next scan.

The rows stay in this browser and go back onto the scan after every poll, so a
refresh does not throw them away. Imported ports are added to the open ports; an
import never takes a port away.

## Read a capture file

**Import → Capture file** reads a `.pcap` or `.pcapng` file and puts its rows in
the same box. The work happens in a worker, so the board stays responsive.

Wireshark, compiled to WebAssembly (Wiregasm), reads the file. Each TCP and UDP
conversation becomes a row for each end that keeps an open service port, and the
comment says the bytes and the frames. A client with only an ephemeral port is
counted but gets no row of its own. The line under the buttons names the
addresses, the packets and the busiest pairs, such as
`10.0.0.5 → 192.168.1.1 :53 · 162 B · udp`. The history calls the source
`Capture test.pcap`.

Under the line sits **Draw N links**. Each pair of addresses that both have a
tile on the map becomes a dotted link, with the ports, the bytes and the
protocol in its words, such as "port 53, 80 · 270 B · udp/tcp". Several
conversations between the same pair make one link, not a pile. The head of the
arrow points at the side that answers on the ports. A pair that already has a
link is skipped, and the line under the buttons says how many pairs had no
tile.

A pair with a tile at each end also gets **Needs…**, one row per pair. A
capture is one moment, not a need, so NetCraft asks first: "Say that Capture
client needs port 53 on Capture gateway?" The answer is stored as a person's
fact, with "from a capture" as the reason and `source: said`, and the row then
says **Said**. The link window shows the source.

The engine is 76 MB and sits in `assets/wiregasm/`. It is fetched only when a
person chooses a capture, and the browser keeps it after that: the first load
took about 50 seconds on a local server, the next one 6 seconds. A copy without
that folder still does every other thing; the Import window then says the image
is not there.

```sh
npm install @goodtools/wiregasm
npm run fetch-wiregasm        # copy the engine into assets/wiregasm
npm run test-pcap             # write shots/test.pcap: 4 frames
node tools/pcap-rows.mjs shots/test.pcap --links
```

`tools/pcap-rows.mjs` prints the same rows from the command line, which is a
quick way to see what a capture holds before you load it.

The licence of the engine is GPL-2.0-or-later, like Wireshark; see
`assets/wiregasm/LICENSE`.

## History

**History…** on the panel keeps a record of the scans. It is a small SQLite
file in this browser (sql.js, 650 kB, loaded with the first scan). The record adds a line when a port opens or closes, or when a device comes or
goes. The sample data never goes in. It loads on the first scan, or on the first
card that shows closed ports.

The window shows five counts (polls, devices, open ports, closed ports, changes
in seven days), a line for each of the last 12 polls with the count of changes,
the lines of the last 30 changes, the ports that closed, the devices that are
away now, and the ports new in the last seven days.

A poll that changes nothing still has a line in the digest. A repaint of the
same scan does not: the record writes a poll once, by its time. Each empty
list says what it means: "No port has closed in the record", "Every device that
was seen is here now", "No new port in the last 7 days". An empty record says
so, and says that the sample data is never written down.

A poll is stamped with the time this page read the scan, not the scan's own
old time: a server that has not scanned for two hours still makes a new poll
now. A scan time is read in seconds, in milliseconds or as an ISO string. Two
reads in the same millisecond step one apart, so each has its own line. A
repaint of one snapshot writes nothing. The panel shows the last hour in one
line: "Last hour: 3 polls · 13 changes".

Below them is a query box. The tables are `poll`, `dev`, `port` and `event`.

```sql
-- the two QNAP boxes, open ports only
SELECT ip, port, first_at, last_at FROM port
WHERE ip IN ('192.168.43.8', '192.168.43.41') AND open = 1
ORDER BY ip, port;

-- what closed this week
SELECT ip, port, last_at FROM port WHERE open = 0 ORDER BY last_at DESC;

-- the times a device was away
SELECT at FROM event WHERE ip = '192.168.43.41' AND kind = 'away' ORDER BY at DESC;
```

**Copy** gives the result as CSV. **Save the file** gives the whole record as
`netcraft-history.sqlite`, which opens in any SQLite tool. **Clear** empties it
after a confirm, and the next poll starts a new record. The file holds 60 days
and is written 1.5 seconds after a change, so a reload keeps it.

The query box changes rows but not the tables: `DROP`, `ALTER` and `DETACH` are
refused, because a lost table would lose the history the record exists for.

A device card shows the ports that stopped answering, under **Open now**, as
hollow squares. The hover names the day: "port 9000 · closed 10 Dec". A press on
**Clear** there clears the port history of that one device.

## Debug

**Debug…** (the panel or the Network tab) shows the log: every scan ask and
answer, the sort, the write to the record, the map, imports, captures, needs, a
path, and every failure. The newest 15 lines are shown in full. Below them are a
digest by kind for the last hour, a filter, and the whole log in a scroll, with
**Copy**, **Save** (`netcraft-debug.log`) and **Clear**. The log keeps 400 lines
in memory and the last 160 in this browser. **Write each line to the browser
console** is off by default.

The flow strip in the panel and in the Debug window names the five stages:
**Scan, Sort, Record, Map, Log**. A dot crosses them when a line is written, and
the stage that just ran lights up. The system's reduced-motion setting stops the
movement, and the stages still light.

## Where the facts come from

`docs/DATA-LAYERS.md` sets out the five layers: what the scan **hears**, what the
board has **seen**, what NetCraft **works out**, what a person **says**, and what
an import or a **capture** adds. A scan may add a port; it does not take away a
port a person typed. The record keeps the day each port first answered, and the
day it stopped.

The same note sets out the dependency edge: a link with `dep`, `port` and `why`,
read as "this tile needs that port on that tile". The card of a device lists
**Impact**: what needs it, one and two hops away, with the port each one needs
and whether that port answers now. **Path** (the chain between two tiles) and
the single-point list are still open.

## Right-click on a device

Press a device tile with the right mouse button. The menu gets rows of its own:

- **Open 80 · http** — one row for each open port the scan found, up to six, with
  the name of the service.
- **Open another port…** — the usual services in a list with a search box.
- **Scan more ports on 192.168.43.8…** — the scan panel takes the device address
  and its open ports, so you add more and press **Scan now**.
- **Connect to another system…** — the other tiles as a list: the name and its
  state on the first line, the address and open ports on the second. Hover a row
  for the whole record: host, PTR, MAC, maker, ports, state and last seen. A
  search box takes an address, a name or a port. It links this tile to the tile
  you pick.
- **Copy 192.168.43.8** — the address goes to the clipboard.

The port you open becomes a small text mark at the top left of the tile, such as
`ssh 22` or `web 80`, and the card keeps it under **Service**. The browser opens
a page or a terminal for http, https, ftp, ssh, telnet, rdp, vnc and rtsp. A
database or a file port has no page, so NetCraft copies `address:port` instead.

## Status detail

Every tile keeps the state it was last seen in, and the card shows the detail
under **Status**:

| Row | What it says |
| --- | --- |
| State | `up`, `failing` (answers, but a check fails), `down`, or `maintenance` |
| Since | When this state began, counted from the local record |
| Last poll | When the scan last looked at the device |
| Up 24 h / 7 d | The checks the server reports, when it sends them |
| Last seen | The last answer, when the device is down |
| Failed checks | The checks that failed, e.g. `HTTP 443, PING` |
| Changes | The last few state changes and when they happened |

**Maintenance mode** is a switch in the card. The tile turns amber, the label
says `maintenance`, the state ring turns amber, and the record still keeps what
the scan saw. It is a change of yours: one undo step. A poll keeps it, and it
does not stop the scan from looking.

The state ring on the tile uses four tones: green `up`, red `down`, amber
`maintenance`, grey for a reading that is out of date.

## The device dialog

Press a device tile twice. The card is in network order, not drawing order.
When the card is open and you pick another device, the card follows the pick
and keeps the tab you were on.

- **Identity:** IPv4, IPv6, MAC, maker, PTR and the device key.
- **Status:** state, up 24 h / 7 d, last seen.
- **Ports:** the ports open now, and the number on the device.
- **Role on the map:** device type, body shape, and the name on the tile.
- **Badge:** the picture, where it sits, and how big it is.
- **Look:** fill, line, and the state colour.

It also lets you change the object:

- **Name:** line 1 of the label.
- **Device type:** any of the 25 types. It sets the body shape and the badge
  picture to match.
- **Body shape:** square, circle, triangle, diamond or hexagon. Pick one the
  type does not give you.
- **Badges:** a list. Each row has a kind (what it is, the title, state ring,
  alert mark, your picture), a plate shape, the ring and the spot, the size, and
  a remove button. **Add a badge** makes another row. A type, a body and a badge
  you pick stay, even when the scan sees another type.
- **Text badge:** a badge that holds words, not a picture. It starts with the name
  on it. Type any words, pick the plate (square, round pill or no plate), the
  spot, XS, S, SM, M, ML or L for the text size, and the text colour with the
  small colour box. The plate line is 8% thicker than the line of the other
  badges, so the words read as a label and not as a mark.
  It sits on the same spots as the other badges and takes a square, a round or
  an oval plate. The name stays on the pill while the body holds the text
  layout, so the name does not use the body space.
- **Status or icon:** each badge row has **Status** and **Icon**. Status gives it
  the colour of the device: green, amber or red, or the health score. Icon keeps
  the picture alone on a white plate.
- **Port table place:** the port table takes the same spots as a badge: inside
  the body, on the line or outside it, on any of the nine sides.
- **Eight snap points:** a link end snaps to the nearest of eight points on the
  body, the four sides plus the four corners. A corner exit turns to the side
  that faces the other end, so the line stays clean.
- **Port squares are glue points:** press the link tool and start or end a line
  on one square of the port table. The square turns blue while you point at it,
  and the line leaves the square through the edge that faces the other end. The
  link stores the square as `p:7`, so the line follows the square when the tile
  moves or the table changes. The device card reads it as `port 7`.
- **Size steps:** a badge has six sizes, XS, S, SM, M, ML and L. XS (16 px) is
  the floor: it is the smallest size that still shows the mark and its words, so
  a badge never goes below it. The steps above it grow from there.
- **Ports in all:** the scan knows the open ports, not the total. The number is a
  guess from the shape (a switch 24, a router 5, a camera 1) and never less than
  the ports already open. Change it to what you know.
- **Colour:** fill and line, or **Follow the state colour** to keep green and red.
  A colour you pick stays through a refresh.

**Save** writes the change as one undo step. **Close** or Escape leaves the tile
as it was.

## Lean view

**Lean view**, or `?net=1` on the address, leaves the map and the menu:

- the Shapes panel and the brush sliders go;
- the sheet bar (tracing paper, clear film, Snap, Commit) goes;
- the Insert, Design, Process, Mind Map and Review tabs go.

`?net=1` and `?net=0` set the choice for the next visit too, and the menu shows
which one is on. The tabs are hidden by CSS in `js/netcraft.js`, so a rule can
be deleted to bring one back.

## Scripts

`window.NetCraft` sits beside `window.CraftBoard`:

```js
NetCraft.devices()   // [{ id, key, label, shape }] — the objects that follow a device
NetCraft.stencil(d)  // the shape a device would get: server, router, … or ''
NetCraft.data        // the last scan result
NetCraft.place()     // same as the Add button
NetCraft.paint()     // same as a refresh repaint
NetCraft.facts()     // true while the third line shows
NetCraft.lean()      // true in lean view
NetCraft.scroll()    // redraw the scrollbar thumbs now
```

## A name lookup in the card

The **Facts** tab of the device card has **Name lookup**. Press **Look up the
name** and the card asks DNS over HTTPS for the PTR name of the address, then
for the A record of that name. The rows stay while the card is open, and the
answer is kept for this visit.

A private address is not sent to the public resolver. The card says so, and
shows the scan's host name or PTR when it has one. The probe can ask the local
DNS later.

A public address also has an owner. The **DNS…** window asks RDAP for it.

## The probe

A page cannot send ICMP, SNMP or Wake-on-LAN. A small Node script can. The
script sits in `probe/`; start it with:

```sh
node probe/probe.mjs
```

It listens on `http://127.0.0.1:7077`. **Probe…** in the panel tests it and
pings one address through it. The panel has a probe status line: not set,
`ready on <host>`, or `down at <address>`, so a check that does nothing has a
named cause. The script also answers `/trace`, `/dns`,
`/snmp`, `/wol` and `/tcp`; see `probe/README.md`. It needs no npm packages.

A browser can block a page on `https://` from calling `http://127.0.0.1`. Load
the app from this computer, or from the bundle, to use the probe.

## Next

- The single-point list: two or more dependents and no second copy of the port.
- A batch write for ports, so a /16 does not run one statement a port.
- The Proxmox layer, then SNMP through the probe.
