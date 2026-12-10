# Feature map: Angry IP Scanner, WhatsUp Gold, and the next tools

This page lines up the features of two mature network tools with NetCraft. It
says what NetCraft has now, what is a small step, and what does not fit a map
that runs in a browser. It ends with the tools NetCraft should read next.

State: **have** = in NetCraft today; **part** = a smaller form exists;
**plan** = on the list, not built; **no** = not a fit for this app.

## What NetCraft has today

- A live map of scan devices: tiles, badges, links, paper sheets, sections.
- A scan through the PluginsCraft service: address rows, presets, port modes,
  a poll every 5 to 30 seconds, stop and rescan.
- Device facts: address, name, host name, MAC, maker, open ports, TTL, filtered
  ports, packet loss, proxy, web detect, HTTP sender, NetBIOS, comments.
- Import from Angry IP Scanner: CSV, tab and fixed-width text rows, join by IP
  or MAC, a preview with row warnings, a row count on the button, and the last
  import with its file name and time.
- Status views, a fault score, a CSV status export, a PNG/SVG/JSON board export.
- The state counts in the panel (Down, Failing, Maint, Up), each a door to the
  status list at that state, and refreshed after every poll.
- The host map: every device as a small hexagon, grouped by state or maker,
  coloured by state. A press selects the tile and centres the map on it.
- A subnet calculator: address and prefix in, network, hosts, broadcast and
  mask out. The ping history of a device shows as a strip of the last polls.
- Portals: export a Dashy config, or import a Dashy config or an Nginx Proxy
  Manager export. A device keeps its real page, and the card gets a Portal
  button.
- The host map shows text or the tile icon in each hexagon. **Board view**
  shows the icons in the board layout. A hover or a hold gives the details.
- The import confirms each row: the device it joined by IP or MAC, and what
  changed. The merge table keeps the rows, with the tile icon on the left.
- A DNS lookup with DNS over HTTPS, and RDAP for a public address. Both work
  from the page, with no server of your own.
- Undo, redo, hover cards, port menus, and one light dialog style.

## Angry IP Scanner 3.12

| Angry IP feature | NetCraft counterpart | State |
| --- | --- | --- |
| IP range, netmask or CIDR feeder | Scan setup with address rows and a preset for the local /24 | have |
| Random feeder | Not on the map: a scan starts from an address row | no |
| Text or CSV feeder of addresses | Import a file; an address without a scan row is kept for the next scan | part |
| Favourites and recent ranges | Saved scan presets and saved status views | part |
| Pingers: ICMP, UDP, TCP, ARP | The PluginsCraft scan: ping, ARP and TCP probes | part |
| Threads, timeout, probe count | The scan speed and the port preset | part |
| Open ports from a custom list with ranges | Port presets and a custom list (up to 4096 ports) | have |
| Filtered ports | Read from the import, stored on the device | have |
| Per-host ports from a feeder file | Ports come from the scan, then the import adds to them | no |
| UDP ports | The scan is TCP | plan |
| TTL, packet loss | Read from the import, on the device and in the CSV | have |
| Host name and reverse DNS | Name and host name from the scan and the import | have |
| MAC address and maker (OUI) | MAC and maker from the scan and the import; the maker is in the hover card and the CSV | have |
| NetBIOS info | Read from the import and kept on the device | part |
| Comments | Read from the import and kept on the device | part |
| Web detect and HTTP sender | Read from the import, kept on the device; an overlong value is put back in its own column | have |
| HTTP proxy detect | Read from the import | have |
| Custom fetcher and plugin API | No plugin API in the browser build | plan |
| Load an old export | Import the same text | have |
| Alive-only and open-port filters | Status views by state, ports and fault score | have |
| Export TXT, CSV, XML, IP:Port, SQL | CSV status export; the board as PNG, SVG and JSON | part |
| CLI and cron | A browser poll only; a saved scan can run on a schedule in PluginsCraft | plan |
| Openers: browser, SSH, telnet, FTP, ping, traceroute, whois | A port press opens the page or copies the address | part |
| No monitoring, no map | The live map, polling, a fault score and status views | have |

## WhatsUp Gold 2024 / 2025

