// FlowCraft Core: rich text as runs.
//
// A label stays plain text; rich formatting is a list of runs beside it:
//   [{ t: 'plain ' }, { t: 'bold', b: 1 }, { t: ' red', c: '#c0392b' }]
// b/i/u are 1 or 0 only when a run differs from the box's own style, and c is
// an ink. Nothing is stored as HTML, so labels stay searchable, syncable and
// safe to render.

import { listMarker, isListStyle } from './lists.js';

const bool = (value) => (value === 1 || value === true ? 1 : value === 0 || value === false ? 0 : undefined);

function sameStyle(a, b) {
  return a.b === b.b && a.i === b.i && a.u === b.u && a.c === b.c;
}

export function normalizeRuns(runs) {
  const out = [];
  for (const raw of Array.isArray(runs) ? runs : []) {
    if (!raw) continue;
    const text = typeof raw.t === 'string' ? raw.t : typeof raw.text === 'string' ? raw.text : '';
    if (!text) continue;
    const run = { t: text };
    const b = bool(raw.b);
    const i = bool(raw.i);
    const u = bool(raw.u);
    if (b !== undefined) run.b = b;
    if (i !== undefined) run.i = i;
    if (u !== undefined) run.u = u;
    if (typeof raw.c === 'string' && raw.c) run.c = raw.c.slice(0, 80);
    const prev = out[out.length - 1];
    if (prev && sameStyle(prev, run)) prev.t += text;
    else out.push(run);
  }
  return out;
}

export function runsText(runs) {
  return normalizeRuns(runs).map((run) => run.t).join('');
}

export function hasRich(runs) {
  return normalizeRuns(runs).some((run) => run.b !== undefined || run.i !== undefined || run.u !== undefined || run.c !== undefined);
}

export function runsEqual(a, b) {
  const left = normalizeRuns(a);
  const right = normalizeRuns(b);
  return left.length === right.length && left.every((run, i) => run.t === right[i].t && sameStyle(run, right[i]));
}

export function splitRunsLines(runs) {
  const lines = [[]];
  for (const run of normalizeRuns(runs)) {
    const parts = run.t.split('\n');
    parts.forEach((part, i) => {
      if (i) lines.push([]);
      if (part) lines[lines.length - 1].push({ ...run, t: part });
    });
  }
  return lines;
}

// The runs as they appear on the board: list markers in front of each line.
export function displayRuns(label, rich, list) {
  const text = String(label || '');
  if (!text) return [];
  let runs = normalizeRuns(rich);
  if (!runs.length || runsText(runs) !== text) runs = [{ t: text }];
  if (!isListStyle(list)) return runs;
  const lines = splitRunsLines(runs);
  const out = [];
  lines.forEach((line, i) => {
    if (i) out.push({ t: '\n' });
    out.push({ t: listMarker(list, i) });
    for (const run of line) out.push(run);
  });
  return out;
}

export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => (
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;'
  ));
}

// base = { bold, italic, underline, ink } for the box as a whole.
export function runsToHtml(runs, base = {}) {
  const out = [];
  for (const run of normalizeRuns(runs)) {
    const style = [];
    if (run.b === 1 && !base.bold) style.push('font-weight:700');
    else if (run.b === 0 && base.bold) style.push('font-weight:400');
    if (run.i === 1 && !base.italic) style.push('font-style:italic');
    else if (run.i === 0 && base.italic) style.push('font-style:normal');
    if (run.u === 1 && !base.underline) style.push('text-decoration:underline');
    else if (run.u === 0 && base.underline) style.push('text-decoration:none');
    if (run.c && run.c !== base.ink) style.push(`color:${run.c}`);
    const parts = run.t.split('\n');
    parts.forEach((part, i) => {
      if (i) out.push('<br>');
      if (!part) return;
      out.push(style.length ? `<span style="${style.join(';')}">${escapeHtml(part)}</span>` : escapeHtml(part));
    });
  }
  return out.join('');
}

// Break runs into lines of at most `max` characters, keeping each run's style.
export function wrapRuns(runs, max) {
  const width = Math.max(2, max);
  const lines = [];
  let line = [];
  let length = 0;
  const push = (run, text) => {
    if (!text) return;
    line.push({ ...run, t: text });
    length += text.length;
  };
  const endLine = () => {
    lines.push(line);
    line = [];
    length = 0;
  };
  for (const run of normalizeRuns(runs)) {
    const parts = run.t.split('\n');
    parts.forEach((part, i) => {
      if (i) endLine();
      for (const token of part.match(/\S+\s*|\s+/g) || []) {
        const word = token.replace(/\s+$/, '');
        if (length && length + word.length > width) endLine();
        push(run, word);
        if (token.length > word.length) {
          if (length + 1 > width) endLine();
          push(run, ' ');
        }
      }
    });
  }
  if (length || !lines.length) lines.push(line);
  return lines.filter((l, i) => l.length || i === lines.length - 1);
}

// Validation for commands and sync: keep only well-formed runs that match the
// label exactly, so rich text can never drift away from its words.
export function cleanRich(runs, label) {
  const text = String(label || '');
  if (!text || !Array.isArray(runs) || !runs.length || runs.length > 400) return [];
  const clean = normalizeRuns(runs.slice(0, 400).map((run) => {
    if (!run || typeof run.t !== 'string' || run.t.length > 4000) return null;
    const out = { t: run.t };
    if (run.b === 1 || run.b === 0) out.b = run.b;
    if (run.i === 1 || run.i === 0) out.i = run.i;
    if (run.u === 1 || run.u === 0) out.u = run.u;
    if (typeof run.c === 'string' && run.c) out.c = run.c.slice(0, 80);
    return out;
  }).filter(Boolean));
  return runsText(clean) === text && hasRich(clean) ? clean : [];
}

// Trim the words while keeping each run's style: outer whitespace and trailing
// spaces at the end of each line, which is what the plain label cleanup does.
export function trimRuns(runs) {
  const lines = splitRunsLines(normalizeRuns(runs)).map((line) => {
    const copy = line.map((run) => ({ ...run }));
    if (copy.length) copy[copy.length - 1].t = copy[copy.length - 1].t.replace(/[ \t]+$/, '');
    return copy.filter((run) => run.t);
  });
  while (lines.length && !lines[0].some((run) => run.t.trim())) lines.shift();
  while (lines.length && !lines[lines.length - 1].some((run) => run.t.trim())) lines.pop();
  if (lines.length) {
    const first = lines[0].find((run) => run.t.trim());
    const lead = first.t.match(/^\s+/);
    if (lead) {
      const cut = lead[0].length;
      let left = cut;
      for (const run of lines[0]) {
        const take = Math.min(left, run.t.length);
        run.t = run.t.slice(take);
        left -= take;
        if (!left) break;
      }
    }
    const last = [...lines[lines.length - 1]].reverse().find((run) => run.t.trim());
    const trail = last.t.match(/\s+$/);
    if (trail) {
      let left = trail[0].length;
      for (let i = lines[lines.length - 1].length - 1; i >= 0 && left > 0; i -= 1) {
        const run = lines[lines.length - 1][i];
        const take = Math.min(left, run.t.length);
        run.t = run.t.slice(0, run.t.length - take);
        left -= take;
      }
    }
  }
  const out = [];
  lines.forEach((line, i) => {
    if (i) out.push({ t: '\n' });
    for (const run of line) if (run.t) out.push(run);
  });
  return normalizeRuns(out.filter((run) => run.t));
}
