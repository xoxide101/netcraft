// The overall map words and places, without a browser.
// Run: node tools/layout-test.mjs
import { CARD_H, CARD_W, ROLES, agoWords, cardSlots, cleanRole, countWords, guessRole, isBoardCard, layerPath, masterBoardId, matchesFilter, miniMap, missingCards, problemList, problemWords, roleWords, shortSpan, summarizeBoard, timeWords, worstTone } from '../js/layout.js';

let fails = 0;
const check = (name, ok, extra = '') => {
  if (!ok) { fails += 1; console.error(`FAIL ${name} ${extra}`); } else console.log(`ok   ${name}`);
};

const tile = (id, extra = {}) => ({
  id, type: 'box', x: 0, y: 0, w: 100, h: 80,
  device: `ip:10.0.0.${id.length}`,
  facts: { ip: `10.0.0.${id.length}`, alive: true, state: 'up', ports: [80, 443] },
  ...extra,
});

const board = (id, name, items) => ({ id, name, items });

check('a board card is a box with a boardRef', isBoardCard({ type: 'box', boardRef: 'b1' }) && !isBoardCard({ type: 'box', device: 'ip:1.1.1.1' }));
check('a device is not a card', !isBoardCard(tile('a')));

const one = board('room1', 'Room', [
  tile('a'), tile('b', { facts: { ip: '10.0.0.2', alive: false, state: 'down', ports: [] } }),
  tile('c', { maint: true }), tile('d', { checks: { ping: { ok: false } } }),
  { id: 'n1', type: 'arrow', from: 'a', to: 'b' },
  { id: 'n2', type: 'arrow', from: 'a', to: 'b', dep: true, port: 3306 },
]);
const s = summarizeBoard(one);
check('the summary counts the devices', s.devices === 4, s.devices);
check('one device is down', s.down === 1);
check('one device is in maintenance', s.maint === 1);
check('the up count leaves down and maintenance out', s.up === 2);
check('a bad check counts one device', s.checksBad === 1);
check('each link to a down device is a down link', s.linksDown === 2, s.linksDown);
check('a need to a tile with ports is at risk when the port is closed', s.needsRisk === 1);
check('the need count reads the dep links', s.needs === 1);
check('the port count is the sum of the open ports', s.openPorts === 6);
check('ports not in a need are counted', s.unusedPorts === 6, s.unusedPorts);
check('a board with a fault is bad', s.tone === 'bad');
check('the counts line names the down device', countWords(s).includes('4 devices') && countWords(s).includes('1 down'));
check('the problem line puts the need first', problemWords(s).startsWith('1 need at risk'));
check('the summary reads an empty board', summarizeBoard({ id: 'x', items: [] }).devices === 0);
check('a board card is counted, not read as a device', summarizeBoard(board('x', 'X', [{ id: 'c', type: 'box', boardRef: 'y' }])).cards === 1);

const clear = summarizeBoard(board('room2', 'Room 2', [tile('a')]));
check('a board with no fault is clear', clear.tone === 'ok');
check('a device with no link is named', problemWords(clear) === '1 device with no link');

const linked = summarizeBoard(board('room3', 'Room 3', [tile('a'), tile('b'), { id: 'l', type: 'arrow', from: 'a', to: 'b' }]));
check('a link fills the no-link count', linked.noLink === 0, linked.noLink);
check('a linked board with no fault says all clear', problemWords(linked) === 'All clear');

const dangling = summarizeBoard(board('room4', 'Room 4', [tile('a'), { id: 'l', type: 'arrow', from: 'a', to: 'gone' }]));
check('a link end with no object is dangling', dangling.dangling === 1);
check('a dangling link is a warning', dangling.tone === 'warn');

check('the worst tone wins', worstTone([{ tone: 'ok' }, { tone: 'warn' }, { tone: 'bad' }]) === 'bad');
check('no boards read as clear', worstTone([]) === 'ok');

const slots = cardSlots([], [{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }, { id: 'b4' }], { skip: 'self' });
check('a card is in the first cell', slots[0].x === 60 && slots[0].y === 60);
check('the fourth card starts a second row', slots[3].x === 60 && slots[3].y === 60 + CARD_H + 58);
check('each slot keeps the card size', slots[0].w === CARD_W && slots[0].h === CARD_H);
const again = cardSlots([{ boardRef: 'b1', x: 60, y: 60, h: CARD_H }], [{ id: 'b1' }, { id: 'b2' }]);
check('a board that has a card does not get a second', again.length === 1 && again[0].boardRef === 'b2');
check('the new row starts under the old card', again[0].y > 60 + CARD_H);
check('the overall map can leave itself out', cardSlots([], [{ id: 'a' }, { id: 'b' }], { skip: 'a' }).length === 1);
check('an empty board makes no second row', cardSlots([], [], {}).length === 0);

const map = miniMap([
  { id: 'a', type: 'box', x: 0, y: 0, w: 100, h: 80, device: 'ip:a', facts: { alive: true } },
  { id: 'b', type: 'box', x: 300, y: 200, w: 100, h: 80, device: 'ip:b', facts: { state: 'down' } },
  { id: 'l', type: 'arrow', from: 'a', to: 'b' },
], { w: 320, h: 130 });
check('the mini map draws each box', map.boxes.length === 2);
check('the mini map draws the link', map.lines.length === 1);
check('the mini map paints the down device', map.boxes[1].tone === 'down');
check('the link to a down device is red', map.lines[0].tone === 'down');
check('the mini map fits inside its box', map.boxes.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= 320.5 && r.y + r.h <= 130.5));
check('the mini map of an empty board says so', miniMap([], {}).empty === true);
check('a pin is not a box on the mini map', miniMap([{ id: 'p', type: 'box', pin: true, x: 0, y: 0, w: 10, h: 10 }], {}).empty === true);
check('a board card is a card on the mini map', miniMap([{ id: 'c', type: 'box', x: 0, y: 0, w: 100, h: 80, boardRef: 'x' }], {}).boxes[0].tone === 'card');

