// nmap XML and the discovery rules, without a browser or nmap.
// Run: node tools/discover-test.mjs
import { candidateTitle, isPrivateRange, parseNmapXml, portList, unknownHosts } from '../js/discover.js';

let fails = 0;
const check = (name, ok, extra = '') => {
  if (!ok) { fails += 1; console.error(`FAIL ${name} ${extra}`); } else console.log(`ok   ${name}`);
};

const xml = `<?xml version="1.0"?>
<nmaprun scanner="nmap">
<host starttime="1" endtime="2">
<status state="up" reason="arp-response"/>
<address addr="192.168.43.8" addrtype="ipv4"/>
<address addr="AA:BB:CC:00:11:22" addrtype="mac" vendor="QNAP"/>
<hostnames><hostname name="nas873ai.lan" type="PTR"/></hostnames>
<ports>
<port protocol="tcp" portid="443"><state state="open"/><service name="https" product="nginx"/></port>
<port protocol="tcp" portid="22"><state state="open"/><service name="ssh" product="OpenSSH"/></port>
<port protocol="tcp" portid="80"><state state="closed"/><service name="http"/></port>
</ports>
<os><osmatch name="Linux 5.4" accuracy="96"/></os>
</host>
<host>
<status state="up"/>
<address addr="192.168.43.41" addrtype="ipv4"/>
<ports><port protocol="tcp" portid="8006"><state state="open"/><service name="http" product="Proxmox"/></port></ports>
</host>
</nmaprun>`;

const parsed = parseNmapXml(xml);
check('an nmap answer parses', parsed.ok && parsed.hosts.length === 2, JSON.stringify(parsed));
check('the address and status are read', parsed.hosts[0].ip === '192.168.43.8' && parsed.hosts[0].status === 'up');
check('the MAC and vendor are read', parsed.hosts[0].mac === 'AA:BB:CC:00:11:22' && parsed.hosts[0].vendor === 'QNAP');
check('the host name is read', parsed.hosts[0].hostname === 'nas873ai.lan');
check('only open ports are kept, in port order', parsed.hosts[0].ports.map((p) => p.port).join() === '22,443', JSON.stringify(parsed.hosts[0].ports));
check('a service keeps its product', parsed.hosts[0].ports[1].product === 'nginx' && parsed.hosts[1].ports[0].service === 'http');
check('the OS guess is kept', parsed.hosts[0].os === 'Linux 5.4');
check('a host with no MAC parses', parsed.hosts[1].mac === '' && parsed.hosts[1].ip === '192.168.43.41');
check('junk is not an nmap answer', parseNmapXml('<html>no</html>').ok === false);
check('an empty run is ok with no hosts', (() => { const e = parseNmapXml('<nmaprun></nmaprun>'); return e.ok && e.hosts.length === 0; })());

for (const [range, want] of [['10.0.0.0/8', true], ['10.90.4.141', true], ['172.16.0.0/12', true], ['172.31.9.9', true],
  ['192.168.43.0/24', true], ['192.168.43.8', true], ['127.0.0.1', true], ['8.8.8.8', false], ['172.32.0.1', false],
  ['192.169.0.0/16', false], ['11.0.0.0/8', false], ['0.0.0.0/0', false], ['nas.lan', false], ['999.1.1.1', false],
  ['192.168.1.0/33', false], ['', false]]) {
  check(`range ${range || '(empty)'} is ${want ? 'private' : 'refused'}`, isPrivateRange(range) === want);
}

const known = [{ ip: '192.168.43.8', mac: 'aa-bb-cc-00-11-22' }, { ip: '192.168.43.41' }];
const unknown = unknownHosts(parsed.hosts, known);
check('a known MAC hides the host', !unknown.some((h) => h.ip === '192.168.43.8'));
check('a known address hides a host with no MAC', !unknown.some((h) => h.ip === '192.168.43.41'));
check('an unknown host stays', unknownHosts(parsed.hosts, []).length === 2);
check('a Set of keys works', unknownHosts(parsed.hosts, new Set(['mac:aabbcc001122', 'ip:192.168.43.41'])).length === 0);

check('the title prefers the host name', candidateTitle(parsed.hosts[0]) === 'nas873ai.lan');
check('the title uses the vendor and address', candidateTitle({ vendor: 'QNAP', ip: '192.168.43.8' }) === 'QNAP 192.168.43.8');
check('the title falls back to the address', candidateTitle({ ip: '192.168.43.41' }) === '192.168.43.41');
check('the port list is sorted and unique', portList(parsed.hosts[0]).join() === '22,443');

console.log(fails ? `\n${fails} failure(s)` : '\nall discovery checks passed');
process.exit(fails ? 1 : 0);
