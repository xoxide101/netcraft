// The rack model without a browser. Run: node tools/rack-test.mjs
import { autoSpot, clampInt, cleanRack, fits, mountSpan, nextId, rackRows, slotCols } from '../js/rack.js';

let fails = 0;
const check = (name, ok, extra = '') => {
  if (!ok) { fails += 1; console.error(`FAIL ${name} ${extra}`); } else console.log(`ok   ${name}`);
};

check('a number is clamped', clampInt(99, 1, 48, 1) === 48 && clampInt('x', 1, 48, 7) === 7);
check('the four widths are 12, 6, 4 and 3 of 12', mountSpan('full') === 12 && mountSpan('half') === 6
  && mountSpan('third') === 4 && mountSpan('quarter') === 3);
check('a half can sit left, middle or right', slotCols('half').join() === '0,3,6');
check('an empty rack takes a full mount at the top', JSON.stringify(autoSpot([], { width: 'full' })) === JSON.stringify({ u: 48, col: 0 }));

const full48 = { id: 'a', u: 48, h: 1, width: 'full', col: 0 };
check('a full mount blocks its U', !fits([full48], { id: 'b', u: 48, h: 1, width: 'full', col: 0 }));
const half48 = { id: 'c', u: 48, h: 1, width: 'half', col: 0 };
const half48r = autoSpot([half48], { width: 'half' });
check('two halves share a U', half48r && half48r.u === 48 && half48r.col === 6, JSON.stringify(half48r));
const twoHalves = [half48, { ...half48, id: 'd', col: 6 }];
check('a third mount cannot share that U', autoSpot(twoHalves, { width: 'half' }).u === 47);

const quarters = [0, 3, 6, 9].map((col, i) => ({ id: `q${i}`, u: 40, h: 1, width: 'quarter', col }));
check('four quarters fill a U', fits(quarters, { id: 'q4', u: 40, h: 1, width: 'quarter', col: 0 }) === false
  && autoSpot(quarters, { width: 'quarter' }).u === 48);
check('three thirds fill a U', [0, 4, 8].every((col, i) => fits([], { id: 't', u: 30, h: 1, width: 'third', col }))
  && !fits([0, 4, 8].map((col, i) => ({ id: `t${i}`, u: 30, h: 1, width: 'third', col })), { id: 't9', u: 30, h: 1, width: 'third', col: 0 }));

const tall = { id: 'tall', u: 48, h: 2, width: 'full', col: 0 };
check('a two-U mount blocks two rows', !fits([tall], { id: 'x', u: 47, h: 1, width: 'full', col: 0 }));
check('the next two-U spot is two rows down', autoSpot([tall], { width: 'full', h: 2 }).u === 46);

const clean = cleanRack({ name: 'Rack A', size: '10', u: 12, mounts: [
  { id: 'm1', device: 'ip:10.0.0.5', label: 'Switch', u: 12, h: 1, width: 'half', col: 0, face: 'switch' },
  { id: 'm2', device: 'ip:10.0.0.6', label: 'NAS', u: 10, h: 2, width: 'half', col: 6, face: 'nas' },
], patches: [
  { id: 'p1', from: 'm1', to: 'm2', fromPort: 'Gi1/0/7', toPort: 'eth0', medium: 'fibre', label: 'uplink' },
  { id: 'p2', from: 'm1', to: 'gone', medium: 'copper' },
] });
check('the rack keeps its name and size', clean.name === 'Rack A' && clean.size === '10' && clean.u === 12);
check('two mounts are kept', clean.mounts.length === 2 && clean.mounts[1].u === 10);
check('a patch to a missing mount is dropped', clean.patches.length === 1 && clean.patches[0].medium === 'fibre');
check('the rows give a top, a height and a width', (() => {
  const rows = rackRows(clean.mounts, 12);
  const top = rows.find((r) => r.mount.id === 'm1');
  return Math.round(top.top) === 0 && Math.round(top.height) === 8 && Math.round(top.left) === 0 && Math.round(top.width) === 50;
})(), JSON.stringify(rackRows(clean.mounts, 12)));
check('a new id does not repeat one in use', nextId('m', ['m1', 'm2', 'm4']) === 'm3');

console.log(fails ? `\n${fails} failure(s)` : '\nall rack checks passed');
process.exit(fails ? 1 : 0);
