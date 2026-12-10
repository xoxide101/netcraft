// A check of the local record without a browser: two snapshots, the questions
// the History window asks. Run: node tools/facts-test.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createFacts } from '../js/facts-db.js';

const require = createRequire(import.meta.url);
const initSqlJs = require('sql.js');
const wasm = require.resolve('sql.js/dist/sql-wasm.wasm');

let fails = 0;
const check = (name, ok, extra = '') => {
  if (!ok) { fails += 1; console.error(`FAIL ${name} ${extra}`); } else console.log(`ok   ${name}`);
};

const facts = createFacts({ initSqlJs, wasmPath: wasm });

const day = (n) => new Date(Date.UTC(2026, 11, n, 9, 0, 0)).toISOString();

await facts.record({ at: day(8), devices: [
  { ip: '192.168.43.8', name: 'QNAP-8', ports: [22, 8080, 3306] },
  { ip: '192.168.43.41', name: 'QNAP-41', ports: [22, 3306] },
] });
await facts.record({ at: day(9), devices: [
  { ip: '192.168.43.8', name: 'QNAP-8', ports: [22, 8080, 3306] },
  { ip: '192.168.43.41', name: 'QNAP-41', ports: [22, 3306, 9000] },
] });
// Port 9000 closes and 41 goes away, then it comes back without 9000.
await facts.record({ at: day(10), devices: [
  { ip: '192.168.43.8', name: 'QNAP-8', ports: [22, 3306] },
] });
await facts.record({ at: day(11), devices: [
  { ip: '192.168.43.8', name: 'QNAP-8', ports: [22, 3306] },
  { ip: '192.168.43.41', name: 'QNAP-41', ports: [22, 3306] },
] });
// The same picture again: no change, but still a poll and a line in the digest.
await facts.record({ at: day(12), devices: [
  { ip: '192.168.43.8', name: 'QNAP-8', ports: [22, 3306] },
  { ip: '192.168.43.41', name: 'QNAP-41', ports: [22, 3306] },
] });

const sum = await facts.summary();
check('five polls recorded', sum.polls === 5, JSON.stringify(sum));
check('two devices', sum.devices === 2, JSON.stringify(sum));
check('closed port is kept', sum.closedPorts >= 2, JSON.stringify(sum));

const rec = await facts.recent(20);
const kinds = rec.map((r) => `${r.ip} ${r.kind} ${r.port || ''}`.trim());
check('port 9000 opened is a change', kinds.some((k) => /192\.168\.43\.41 open 9000/.test(k)), JSON.stringify(kinds));
check('port 9000 closed is a change', kinds.some((k) => /192\.168\.43\.41 close 9000/.test(k)), JSON.stringify(kinds));
check('41 went away', kinds.some((k) => /192\.168\.43\.41 away/.test(k)), JSON.stringify(kinds));
check('41 is back', kinds.some((k) => /192\.168\.43\.41 back/.test(k)), JSON.stringify(kinds));
check('a change joins the name', rec.some((r) => r.name === 'QNAP-41'), JSON.stringify(rec.slice(0, 2)));

// A poll time names one poll: a second call with the same time is refused.
const repeat = await facts.record({ at: day(12), devices: [
  { ip: '192.168.43.8', name: 'QNAP-8', ports: [22, 3306] },
] });
check('a poll time is written once', repeat && repeat.same === true, JSON.stringify(repeat));
check('a refused repeat leaves the poll count alone', (await facts.summary()).polls === 5);

const digest = await facts.polls(10);
check('the digest has one line per poll', digest.length === 5, JSON.stringify(digest));
check('the digest counts the changes of a poll',
  digest.some((r) => Number(r.changes) > 0) && Number(digest[0].changes) === 0,
  JSON.stringify(digest));
check('a poll with no change is still a line', digest.some((r) => Number(r.changes) === 0 && Number(r.total) === 2),
  JSON.stringify(digest));

const now = await facts.openNow();
check('closed list names 9000', now.closed.some((r) => Number(r.port) === 9000), JSON.stringify(now.closed));

const out = await facts.run("SELECT ip, port FROM port WHERE ip = '192.168.43.8' AND open = 1 ORDER BY port");
check('SQL gives the open ports of .8', out[0] && out[0].values.map((v) => v[1]).join() === '22,3306', JSON.stringify(out));

const closedList = await facts.closed();
check('the closed list names 9000 for .41', closedList.some((r) => r.ip === '192.168.43.41' && Number(r.port) === 9000), JSON.stringify(closedList));

// .41 closed one port (9000); 22 and 3306 stayed open.
const forgot = await facts.forgetPorts('192.168.43.41');
check('clear the port history of .41 removes its one closed port', forgot === 1, String(forgot));
const afterForget = await facts.closed();
check('no closed port of .41 is left', afterForget.every((r) => r.ip !== '192.168.43.41'), JSON.stringify(afterForget));
const openOf41 = await facts.run("SELECT port FROM port WHERE ip = '192.168.43.41' AND open = 1 ORDER BY port");
check('the open ports of .41 stay', openOf41[0] && openOf41[0].values.map((v) => v[0]).join() === '22,3306', JSON.stringify(openOf41));

// A drop is refused, so the record cannot lose a table by accident.
let dropSaid = '';
try { await facts.run('DROP TABLE port'); } catch (e) { dropSaid = e.message; }
check('DROP is refused', /not allowed/.test(dropSaid), dropSaid);
check('the port table is still there after a refused drop', (await facts.summary()).openPorts > 0);

const bytes = await facts.bytes();
check('the file has bytes', bytes.length > 10000, String(bytes.length));

// One open, two callers at once: the old code made two databases here, and the
// record of the first caller went into a copy that no one kept.
// The two snapshots hold the same device, so the order they finish in cannot
// change the answer. What is checked is that both callers see one database.
const raced = createFacts({ initSqlJs, wasmPath: wasm, storage: { read: async () => null, write: async () => {} } });
await Promise.all([
  raced.record({ at: day(12), devices: [{ ip: '10.0.0.5', name: 'Client', ports: [22, 443] }] }),
  raced.summary(),
  raced.record({ at: day(13), devices: [{ ip: '10.0.0.5', name: 'Client', ports: [22, 443] }] }),
]);
const raceSum = await raced.summary();
check('two callers at once keep one record',
  raceSum.devices === 1 && raceSum.openPorts === 2 && raceSum.polls === 2, JSON.stringify(raceSum));

// A second open reads that file back, the way a page reload does.
const again = createFacts({ initSqlJs, wasmPath: wasm, storage: { read: async () => bytes, write: async () => {} } });
const after = await again.summary();
check('the record survives a reopen', after.polls === 5, JSON.stringify(after));
await again.clear();
check('clear empties the record', (await again.summary()).polls === 0);
check('an empty record has no digest line', (await again.polls()).length === 0);

console.log(fails ? `\n${fails} failure(s)` : '\nall facts checks passed');
process.exit(fails ? 1 : 0);
