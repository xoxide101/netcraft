// The document library: pages beside the map, one owner each, with tags,
// [[wiki-links]], backlinks, a review date and 50 revisions.
//
// No DOM, no localStorage and no fetch in this file. The window loads and saves
// the library, and a Node test calls the same functions. A page is plain data,
// so a board file or a browser can carry it.

export const MAX_REVISIONS = 50;
const OWNER_KINDS = new Set(['board', 'box', 'canvas']);
const DAY_MS = 86400000;
const nowIso = (now) => new Date(Number.isFinite(Number(now)) ? Number(now) : Date.now()).toISOString();
const isoOr = (v, fallback) => {
  const t = Date.parse(String(v || ''));
  return Number.isFinite(t) ? new Date(t).toISOString() : fallback;
};
const shortId = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
const trimTitle = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled';
const trimBody = (v) => String(v == null ? '' : v).slice(0, 20000);
const trimTags = (v) => [...new Set((Array.isArray(v) ? v : [])
  .map((t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, 24)).filter(Boolean))].slice(0, 4);
const clampEvery = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(3650, n)) : 0;
};
const cleanOwner = (raw) => {
  const o = raw && typeof raw === 'object' ? raw : {};
  const kind = OWNER_KINDS.has(o.kind) ? o.kind : 'board';
  return {
    kind,
    id: String(o.id == null ? '' : o.id).slice(0, 80),
    label: String(o.label == null ? '' : o.label).slice(0, 80),
  };
};

// A page with every field in range, or null for junk.
export function cleanDoc(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return null;
  const at = nowIso(now);
  const revs = (Array.isArray(raw.revs) ? raw.revs : [])
    .filter((r) => r && typeof r === 'object')
    .slice(0, MAX_REVISIONS)
    .map((r) => ({ at: isoOr(r.at, at), title: trimTitle(r.title), body: trimBody(r.body) }));
  return {
    id: String(raw.id || '').slice(0, 40) || shortId(),
    title: trimTitle(raw.title),
    body: trimBody(raw.body),
    tags: trimTags(raw.tags),
    owner: cleanOwner(raw.owner),
    review: {
      every: clampEvery(raw.review && raw.review.every),
      done: isoOr(raw.review && raw.review.done, ''),
    },
    created: isoOr(raw.created, at),
    updated: isoOr(raw.updated, at),
    revs,
  };
}

export function emptyLibrary() {
  return { docs: [] };
}

// Both arguments are tolerant: a board, a box or a canvas.
export function docsFor(lib, owner) {
  const o = cleanOwner(typeof owner === 'string' ? { kind: owner } : owner);
  const docs = Array.isArray(lib && lib.docs) ? lib.docs : [];
  if (o.kind === 'board' && !o.id) return docs.filter((d) => d.owner.kind === 'board');
  return docs.filter((d) => d.owner.kind === o.kind && d.owner.id === o.id);
}

// The names in [[double brackets]], trimmed, unique, 80 characters at most.
export function linkTitles(body) {
  const out = [];
  const seen = new Set();
  const re = /\[\[([^[\]\n]{1,120})\]\]/g;
  let m;
  while ((m = re.exec(String(body || ''))) !== null) {
    const title = m[1].replace(/\s+/g, ' ').trim().slice(0, 80);
    const key = title.toLowerCase();
    if (!title || seen.has(key)) continue;
    seen.add(key);
    out.push(title);
  }
  return out;
}

export function addDoc(lib, input = {}, now = Date.now()) {
  if (!lib || typeof lib !== 'object') throw new Error('a library is needed');
  if (!Array.isArray(lib.docs)) lib.docs = [];
  const at = nowIso(now);
  const doc = cleanDoc({
    id: shortId(),
    title: input.title,
    body: input.body,
    tags: input.tags,
    owner: input.owner,
    review: { every: input.every, done: input.done || '' },
    created: at,
    updated: at,
    revs: [],
  }, now);
  lib.docs.push(doc);
  return doc;
}

// A save that changes nothing makes no revision. A change of the title or the
// body pushes the state before it, newest first, and keeps 50 of them.
export function updateDoc(lib, id, patch = {}, now = Date.now()) {
  const doc = (Array.isArray(lib && lib.docs) ? lib.docs : []).find((d) => d.id === id);
  if (!doc) return null;
  const title = patch.title === undefined ? doc.title : trimTitle(patch.title);
  const body = patch.body === undefined ? doc.body : trimBody(patch.body);
  const tags = patch.tags === undefined ? doc.tags : trimTags(patch.tags);
  const every = patch.every === undefined ? doc.review.every : clampEvery(patch.every);
  const changed = title !== doc.title || body !== doc.body
    || tags.join('\u0000') !== doc.tags.join('\u0000') || every !== doc.review.every;
  if (!changed) return doc;
  if (title !== doc.title || body !== doc.body) {
    doc.revs.unshift({ at: doc.updated, title: doc.title, body: doc.body });
    if (doc.revs.length > MAX_REVISIONS) doc.revs.length = MAX_REVISIONS;
  }
  doc.title = title;
  doc.body = body;
  doc.tags = tags;
  doc.review.every = every;
  doc.updated = nowIso(now);
  return doc;
}

