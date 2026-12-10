# Review of v176: Prometheus targets

v176 adds a **Targets** button to the Traffic window. It reads
`/api/v1/targets` from the Prometheus server through the probe, lists each
exporter with its health, and finds the tile for a target address.

The prompt was the YMatrix monitoring page. It names three exporters:

| Job | Port | What it watches |
| --- | --- | --- |
| `matrixdb_exporter` | 9273 | the database cluster |
| `node_exporter` | 9100 | the host: CPU, memory, disk, network |
| `gate_exporter` | 9275 | MatrixGate ingest |

Prometheus itself is at 9090. The Targets view shows each job and instance, so
a host on the map with a dead exporter is visible in one press.

## What is new

- `probe/probe.mjs`: `/promtargets?base=` reads the active target list.
- `js/traffic.js`: `parseTargets()` reads the answer into rows, down first,
  with a count of up, down and unknown.
- The Traffic window has **Targets** next to **Run the query**. A target that
  is down shows its last error. A target address that is on the map has
  **Show**.

## Checks run

- `node --check` on `netcraft.js`, `traffic.js` and `probe.mjs`: pass.
- `node tools/traffic-test.mjs`: 21 of 21 pass, with five new target checks.
- The other suites still pass: 26 facts, 15 rack, 22 checks.
- In the browser, v176 with a stubbed target list of three exporters:
  - The down target came first: `down · node_exporter · 192.168.1.120:9100 ·
    connection refused`, with **Show** because the address is on the map.
  - `up · gate_exporter · 192.168.1.99:9275` said "not on the map".
  - `up · matrixdb_exporter · 192.168.1.1:9273` had **Show**.
  - The note read `2 up · 1 down · 3 targets` and named the three ports.
  - No page error.

## Not tested

- A real Prometheus server and a real YMatrix cluster. The answer is a stub;
  `/promtargets` was tested with curl against a local Prometheus-shaped answer.
- The ports are from the YMatrix 6.5 page. A different version or a custom
  `prometheus.yml` can use other ports; the view reads whatever Prometheus
  scrapes, not a fixed list.

## Still open

The document library, nmap discovery with a review queue, and MCP.
`docs/HOMELABLE.md` keeps the list.
