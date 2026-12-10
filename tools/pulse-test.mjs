// The pulse words and plan, without a browser or a probe.
// Run: node tools/pulse-test.mjs
import { ackFor, addPulse, ageWords, cleanPulse, lastPulseFor, liveSummary, pingAck, pulseCounts, pulsePlan, tcpAck } from '../js/pulse.js';

let fails = 0;
const check = (name, ok, extra = '') => {
  if (!ok) { fails += 1; console.error(`FAIL ${name} ${extra}`); } else console.log(`ok   ${name}`);
};

check('just now under two seconds', ageWords(900) === 'just now');
check('seconds', ageWords(12000) === '12 s ago');
check('minutes', ageWords(185000) === '3 min ago');
check('hours', ageWords(4 * 3600000) === '4 h ago');
check('days', ageWords(50 * 3600000) === '2 d ago');
check('a bad age is never', ageWords(NaN) === 'never' && ageWords(-4) === 'never');

const summary = liveSummary([
  { alive: true, last: 1000 },
  { alive: false, last: 4000 },
  { alive: true, last: 2000 },
], 9000);
check('the live summary counts the answers', summary.up === 2 && summary.total === 3);
check('the live summary takes the newest answer', summary.last === 4000 && summary.lastWords === '5 s ago');
check('the live summary reads a device object', liveSummary({ a: { alive: true, last: 0 } }).up === 1);
check('an empty scan says never', liveSummary([], 1000).lastWords === 'never');

const plan = pulsePlan({ ports: [443, 80] });
check('a pulse echoes first', plan[0].kind === 'ping');
check('a pulse tries the first open port', plan[1].kind === 'tcp' && plan[1].port === 443);
check('a device with no port still gets an echo', pulsePlan({ ports: [] }).length === 1);
check('bad ports are dropped', pulsePlan({ ports: ['x', 0, 70000, '22'] }).length === 2);

const echo = pingAck({ ok: true, sent: 2, recv: 2, avgMs: 3.6 });
check('an echo answer has a tone and words', echo.ok && echo.tone === 'ok' && echo.text === '2 of 2 echoed · 4 ms');
check('a lost echo is bad', pingAck({ ok: true, sent: 2, recv: 0 }).tone === 'bad');
check('a probe error is bad', pingAck({ ok: false, error: 'bad host' }).text === 'bad host');

const open = tcpAck({ ok: true, open: true, ms: 12.4 }, 443);
check('an open port is a live ack', open.ok && open.text === 'port 443 open · 12 ms');
check('a closed port says why', tcpAck({ ok: true, open: false, error: 'ECONNREFUSED' }, 22).text === 'port 22 closed · ECONNREFUSED');
check('a bad port answer is bad', tcpAck({ ok: false, error: 'bad port' }, 0).tone === 'bad');
check('ackFor reads the step', ackFor({ kind: 'ping' }, { ok: true, sent: 1, recv: 1 }).ok
  && ackFor({ kind: 'tcp', port: 80 }, { ok: true, open: true }).text.startsWith('port 80 open'));

const entry = { at: 1000, id: 'a', name: 'NAS', ip: '192.168.1.8', tone: 'ok',
  rows: [{ label: 'Echo', text: '2 of 2 echoed · 4 ms', tone: 'ok' }] };
const clean = cleanPulse(entry);
check('a stored pulse keeps its fields', clean.at === 1000 && clean.id === 'a' && clean.rows.length === 1);
check('a pulse without a time or id is dropped', cleanPulse({ at: 0, id: 'a' }) === null && cleanPulse({ at: 1 }) === null);
check('a bad tone is read from the rows', cleanPulse({ at: 1, id: 'b', rows: [{ tone: 'bad' }] }).tone === 'bad');
check('a row with no tone is bad', cleanPulse({ at: 1, id: 'b', rows: [{}] }).rows[0].tone === 'bad');

let log = { items: [] };
log = addPulse(log, entry);
log = addPulse(log, { ...entry, at: 2000, id: 'b', tone: 'bad' });
check('the newest pulse is first', log.items[0].id === 'b' && log.items[1].id === 'a');
check('the counts follow the tones', pulseCounts(log).ok === 1 && pulseCounts(log).bad === 1 && pulseCounts(log).total === 2);
check('the last pulse of a device is found', lastPulseFor(log, 'a').at === 1000);
check('a device with no pulse is null', lastPulseFor(log, 'zzz') === null);
check('a bad entry does not enter the log', addPulse(log, { at: 0 }).items.length === 2);
for (let i = 0; i < 120; i += 1) log = addPulse(log, { ...entry, at: 3000 + i, id: `d${i}` });
check('the log keeps the newest 100', log.items.length === 100 && log.items[0].id === 'd119');
check('the oldest pulses fall off', !log.items.some((e) => e.id === 'a'));

if (fails) {
  console.error(`${fails} pulse checks failed`);
  process.exit(1);
}
console.log('all pulse checks passed');
