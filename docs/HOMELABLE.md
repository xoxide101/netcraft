# From Homelable

[Homelable](https://homelable.net/) is a self-hosted inventory for a home lab:
checks, a document library, discovery and a rack. It is open source. This page
maps its features to NetCraft and says what is built, what is next, and what a
page cannot do.

NetCraft keeps its own design. It does not copy Homelable code. It takes the
ideas, and fits them to a board that runs in the browser.

## Built in v174

### Service checks

Six checks of one device, in **Checks…** (panel, device card, or the quick row
of a tile):

| Check | What it asks | Where it runs |
| --- | --- | --- |
| Ping | ICMP reachability, two echoes | probe `/ping` |
| HTTP | a 2xx or 3xx answer, with its time and size | probe `/http` |
| HTTPS | the TLS endpoint, its protocol and certificate days | probe `/tls` |
| SSH | the first line of the TCP/22 banner | probe `/ssh` |
| TCP | one custom port | probe `/tcp` |
| Prometheus | `GET /metrics`, and a count of metric lines | probe `/prom` |

- The probe is the small Node script beside the app, because a page cannot send
  ICMP or read a banner with its own rights. The checks window names the probe
  and says when it cannot answer.
- Each check has its own target, so a person can try another port or path.
- **Run all six** runs them in order.
- The latest result of each check is a fact on the tile (`checks`), written
  through `status`, so it survives a reload and the card shows it.
- A pass is green, a fail is red, and the check words are in the card.

### The rack

**Rack…** in the panel draws the physical page beside the network page.

| Homelable | NetCraft v174 |
| --- | --- |
| 19" / 10", 1–48U | a size and a U count, kept per board |
| U slots | a U grid, numbered every row and marked every five |
| 12-column face, half / third / quarter | widths of 12, 6, 4 and 3 of 12, with a left / middle / right slot |
| faceplates, SVG catalog | a face word by device (switch, patch, pdu, nas, server, router) and a colour by state |
| live status | the mount takes the state of its tile: up, down, maintenance, not seen |
| inventory | a list of mounts with their U range, width and height |
| patch mode | a patch is copper or fibre, from one port to another, drawn in the right gutter |
| import links | a network link between two mounted devices becomes a copper run |
| PNG export | **PNG** saves the rack as a picture |
| autosave | every change is kept in this browser, per board |

- A mount follows a device **tile**, not a name: move or rename the tile and the
  mount follows. Delete the tile and the mount says "not on the map".
- A mount is one device. The same device cannot be mounted twice.
- **Mount every tile** fills the rack from the top with each device that has no
  mount.
- The rack is a layout of this board, so it is kept with the board id in this
  browser. It does not go into the board file, and it is not in an undo step.

### Zones, service tiles and traffic (v175)

- **Zone…** makes a named, coloured frame around the selected tiles. The frame
  is a container: move it and the tiles move. This matches a zone on the
  Homelable canvas.
- **Services…** makes one small tile for each open port of a device, with a
  dashed `port N` link back to it. These are the FTP, SMB and HTTPS nodes on the
  Homelable screenshot.
- **Traffic…** reads a Prometheus query through the probe. The default query is
  the TZSP exporter:
  `sum by (from) (rate(tzsp_observed_bytes_total[5m]))`. A series that names an
  address on the map gets a **Show** button. The exporter is archived, but its
  metric is plain: `tzsp_observed_bytes_total{from, to, protocol, listen_port}`.
- **Targets** in the same window lists the exporters Prometheus scrapes, down
  first, with the last error and a **Show** for a target on the map. This
  covers the YMatrix setup: `matrixdb_exporter` on 9273, `node_exporter` on
  9100 and `gate_exporter` on 9275.

## Built in v177

| Homelable feature | How NetCraft does it |
| --- | --- |
| Library: documents attached to a device, node, canvas or nothing | **Library…**. A page has a title, a body, tags, an owner (a tile or the board), a review interval and 50 revisions. |
| Wiki-links and backlinks | `[[Title]]` in the body is a link. Every page lists its links and the pages that point at it. |
| Full-text search | The library search reads titles, tags and bodies. |
| History, 50 revisions, a line diff, restore | Each save keeps the old body. **Diff** and **Restore** are in the page. |
| Review interval and "needs attention" | A review interval on the page; the library and the panel count what is due. |
| Scaffolded device page from scan facts | **Page for this device** starts from the address, host name, MAC, maker and ports. |
| nmap discovery sweep and a review queue | **Discover…** calls the probe's `/sweep` on a private range. Each unknown host is **Approve** or **Hide**. |
| MCP | `mcp/server.mjs` gives a client seven tools on one board JSON export. |

## Next

| Homelable feature | Plan for NetCraft |
| --- | --- |
| Folders, or a Devices tree by zone, group, type, subnet, rack, vendor or tag | One tree with a switch for the pivot. A page joins a tile, so the tree already has the device groups, types, subnets and the rack. |
| SQLite FTS5 | Search scans titles, tags and bodies now. FTS5 only if the library grows past a few hundred pages. |

## Why some jobs stay on the probe

A page cannot send ICMP, open a raw socket, run nmap, read an SSH banner or see
a TLS certificate. The probe can, on the machine that reaches the LAN. The page
keeps the results as facts. This is the same split as the rest of NetCraft: the
browser reads what it can, and the probe does what needs a socket.
