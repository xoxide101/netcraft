// The traffic reader without a browser or a Prometheus server.
// Run: node tools/traffic-test.mjs
import { addressOf, bytesWord, DEFAULT_QUERY, matchTiles, parseTargets, parseTraffic, perSecond, promUrl } from '../js/traffic.js';

let fails = 0;
const check = (name, ok, extra = '') => {
  if (!ok) { fails += 1; console.error(`FAIL ${name} ${extra}`); } else console.log(`ok   ${name}`);
};

check('the query becomes a Prometheus URL', promUrl('http://nas:9090/', 'up') === 'http://nas:9090/api/v1/query?query=up');
check('a query with spaces is encoded', promUrl('http://nas:9090', 'sum by (from) (x)').includes('sum%20by%20(from)%20(x)'));
check('a rate query is bytes a second', perSecond(DEFAULT_QUERY) && !perSecond('sum(tzsp_observed_bytes_total)'));
check('the default query uses the TZSP metric', DEFAULT_QUERY.includes('tzsp_observed_bytes_total'));

const answer = {
  status: 'success',
  data: {
    resultType: 'vector',
    result: [
      { metric: { from: '192.168.43.70' }, value: [1796935000, '1200'] },
      { metric: { from: '192.168.43.9:443' }, value: [1796935000, '5400000'] },
      { metric: { instance: 'qnap:9100' }, value: [1796935000, '0'] },
      { metric: {}, value: [1796935000, '7'] },
      { metric: { from: 'bad' }, value: [1796935000, 'nope'] },
    ],
  },
};
const parsed = parseTraffic(answer);
check('a vector parses', parsed.ok && parsed.rows.length === 4, JSON.stringify(parsed));
check('the biggest flow is first', parsed.rows[0].who === '192.168.43.9:443');
check('a missing address falls back to the first label', parsed.rows.some((r) => r.who === 'qnap:9100'));
check('an error answer is an error', parseTraffic({ status: 'error', error: 'bad query' }).error === 'bad query');
check('an empty answer is not a crash', parseTraffic({}).ok === false);

check('bytes take a unit', bytesWord(5400000) === '5.40 MB' && bytesWord(1200) === '1.2 kB' && bytesWord(9) === '9 B');
check('a rate adds /s', bytesWord(5400000, true) === '5.40 MB/s');
check('an address is taken from a host:port', addressOf('192.168.43.9:443') === '192.168.43.9');
check('a plain address stays', addressOf('192.168.43.70') === '192.168.43.70');
check('a host name has no address', addressOf('qnap:9100') === '');

const tiles = [{ id: 'a' }, { id: 'b' }];
const dev = (it) => ({ a: { ip: '192.168.43.9' }, b: { ip: '192.168.43.70' } }[it.id]);
const matched = matchTiles(parsed.rows, tiles, dev);
check('a series matches the tile with its address', matched[0].tile && matched[0].tile.id === 'a');
check('a series with no tile says so', matched.find((r) => r.who === 'qnap:9100').tile === null);

const targets = parseTargets({ status: 'success', data: { activeTargets: [
  { labels: { job: 'matrixdb_exporter', instance: '192.168.43.8:9273' }, health: 'up' },
  { labels: { job: 'node_exporter', instance: '192.168.43.8:9100' }, health: 'down', lastError: 'connection refused' },
  { labels: { job: 'gate_exporter', instance: '192.168.43.41:9275' }, health: 'up' },
] } });
check('the target list parses', targets.ok && targets.rows.length === 3);
check('a down target comes first', targets.rows[0].health === 'down' && targets.rows[0].job === 'node_exporter');
check('the target count is split', targets.up === 2 && targets.down === 1);
check('a target keeps its address', targets.rows[0].ip === '192.168.43.8');
check('a bad target answer is an error', parseTargets({ status: 'error', error: 'bad' }).error === 'bad');

console.log(fails ? `\n${fails} failure(s)` : '\nall traffic checks passed');
process.exit(fails ? 1 : 0);