| WhatsUp Gold feature | NetCraft counterpart | State |
| --- | --- | --- |
| IP range, subnet and single-host discovery | Address rows and rescan | have |
| SNMP Smart Scan, ARP, CDP and LLDP discovery | Scan plus ARP; no SNMP or LLDP yet | plan |
| WMI, SSH, VMware, Hyper-V, cloud discovery | Not in the browser build | no |
| Credentials library and scan rules | None: the scan service holds its own access | no |
| Scheduled discovery and rescan | The poll; a saved schedule is a PluginsCraft job | plan |
| IP exclusions and shared-address rules | Address rows and saved groups | part |
| Active monitors: ping, TCP, HTTP, SNMP, scripts | Ping and port checks from the scan | part |
| Passive monitors: syslog, traps, NetFlow | None | plan |
| CPU, memory, disk and interface history | No history; the map shows the last poll | plan |
| Thresholds, Alert Center and actions | Fault score and status views; no alert rule yet | plan |
| Email, SMS, Slack, Teams, ServiceNow actions | None | plan |
| Layer 2 and Layer 3 topology maps | The device map with links and sections; links are made by hand | part |
| Dependency views and NOC view | Sections, sheets and status views | part |
| 200+ reports and scheduled reports | The status CSV and the board export | part |
| Maintenance windows | A device can be set aside on the map | no |
| REST API and webhooks | No server API; the page has `window.NetCraft` and `window.CraftBoard` | part |
| Credential-driven role and model data | Maker, name and ports from the scan | part |

## Datadog Infrastructure (2025)

| Datadog feature | NetCraft counterpart | State |
| --- | --- | --- |
| Infrastructure list of every host | The status window: every device, state and facts | have |
| Host and container maps with color and shape | The device map; hosts only, no containers | part |
| Live containers and processes | Not in the browser build | no |
| Custom metrics and dashboards | Device facts from the scan and the import; the map is the board | part |
| Network monitoring: TCP, HTTP and SSL checks | Port scans; an HTTP port opens the page. No SSL date check | part |
| End-user device monitoring (RUM) | None: NetCraft watches devices, not browsers | no |
| Kubernetes, serverless, cloud cost and storage | Not a fit for a LAN map | no |
| Monitors, thresholds and alerting | Fault score, the state counts and the status list; no alert rule yet | part |
| 800+ integrations and an API | Import files today; a REST read is the next step | plan |

## Site24x7 (2025)

| Site24x7 feature | NetCraft counterpart | State |
| --- | --- | --- |
| Monitors for websites, servers, network and cloud | One device tile per address; ports as the check | part |
| Automatic discovery and network maps | The scan, the map and the links; topology is made by hand | part |
| Network performance: SNMP CPU, memory and interfaces | Ports and ping only; no SNMP yet | plan |
| Traffic, NetFlow, config manager, IPAM, VoIP | None | plan |
| Dashboards with Down, Trouble and Maintenance counts | The state counts in the panel, and the status list behind them | have |
| Alerting, on-call and reports | Fault score, status views and the CSV export | part |
| A phone app with the monitor list | The map and the status list work on a phone; no app to install | part |

## Grafana Cloud Traces, Datadog Host Map and Network Path (2025)

| Feature | NetCraft counterpart | State |
| --- | --- | --- |
| Host map: a dense grid, group by a field, fill by a metric | The host map window: group by state or maker, colour by state. No metric fill | part |
| Trace waterfall and span detail | None: NetCraft has no request data | no |
| Service graph built from traces | Map links between devices; made by hand | part |
| Network path with hop latency and packet loss | Map links show a path through the tiles; no traceroute data | plan |
| Latency and reachability timeline | The ping score and the last-seen time; no chart | part |
| Trace-to-host link by host name or tag | Match on the host name when a trace import arrives | plan |
| Explore, alerts and dashboards | Status views, the state counts and the host map | part |

## Prometheus (2025)

| Prometheus feature | NetCraft counterpart | State |
| --- | --- | --- |
| Metric scrape and a time series for each target | The scan is a snapshot; no stored metrics | no |
| PromQL queries | None | plan |
| Alert rules and Alertmanager | Fault score and the state counts; no rule yet | part |
| Service discovery for cloud and Kubernetes | Scan address rows and saved groups | part |
| Exporters: node, blackbox, SNMP | Port checks; no exporter data | part |
| Grafana dashboards over the data | The map, the host map and the state counts | part |
| Remote write and long-term storage | Not a fit for a browser map | no |

## NETworkManager (2026.11)