export function removeDoc(lib, id) {
  const docs = Array.isArray(lib && lib.docs) ? lib.docs : [];
  const i = docs.findIndex((d) => d.id === id);
  if (i < 0) return false;
  docs.splice(i, 1);
  return true;
}

// Every page whose body names this one, by its title.
export function backlinks(lib, id) {
  const docs = Array.isArray(lib && lib.docs) ? lib.docs : [];
  const target = docs.find((d) => d.id === id);
  if (!target) return [];
  const want = new Set(linkTitles(target.title).map((t) => t.toLowerCase()));
  want.add(target.title.toLowerCase());
  return docs.filter((d) => d.id !== id
    && linkTitles(d.body).some((t) => want.has(t.toLowerCase())));
}

// Title hits first, then tags, then the body. Newer pages win a tie.
export function searchDocs(lib, q) {
  const needle = String(q || '').trim().toLowerCase();
  const docs = Array.isArray(lib && lib.docs) ? lib.docs : [];
  if (!needle) return [];
  const scored = [];
  for (const d of docs) {
    const inTitle = d.title.toLowerCase().includes(needle);
    const inTags = d.tags.some((t) => t.toLowerCase().includes(needle));
    const inBody = d.body.toLowerCase().includes(needle);
    if (!inTitle && !inTags && !inBody) continue;
    scored.push({ d, score: inTitle ? 3 : (inTags ? 2 : 1) });
  }
  scored.sort((a, b) => b.score - a.score || b.d.updated.localeCompare(a.d.updated));
  return scored.map((s) => s.d);
}

export function nextReview(doc) {
  if (!doc || !doc.review || !doc.review.every) return null;
  const base = Date.parse(doc.review.done || doc.created);
  if (!Number.isFinite(base)) return null;
  return new Date(base + doc.review.every * DAY_MS).toISOString();
}

// A page whose review date has passed, a page with no review date never.
export function dueDocs(lib, now = Date.now()) {
  const at = Number(now);
  const docs = Array.isArray(lib && lib.docs) ? lib.docs : [];
  return docs.map((d) => ({ d, due: nextReview(d) }))
    .filter((x) => x.due && Date.parse(x.due) < at)
    .sort((a, b) => a.due.localeCompare(b.due))
    .map((x) => x.d);
}

export function reviewDone(lib, id, now = Date.now()) {
  const doc = (Array.isArray(lib && lib.docs) ? lib.docs : []).find((d) => d.id === id);
  if (!doc) return null;
  doc.review.done = nowIso(now);
  return doc;
}

// Bring an old title and body back. The state before the restore is kept as a
// revision first, so a restore can be undone with another restore.
export function restoreRevision(lib, id, index, now = Date.now()) {
  const doc = (Array.isArray(lib && lib.docs) ? lib.docs : []).find((d) => d.id === id);
  const rev = doc && Array.isArray(doc.revs) ? doc.revs[index] : null;
  if (!rev) return null;
  doc.revs.unshift({ at: doc.updated, title: doc.title, body: doc.body });
  if (doc.revs.length > MAX_REVISIONS) doc.revs.length = MAX_REVISIONS;
  doc.title = trimTitle(rev.title);
  doc.body = trimBody(rev.body);
  doc.updated = nowIso(now);
  return doc;
}

// A line diff with no dependency: the longest common run of lines, then the
// lines that only one side has. A huge middle falls back to delete then add,
// so the work stays bounded and the answer stays the same on every run.
export function lineDiff(before, after) {
  const a = String(before == null ? '' : before).split('\n');
  const b = String(after == null ? '' : after).split('\n');
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head
    && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  const midA = a.slice(head, a.length - tail);
  const midB = b.slice(head, b.length - tail);
  const out = a.slice(0, head).map((text) => ({ kind: 'same', text }));
  const n = midA.length;
  const m = midB.length;
  if (n * m > 400000) {
    for (const text of midA) out.push({ kind: 'del', text });
    for (const text of midB) out.push({ kind: 'add', text });
  } else {
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        dp[i][j] = midA[i] === midB[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (midA[i] === midB[j]) { out.push({ kind: 'same', text: midA[i] }); i += 1; j += 1; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ kind: 'del', text: midA[i] }); i += 1; }
      else { out.push({ kind: 'add', text: midB[j] }); j += 1; }
    }
    while (i < n) { out.push({ kind: 'del', text: midA[i] }); i += 1; }
    while (j < m) { out.push({ kind: 'add', text: midB[j] }); j += 1; }
  }
  for (let k = 0; k < tail; k += 1) out.push({ kind: 'same', text: a[a.length - tail + k] });
  return out;
}
