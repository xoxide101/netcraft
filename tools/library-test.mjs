// The document library without a browser.
// Run: node tools/library-test.mjs
import {
  addDoc, backlinks, cleanDoc, docsFor, dueDocs, emptyLibrary, lineDiff, linkTitles,
  MAX_REVISIONS, nextReview, removeDoc, restoreRevision, reviewDone, searchDocs, updateDoc,
} from '../js/library.js';

let fails = 0;
const check = (name, ok, extra = '') => {
  if (!ok) { fails += 1; console.error(`FAIL ${name} ${extra}`); } else console.log(`ok   ${name}`);
};
const t0 = Date.parse('2026-01-01T00:00:00Z');
const DAY = 86400000;

const lib = emptyLibrary();
check('an empty library holds no page', Array.isArray(lib.docs) && lib.docs.length === 0);

const a = addDoc(lib, {
  title: '  NAS  ', body: 'The box under the stairs.\nSee [[Rack]].', tags: ['nas', 'nas', 'qnap'],
  owner: { kind: 'board' }, every: 7,
}, t0);
check('a page is added and its title trimmed', a.title === 'NAS' && lib.docs.length === 1);
check('a page keeps a clean tag list', a.tags.join() === 'nas,qnap');
check('a page starts with no revision', a.revs.length === 0);
check('a page has a short id', a.id.length >= 4 && a.id.length <= 40);

const beforeBody = a.body;
updateDoc(lib, a.id, { body: 'A new body.' }, t0 + 1000);
check('an edit keeps the old body as a revision', a.revs.length === 1 && a.revs[0].body === beforeBody);
check('an edit moves the update time', a.updated > a.created);
updateDoc(lib, a.id, { body: 'A new body.' }, t0 + 2000);
check('a save with no change makes no revision', a.revs.length === 1);
updateDoc(lib, a.id, { tags: ['nas', 'rack'] }, t0 + 3000);
check('a tag-only change makes no revision', a.revs.length === 1 && a.tags.join() === 'nas,rack');

const cap = addDoc(lib, { title: 'Cap', body: 'v0' }, t0);
for (let i = 1; i <= 60; i += 1) updateDoc(lib, cap.id, { body: `v${i}` }, t0 + i * 1000);
check('the revision list keeps 50', cap.revs.length === MAX_REVISIONS, String(cap.revs.length));
check('the newest revision is first', cap.revs[0].body === 'v59' && cap.revs[49].body === 'v10', `${cap.revs[0].body}/${cap.revs[49].body}`);
restoreRevision(lib, cap.id, 2, t0 + 90000);
check('a restore brings the old body back', cap.body === 'v57', cap.body);
check('a restore keeps the state before it', cap.revs[0].body === 'v60', cap.revs[0].body);

check('a wiki-link is read once and trimmed',
  linkTitles('See [[ Rack ]] and [[Rack]] and [[Power]].').join() === 'Rack,Power');
const rack = addDoc(lib, { title: 'Rack', body: 'The frame.' }, t0);
const power = addDoc(lib, { title: 'Power', body: 'See [[Rack]] for the shelf.' }, t0);
check('a backlink finds the page that points here', backlinks(lib, rack.id).some((d) => d.id === power.id));
check('a page does not point at itself', backlinks(lib, power.id).every((d) => d.id !== power.id));

const s1 = addDoc(lib, { title: 'Switch', body: 'ports', tags: ['net'] }, t0);
const s2 = addDoc(lib, { title: 'Notes', body: 'The switch is here', tags: [] }, t0 + 1000);
const found = searchDocs(lib, 'switch');
check('a search finds the title first', found[0] && found[0].id === s1.id && found.length === 2);
check('a search with no word finds nothing', searchDocs(lib, '  ').length === 0);
check('a tag is searched', searchDocs(lib, 'net').some((d) => d.id === s1.id));

const due = addDoc(lib, { title: 'Due', body: 'check me', every: 7 }, t0);
check('a page with no review date is never due', !nextReview(power));
check('a page becomes due after its interval', dueDocs(lib, t0 + 6 * DAY).every((d) => d.id !== due.id)
  && dueDocs(lib, t0 + 8 * DAY).some((d) => d.id === due.id));
reviewDone(lib, due.id, t0 + 8 * DAY);
check('a reviewed page has a new date', due.review.done === new Date(t0 + 8 * DAY).toISOString());
check('a reviewed page is not due the same day', !dueDocs(lib, t0 + 8 * DAY + 1000).some((d) => d.id === due.id));

const board = addDoc(lib, { title: 'Site', body: 'board page', owner: { kind: 'board', id: 'b1' } }, t0);
const box = addDoc(lib, { title: 'Box page', body: 'box page', owner: { kind: 'box', id: 'x1' } }, t0);
check('a board page is found by the board', docsFor(lib, 'board').some((d) => d.id === board.id));
check('a box page is found by its id', docsFor(lib, { kind: 'box', id: 'x1' }).length === 1
  && docsFor(lib, { kind: 'box', id: 'x2' }).length === 0);

const junk = cleanDoc({ title: '   ', body: 'x', tags: ['a', 'b', 'c', 'd', 'e'], owner: { kind: 'nope' }, review: { every: -5 } }, t0);
check('junk is cleaned, not dropped', junk && junk.title === 'Untitled' && junk.tags.length === 4
  && junk.owner.kind === 'board' && junk.review.every === 0);
check('a cleanDoc of nothing is null', cleanDoc(null) === null);
check('a long title is cut at 80', cleanDoc({ title: 'x'.repeat(120) }, t0).title.length === 80);

check('a page can be removed', removeDoc(lib, box.id) && !lib.docs.some((d) => d.id === box.id)
  && removeDoc(lib, 'gone') === false);

const diff = lineDiff('a\nb\nc', 'a\nx\nc');
check('a line diff marks same, del and add', diff.map((l) => l.kind).join() === 'same,del,add,same'
  && diff[1].text === 'b' && diff[2].text === 'x');
check('the same text has no change', lineDiff('one\ntwo', 'one\ntwo').every((l) => l.kind === 'same'));
check('an added first line is one add', lineDiff('', 'new').some((l) => l.kind === 'add' && l.text === 'new'));

console.log(fails ? `\n${fails} failure(s)` : '\nall library checks passed');
process.exit(fails ? 1 : 0);
