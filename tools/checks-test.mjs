// The six checks as words and as probe paths. No browser, no probe.
// Run: node tools/checks-test.mjs
import { checkPath, checkText, checksSummary, cleanChecks, defaultTargets, KIND_IDS } from '../js/checks.js';

let fails = 0;
const check = (name, ok, extra = '') => {
  if (!ok) { fails += 1; console.error(`FAIL ${name} ${extra}`); } else console.log(`ok   ${name}`);
};

const dev = { ip: '10.0.0.5', ports: [22, 443, 3306] };
const t = defaultTargets(dev);
check('the six checks are named', KIND_IDS.join() === 'ping,http,https,ssh,tcp,prom');
check('the defaults use the device address', t.ping === '10.0.0.5' && t.http === 'http://10.0.0.5/');
check('https takes the TLS port', t.https === 'https://10.0.0.5/', t.https);
check('tcp takes an open port', t.tcp === '22', t.tcp);
check('prometheus asks for metrics', t.prom === 'http://10.0.0.5:9100/metrics');

check('the HTTP path carries the URL', checkPath('http', 'http://10.0.0.5:8080/x', '10.0.0.5')
  === '/http?url=http%3A%2F%2F10.0.0.5%3A8080%2Fx');
check('the HTTPS path asks for the host and port', checkPath('https', 'https://10.0.0.5:8443/', '10.0.0.5')
  === '/tls?host=10.0.0.5&port=8443');
check('the SSH path splits a host and a port', checkPath('ssh', '10.0.0.5:2222', '10.0.0.5')
  === '/ssh?host=10.0.0.5&port=2222');
check('the TCP path uses the device and the port', checkPath('tcp', '3306', '10.0.0.5')
  === '/tcp?host=10.0.0.5&port=3306', checkPath('tcp', '3306', '10.0.0.5'));
check('the ping path asks for two echoes', checkPath('ping', '10.0.0.5') === '/ping?host=10.0.0.5&count=2');

check('a ping with one answer passes', checkText('ping', { ok: true, sent: 2, recv: 1, loss: 50, avgMs: 4 }).ok);
check('a ping with no answer fails', !checkText('ping', { ok: true, sent: 2, recv: 0, loss: 100 }).ok);
check('HTTP 302 passes', checkText('http', { ok: true, status: 302, ms: 12, bytes: 300 }).ok);
check('HTTP 503 fails and keeps the code', (() => {
  const r = checkText('http', { ok: true, status: 503, ms: 12 });
  return !r.ok && /503/.test(r.text);
})());
check('an expired certificate fails', !checkText('https', { ok: true, protocol: 'TLSv1.3', authorized: true, daysLeft: -1 }).ok);
check('a trusted certificate passes', checkText('https', { ok: true, protocol: 'TLSv1.3', authorized: true, daysLeft: 90, subject: 'nas.lan' }).ok);
check('the SSH banner is the answer', checkText('ssh', { ok: true, banner: 'SSH-2.0-OpenSSH_9.6' }).text === 'SSH-2.0-OpenSSH_9.6');
check('a closed TCP port fails', !checkText('tcp', { ok: true, port: 22, open: false }).ok);
check('a prometheus scrape counts its metrics', checkText('prom', { ok: true, status: 200, metrics: 42, prom: true }).text.includes('42 metrics'));
check('a page that is not a scrape says so', checkText('prom', { ok: true, status: 200, metrics: 0, prom: false }).text.includes('no metric lines'));

const clean = cleanChecks({
  ping: { ok: true, text: '2 of 2', at: 5 },
  made: { ok: true, text: 'junk' },
  http: 'junk',
});
check('only the six kinds are kept', Object.keys(clean).join() === 'ping' && clean.ping.at === 5);
check('the summary counts the pass', checksSummary({ ping: { ok: true }, http: { ok: false } }) === '1 of 2 pass');
check('no result reads as no check', checksSummary({}) === 'no check yet');

console.log(fails ? `\n${fails} failure(s)` : '\nall checks tests passed');
process.exit(fails ? 1 : 0);