| NETworkManager tool | NetCraft counterpart | State |
| --- | --- | --- |
| IP Scanner | The scan, with names, MAC, maker and ports | have |
| Port Scanner | Port presets and a custom list | have |
| Ping Monitor | The poll, the fault score and the new ping strip on a device | part |
| Traceroute, with a map of the hops | Map links show a path; no hop data | plan |
| DNS Lookup | The new DNS… window, with DNS over HTTPS | have |
| SNMP and LLDP/CDP capture | None yet | plan |
| Subnet Calculator | The new Subnet… window | have |
| RDP, SSH, PuTTY, VNC and Web Console | A port press opens the page or copies the address | part |
| Wake-on-LAN | A browser cannot send the UDP packet; needs a server | plan |
| WiFi, interfaces, firewall, hosts file | Not a fit for a map in a browser | no |
| RDAP and whois | RDAP for a public address, in the DNS window | part |

## Dashy (2025)

| Dashy feature | NetCraft counterpart | State |
| --- | --- | --- |
| Sections and items with a title, a url and an icon | The map and the host map; a Dashy export groups by maker | have |
| A YAML config file | Export `dashy-conf.yml`; import a Dashy config | have |
| Status checks for each item | The scan and the poll; no Dashy check yet | part |
| Icons from a site, a file or a font | A fixed server icon in the export | part |
| Themes, layouts and widgets | The light and the black skin | part |
| A config editor in the page | The Portals window reads a config | part |

## Nginx Proxy Manager (2025)

| Nginx Proxy Manager feature | NetCraft counterpart | State |
| --- | --- | --- |
| Proxy hosts: a domain, a forward host and a port | Import the hosts and give each device its real page | have |
| SSL certificates and a forced HTTPS | The import reads `ssl_forced` and uses https | have |
| Access lists and basic auth | None | no |
| Redirections and custom locations | None | no |
| Streams (TCP and UDP) | None | no |
| A database of hosts | Import the API JSON or a CSV from the database | have |

## Tools to read next

| Tool | Hook | What NetCraft gains | First step |
| --- | --- | --- | --- |
| Nmap | `nmap -oX` XML output | Ports, service names and versions, OS guesses, script results; a scan of one host from the tile menu | Parse an Nmap XML file into the import rows and mark the source as Nmap |
| Zabbix | JSON-RPC API | Problem and availability state per host, inventory, triggers as map colour | A small settings window for URL, token and host match; read `problem.get` |
| LibreNMS | REST API `/api/v0` | Neighbour links from LLDP/CDP, interface graphs, alert state | Read `devices` and `links`, then draw the links as map links |
| PRTG | HTTP API (`table.json`) | Sensor tree, Up/Warning/Down state, last values | Read `content=sensortree`, match by host |
| Fing | Local API on port 49090 | Fast presence, device type, make and model, first and last seen | Read `/1/devices` on the local network; merge by MAC |
| Netdiscover | ARP scan, text output | Hosts that ignore ICMP, with MAC and maker | Import its table with the existing parser |
| Datadog | REST API v1/v2 (`/api/v1/hosts`, monitors) | Host state, tags and monitor results as the tile colour | Read the host list with an API key and match by name or address |
| Site24x7 | REST API with OAuth | Monitor state (up, down, trouble, maintenance) and response time | Read the monitor list and show it as the state counts |
| Grafana Cloud Traces | OTLP traces and the Grafana API | A service graph and a trace-to-host link | Read the service graph, then draw its edges as links |
| Datadog Network Path | Network path data (hops, RTT, loss) | A hop path with latency and loss per hop | Read one path for a chosen device, then draw the hops over the map |
| Prometheus | HTTP API `/api/v1/query` | `up` and node metrics as the tile state | Read `query=up` and match each series by instance |
| NETworkManager | CSV or JSON export of the IP Scanner | Hosts, MAC, maker and ports | Import its export with the existing parser |
| Dashy | YAML or JSON config | Sections, items, titles and urls | Read the items and match each url to a device |
| Nginx Proxy Manager | API JSON or a database CSV | Domains, forward hosts and ports | Match the forward host to a device and keep the domain as its portal |

## The order I suggest

1. **Nmap XML import.** The parser already reads a header and rows; Nmap adds
   service names and OS data, and it works offline from a file.
2. **SNMP v2c read and LLDP neighbours.** This is the step from a list of tiles
   to a real topology: names, uptime, interfaces and the links between switches.
3. **Zabbix overlay.** A live problem state on the map is the one WhatsUp
   feature a small team misses most.
4. **Alert rules and one webhook.** A rule such as "a device that answered for
   seven days is now down" with one POST to Slack or Teams.
5. **A saved schedule and a CSV report.** One scan and one export each morning.
6. **More port openers.** SSH, RDP and telnet beside the browser and the copy.

Not built in this build: every **plan** row above. The import fixes, the row
checks, the fit frame and the small-screen layout are built and checked.
