# The probe

NetCraft reads the network with what a browser can do: PluginsCraft for scans,
DNS over HTTPS for names, RDAP for owners, and a TCP connect for "is this
port open". Some jobs need a socket, and a page has none.

`probe/probe.mjs` is a small server for those jobs. It runs on a machine on the
same LAN, on `127.0.0.1:7077`, with no dependencies. See
[`../probe/README.md`](../probe/README.md) for the calls.

## Endpoints

| Path | Job | Root? |
| --- | --- | --- |
| `/health` | who and where the probe is | no |
| `/ping` | a real ICMP echo, through the system `ping` | often |
| `/trace` | the hops to a host, through `traceroute` or `tracert` | often |
| `/dns` | A, AAAA, MX, TXT, CNAME, NS, PTR | no |
| `/snmp` | an SNMP v1 GET of one OID (sysDescr, sysName, sysUpTime) | no |
| `/wol` | a Wake-on-LAN magic packet | no |
| `/tcp` | one TCP connect, with the time | no |
| `/http` | one GET: code, time, size, final URL | no |
| `/tls` | the TLS handshake and the certificate: protocol, days left, name | no |
| `/ssh` | the first line of the SSH banner | no |
| `/prom` | a scrape of `/metrics`, with a count of metric lines | no |
| `/promquery` | an instant Prometheus query | no |
| `/promtargets` | the active Prometheus scrape targets | no |
| `/sweep` | nmap over a private IPv4 range, as XML | no |

## Still out of reach

| Job | Why |
| --- | --- |
| Raw ICMP from Node | a raw socket needs root or `CAP_NET_RAW` |
| LLDP and CDP neighbours | a layer-2 frame needs a raw socket |
| An ARP sweep | a raw socket, or a full ping sweep |
| A traceroute made inside Node | the ICMP error reply needs the same right |

## How the page uses it

**Probe…** in the panel has an address (default `http://127.0.0.1:7077`), a
**Test** button and a **Ping** button. **Test** asks `GET /health` and shows the
host and the tools the probe found. **Ping** asks `/ping` for the address in the
window. **Checks…** on a device uses `/ping`, `/http`, `/tls`, `/ssh`, `/tcp`
and `/prom`, and keeps the last result of each on the tile. **Traffic…** uses
`/promquery` and `/promtargets`. **Discover…** uses `/sweep`; a public range is
refused. The panel has a status line: not set, ready on the probe host, or down
at its address.

A page on `https://` can be blocked by the browser from calling
`http://127.0.0.1`. Open the app from this computer, or from the bundle. The
window names that block when the call fails.

The probe is a prototype. The page does not start it. It ships inside the
NetCraft folder, so both zips carry it.
