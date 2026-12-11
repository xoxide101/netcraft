# NetCraft probe

A small helper for the network jobs the page cannot do alone. It runs on a
machine that can reach the LAN, and the page calls it at
`http://127.0.0.1:7077`.

No dependencies. Node 18 or later.

```sh
node probe/probe.mjs                          # http://127.0.0.1:7077
PORT=8080 node probe/probe.mjs                # another port
HOST=0.0.0.0 node probe/probe.mjs             # other machines may call it
```

The server listens on `127.0.0.1` only by default, so other machines cannot use
it. Set `HOST=0.0.0.0` to let a browser on another computer call it, for example
when NetCraft runs on a NAS. Do this only on a trusted LAN: the probe has no
password.

It sends `Access-Control-Allow-Origin: *`, so a page on another origin can call
it. A page served over `https://` can still be blocked by the browser from
calling `http://host:7077`; serve the page over HTTP inside the LAN, or put the
probe behind HTTPS. The **Probe…** window names that block when the call fails.

For Docker, QNAP and Synology, see
[docs/CONTAINERS.md](../docs/CONTAINERS.md).

`/health` reports whether the `ping` and `traceroute` programs are installed.
Only `/ping` runs a real echo request.

## Endpoints

| Path | What it does | Example |
| --- | --- | --- |
| `/health` | Name, version, host, addresses, tools found | `curl 127.0.0.1:7077/health` |
| `/ping?host=…&count=4` | Runs the system `ping` | `curl '127.0.0.1:7077/ping?host=192.168.1.1&count=4'` |
| `/trace?host=…` | Runs `traceroute -n` (or `tracert -d`) | `curl '127.0.0.1:7077/trace?host=1.1.1.1'` |
| `/dns?name=…&type=A` | Resolves a name, or a PTR for an address | `curl '127.0.0.1:7077/dns?name=example.com'` |
| `/snmp?host=…&community=public&oid=…` | SNMP v1 GET, hand-made BER, UDP 161 | `curl '127.0.0.1:7077/snmp?host=192.168.1.1'` |
| `/wol?mac=…&broadcast=…` | Sends the 102-byte magic packet | `curl '127.0.0.1:7077/wol?mac=aa:bb:cc:dd:ee:ff'` |
| `/tcp?host=…&port=…` | A TCP connect test with a timeout | `curl '127.0.0.1:7077/tcp?host=192.168.1.1&port=443'` |
| `/http?url=…` | One GET: code, time, size, final URL | `curl '127.0.0.1:7077/http?url=http://192.168.1.1'` |
| `/tls?host=…&port=443` | The handshake and the certificate | `curl '127.0.0.1:7077/tls?host=192.168.1.1'` |
| `/ssh?host=…&port=22` | The first line of the SSH banner | `curl '127.0.0.1:7077/ssh?host=192.168.1.1'` |
| `/prom?base=…` | A scrape of `/metrics`, with a metric count | `curl '127.0.0.1:7077/prom?base=http://192.168.1.1:9100'` |
| `/promquery?base=…&query=…` | An instant Prometheus query | `curl '127.0.0.1:7077/promquery?base=http://127.0.0.1:9090&query=up'` |
| `/promtargets?base=…` | The active Prometheus scrape targets | `curl '127.0.0.1:7077/promtargets?base=http://127.0.0.1:9090'` |
| `/sweep?range=…` | nmap over a private IPv4 range, XML answer | `curl '127.0.0.1:7077/sweep?range=192.168.1.0/24'` |
| `/oids` | The usual SNMP names and their OIDs | `curl 127.0.0.1:7077/oids` |

Every answer is JSON, with `ok` true or false. An unknown path gives a 404.

## What works without root

| Job | How | Root? |
| --- | --- | --- |
| TCP port test | `net.connect` | no |
| DNS | `dns.promises` | no |
| SNMP v1 GET | a UDP datagram and a hand-made BER document | no |
| Wake-on-LAN | a UDP magic packet to port 9 | no |
| Ping and traceroute | the system tools, if they may open a raw socket | often |
| nmap sweep | the `nmap` program, if it is installed | no |

## What needs root, or is not possible from Node

| Job | Why |
| --- | --- |
| Raw ICMP echo of our own | a raw socket needs `CAP_NET_RAW` or root |
| LLDP / CDP frames | a layer-2 frame needs a raw packet socket |
| ARP sweep | the same raw socket, or a full ping sweep |
| A real traceroute inside Node | the ICMP "time exceeded" reply needs a raw socket |

The usual fix is the system tools: `ping` and `traceroute` are often setuid,
or carry `cap_net_raw`, and then they work for any user. The probe reports the
truth of one real ping, not only whether the file exists.

## Safety

- A host must match `^[a-z0-9._:-]{1,253}$` and may not start with `-`, so it
  cannot become a flag.
- Every tool runs with `execFile` and an argument array. There is no shell
  string, so a host cannot add a second command.
- An SNMP host must be a plain address. The OID must be digits and dots.
- Each tool has a timeout: 10 s by default, 2 s for SNMP, 3 s for TCP.

## Test result on the build machine

| Call | Result |
| --- | --- |
| `/health` | ok: name, version, platform, addresses; `ping` found, `traceroute` not found |
| `/ping?host=127.0.0.1` | refused: this container does not let `ping` open a raw socket |
| `/dns?name=example.com` | ok: 2 A answers |
| `/tcp?host=127.0.0.1&port=7077` | ok: open, 2 ms |
| `/tcp?host=127.0.0.1&port=1` | ok: closed, `ECONNREFUSED` |
| `/wol?mac=aa:bb:cc:dd:ee:ff` | ok: 102 bytes to the directed broadcast |
| `/snmp` on localhost | no agent, so no answer in 2 s (the expected result here) |
| unknown path | 404 |