const rows = problemList(s);
check('the problem list names the down device', rows.some((r) => r.tone === 'bad' && r.text.includes('1 device down')));
check('the problem list puts the unused ports at info', rows.some((r) => r.tone === 'info' && r.text.includes('6 ports not in a need')));
check('a clear board has no problem rows', problemList(clear).length === 0 || problemList(clear).every((r) => r.tone === 'info'));

const named = (name, id) => ({ id, name });

check('the three roles are room, rack and layout', ROLES.join() === 'room,rack,layout');
check('a role reads in any case', cleanRole('Room') === 'room' && cleanRole(' rack ') === 'rack' && cleanRole('nope') === '');
check('a role has a word', roleWords('room') === 'Room' && roleWords('rack') === 'Rack' && roleWords('layout') === 'Layout' && roleWords('') === 'Board');
check('a board with devices is a room', guessRole(named('Room 1', 'a'), [tile('a')]) === 'room');
check('a board with cards is a layout', guessRole(named('Mine', 'a'), [{ type: 'box', boardRef: 'b' }]) === 'layout');
check('a rack board is guessed by name', guessRole(named('Rack room 1', 'a'), []) === 'rack');
check('gaps count the loose ends', clear.gaps === 3, clear.gaps);

const t0 = 2000000000000;
check('a short time reads in hours', shortSpan(2 * 3600000) === '2 h');
check('a time reads as ago', agoWords(4 * 60000) === '4 min ago' && agoWords(30000) === 'just now');
check('time names a long fault', timeWords({ downSince: t0 - 2 * 3600000 }, t0) === 'down for 2 h');
check('time names the last scan', timeWords({ lastSeen: t0 - 4 * 60000 }, t0) === 'scan 4 min ago');
check('a pulse wins over a scan', timeWords({ lastSeen: t0 - 600000, pulseAt: t0 - 120000 }, t0) === 'pulse 2 min ago');
check('a board with no time says nothing', timeWords({}, t0) === '');
check('a card keeps the fault and the scan', timeWords({ downSince: t0 - 7200000, lastSeen: t0 - 240000 }, t0) === 'down for 2 h · scan 4 min ago');

check('all shows every board', matchesFilter(null, 'all') && matchesFilter(clear, 'all'));
check('trouble shows a bad board', matchesFilter(s, 'trouble') && !matchesFilter(clear, 'trouble'));
check('gaps shows a board with a gap', matchesFilter(clear, 'gaps') && !matchesFilter({ tone: 'ok', gaps: 0 }, 'gaps'));
check('trouble and gaps are not both true', !matchesFilter(null, 'trouble') && !matchesFilter(null, 'gaps'));

const ids = { here: 'm', master: 'm', room: 'r', rack: 'k', names: { r: 'Room 1', k: 'Rack room 1' } };
const fromMaster = layerPath(ids);
check('the master path has three steps', fromMaster.length === 3 && fromMaster[0].current, JSON.stringify(fromMaster));
check('the master path can open the room and the rack', fromMaster[1].id === 'r' && fromMaster[2].id === 'k');
const fromRoom = layerPath({ ...ids, here: 'r' });
check('the room is current in its path', fromRoom[1].current && !fromRoom[0].current && fromRoom[2].label === 'Rack room 1');
const fromRack = layerPath({ ...ids, here: 'k' });
check('the rack is current in its path', fromRack[2].current && fromRack[1].label === 'Room 1');
const otherRoom = layerPath({ ...ids, here: 'x', hereName: 'Room 2' });
check('another board shows its own name', otherRoom.length === 2 && otherRoom[1].label === 'Room 2' && otherRoom[1].current);
const noMaster = layerPath({ here: 'r', room: 'r', names: { r: 'Room 1' } });
check('no master leaves System plain', noMaster[0].id === '' && !noMaster[0].current && noMaster[1].current);

const masterBoards = [named('Room 1', 'a'), named('Overall map', 'm'), named('Layout 2', 'l')];
check('the stored master wins', masterBoardId(masterBoards, 'l') === 'l');
check('a stored master that is gone falls back to the name', masterBoardId(masterBoards, 'gone') === 'm');
check('no master name means no master', masterBoardId([named('Room 1', 'a')], '') === '');
check('the master name is not case sensitive', masterBoardId([named('overall map', 'm')], '') === 'm');

check('a board without a card is missing', missingCards('m', masterBoards, [{ boardRef: 'a' }]).length === 1);
check('the master never needs a card on itself', !missingCards('m', masterBoards, []).some((b) => b.id === 'm'));
check('a card for every board leaves none missing', missingCards('m', masterBoards, [{ boardRef: 'a' }, { boardRef: 'l' }]).length === 0);

if (fails) { console.error(`\n${fails} check${fails === 1 ? '' : 's'} failed`); process.exit(1); }
console.log('\nAll layout checks pass.');
