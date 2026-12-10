#!/usr/bin/env node
'use strict';

// WBCraft CLI: talk to a running WBCraft server (node server.js) from the
// terminal or from an agent. Every command prints JSON with --json.
//
//   node cli.js status
//   node cli.js note "Ship the prototype" --color blue
//   node cli.js items --board "First board"
//   node cli.js ink "0,0 40,20 80,0" --color red
//   node cli.js snapshot --json
//
// Server: --url http://host:port or WBCRAFT_URL (default http://127.0.0.1, port 80)

const DEFAULT_URL = process.env.WBCRAFT_URL || 'http://127.0.0.1';

function parse(argv) {
  const words = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq > 2) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
        flags[arg.slice(2)] = argv[++i];
      } else {
        flags[arg.slice(2)] = true;
      }
    } else {
      words.push(arg);
    }
  }
  return { words, flags };
}

const { words, flags } = parse(process.argv.slice(2));
const jsonMode = Boolean(flags.json) || process.env.WBCRAFT_JSON === '1';
const base = String(flags.url || DEFAULT_URL).replace(/\/+$/, '');

function fail(message, code = 1) {
  if (jsonMode) console.error(JSON.stringify({ error: message }));
  else console.error(message);
  process.exit(code);
}

async function call(method, route, body) {
  let res;
  try {
    res = await fetch(`${base}${route}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    fail(`Cannot reach the WBCraft server at ${base}.\nStart it in the app folder with: node server.js`, 3);
  }
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data.error || `${res.status} ${res.statusText}`);
    err.data = data;
    err.status = res.status;
    throw err;
  }
  return data;
}

const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

function print(data, human) {
  if (jsonMode) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  console.log(typeof human === 'function' ? human(data) : human || JSON.stringify(data, null, 2));
}

async function resolveBoard() {
  if (flags.board) {
    const wanted = String(flags.board).toLowerCase();
    const { boards } = await call('GET', '/api/boards');
    const hit = boards.find((b) => b.id === flags.board)
      || boards.find((b) => b.name.toLowerCase() === wanted)
      || boards.find((b) => b.name.toLowerCase().includes(wanted));
    if (!hit) fail(`No board matches "${flags.board}". Boards: ${boards.map((b) => b.name).join(', ') || '(none)'}`);
    return hit.id;
  }
  const { boards } = await call('GET', '/api/boards');
  if (!boards.length) fail('No boards yet. Open the app, or run: node cli.js board add "First board"');
  return boards[0].id;
}

async function addItem(item) {
  const board = await resolveBoard();
  const data = await call('POST', `/api/boards/${encodeURIComponent(board)}/items`, item);
  const made = data.items[0];
  print(data, () => `${made.type} ${made.id} added to board ${board} (rev ${data.rev})`);
}

function label(rest) {
  return rest.join(' ').trim();
}

const HELP = `WBCraft CLI — shared boards for people, scripts and agents

Usage
  node cli.js <command> [args] [--board <id|name>] [--json] [--url <url>]

Read
  status                       server rev, board count, connected browsers
  boards                       list boards with item counts
  show [board]                 one board (items included with --json)
  items                        items on a board
  snapshot                     the whole document as JSON (for agents)
  api                          the REST API map

Write
  note "text" [--color blue] [--x 80 --y 80] [--w 190 --h 150]
  text "text" [--x 80 --y 80] [--size 26]
  ink "x,y x,y ..." [--color '#b23a2f'] [--width 3] [--kind marker]
  box "label" [--x 80 --y 80 --w 320 --h 240]
  image <url-or-data-url> [--x 80 --y 80 --w 420 --h 310]
  link <fromItemId> <toItemId>
  update <itemId> [--text ... --x ... --y ... --color ... --w ... --h ...]
  rm <itemId>
  clear

Boards and sheets
  board add "Name" [--surface white|black|cork]
  board rename <board> "New name"
  board rm <board>
  sheet [base|tracing|film] [--show|--hide]

Examples
  node cli.js note "Talk to the team" --color pink --x 120 --y 90
  node cli.js ink "0,0 30,12 60,0" --color '#1f5fbf'
  node cli.js sheet tracing --show
  node cli.js snapshot --json

Notes
  - Layering: while a board's sheet is tracing or film, new items land on that
    sheet unless you pass --layer base.
  - Every change bumps the revision and live browsers update over SSE.
  - --json prints the raw server reply, for scripts and agents.
  - The server speaks plain HTTP on port 80 by default (sudo node server.js);
    point the CLI elsewhere with --url http://host:port.
`;

async function main() {
  const cmd = words[0] || 'help';
  const rest = words.slice(1);

  switch (cmd) {
    case 'help':
    case '--help':
    case '-h':
      print({ help: true }, HELP);
      return;

    case 'status': {
      const health = await call('GET', '/api/health');
      print(health, () => `WBCraft ${base} · rev ${health.rev} · ${health.boards} board${health.boards === 1 ? '' : 's'} · ${health.clients} live client${health.clients === 1 ? '' : 's'}`);
      return;
    }

    case 'api':
      print(await call('GET', '/api'), (data) => JSON.stringify(data, null, 2));
      return;

    case 'snapshot':
      print(await call('GET', '/api/state'), (data) => JSON.stringify(data, null, 2));
      return;

    case 'boards': {
      const data = await call('GET', '/api/boards');
      print(data, (d) => d.boards.map((b) => `${b.id}  ${b.name}  · ${b.items} items${b.sheetItems ? ` (${b.sheetItems} on sheets)` : ''}`).join('\n') || 'no boards');
      return;
    }

    case 'show': {
      const id = rest[0] || await resolveBoard();
      const data = await call('GET', `/api/boards/${encodeURIComponent(id)}`);
      print(data, (d) => {
        const b = d.board;
        const lines = [`${b.name}  (${b.id})`, `surface ${b.surface} · sheet ${b.sheet} · ${b.items.length} items`];
        for (const it of b.items) {
          const at = it.type === 'stroke' ? `${it.points.length} points` : `x ${it.x ?? '?'} y ${it.y ?? '?'}`;
          const text = it.text || it.label || '';
          lines.push(`  ${it.id}  ${it.type}${it.layer ? ` [${it.layer}]` : ''}  ${at}${text ? `  "${String(text).slice(0, 60)}"` : ''}`);
        }
        return lines.join('\n');
      });
      return;
    }

    case 'items': {
      const board = await resolveBoard();
      const data = await call('GET', `/api/boards/${encodeURIComponent(board)}`);
      print(data, (d) => d.board.items.map((it) => `${it.id}  ${it.type}${it.layer ? ` [${it.layer}]` : ''}  ${it.text || it.label || ''}`.trim()).join('\n') || 'no items');
      return;
    }

    case 'note': {
      const text = label(rest);
      if (!text) fail('usage: note "text" [--color yellow] [--x 80 --y 80]', 2);
      await addItem({
        type: 'note',
        text,
        color: flags.color || 'yellow',
        x: num(flags.x, 80),
        y: num(flags.y, 80),
        w: num(flags.w, 190),
        h: num(flags.h, 150),
        layer: flags.layer,
      });
      return;
    }

    case 'text': {
      const text = label(rest);
      if (!text) fail('usage: text "text" [--x 80 --y 80]', 2);
      await addItem({ type: 'text', text, x: num(flags.x, 80), y: num(flags.y, 160), size: num(flags.size, 26), layer: flags.layer });
      return;
    }

    case 'ink':
    case 'stroke': {
      const points = label(rest).split(/\s+/).filter(Boolean).map((pair) => pair.split(',').map((n) => num(n, 0)));
      if (points.length < 2) fail('usage: ink "x,y x,y ..." [--color \'#23262d\']', 2);
      await addItem({
        type: 'stroke',
        points,
        color: flags.color || '#23262d',
        width: num(flags.width, 3),
        kind: flags.kind || 'pen',
        layer: flags.layer,
      });
      return;
    }

    case 'box': {
      await addItem({
        type: 'box',
        label: label(rest) || 'group',
        x: num(flags.x, 60),
        y: num(flags.y, 60),
        w: num(flags.w, 320),
        h: num(flags.h, 240),
        layer: flags.layer,
      });
      return;
    }

    case 'image': {
      const src = rest[0];
      if (!src) fail('usage: image <url-or-data-url> [--x 80 --y 80]', 2);
      await addItem({
        type: 'image', src, x: num(flags.x, 80), y: num(flags.y, 80), w: num(flags.w, 420), h: num(flags.h, 310), layer: flags.layer,
      });
      return;
    }

    case 'link': {
      const [from, to] = rest;
      if (!from || !to) fail('usage: link <fromItemId> <toItemId>', 2);
      await addItem({ type: 'arrow', from, to, layer: flags.layer });
      return;
    }

    case 'update': {
      const id = rest[0];
      if (!id) fail('usage: update <itemId> [--text ... --x ... --y ... --color ...]', 2);
      const board = await resolveBoard();
      const patch = {};
      for (const key of ['text', 'x', 'y', 'w', 'h', 'color', 'size', 'label', 'src']) {
        if (flags[key] !== undefined) patch[key] = ['x', 'y', 'w', 'h', 'size'].includes(key) ? num(flags[key], 0) : flags[key];
      }
      if (!Object.keys(patch).length) fail('nothing to change: pass --text, --x, --color, ...', 2);
      const data = await call('PATCH', `/api/boards/${encodeURIComponent(board)}/items/${encodeURIComponent(id)}`, patch);
      print(data, () => `updated ${id} (rev ${data.rev})`);
      return;
    }

    case 'rm':
    case 'delete': {
      const id = rest[0];
      if (!id) fail('usage: rm <itemId>', 2);
      const board = await resolveBoard();
      const data = await call('DELETE', `/api/boards/${encodeURIComponent(board)}/items/${encodeURIComponent(id)}`);
      print(data, () => `removed ${id} (rev ${data.rev})`);
      return;
    }

    case 'clear': {
      const board = await resolveBoard();
      const data = await call('POST', `/api/boards/${encodeURIComponent(board)}/clear`);
      print(data, () => `cleared board ${board} (rev ${data.rev})`);
      return;
    }

    case 'sheet': {
      const board = await resolveBoard();
      const patch = {};
      const wanted = rest[0];
      if (wanted && ['base', 'tracing', 'film'].includes(wanted)) patch.sheet = wanted;
      if (flags.show || flags.hide) {
        const layer = wanted && wanted !== 'base' ? wanted : (flags.sheet === 'film' ? 'film' : 'tracing');
        patch.sheets = { [layer]: { shown: Boolean(flags.show) } };
        if (!wanted) patch.sheet = layer;
      }
      if (!Object.keys(patch).length) fail('usage: sheet [base|tracing|film] [--show|--hide]', 2);
      const data = await call('PATCH', `/api/boards/${encodeURIComponent(board)}`, patch);
      print(data, () => `board ${board}: sheet ${data.board.sheet} · tracing ${data.board.sheets.tracing.shown ? 'shown' : 'hidden'} · film ${data.board.sheets.film.shown ? 'shown' : 'hidden'}`);
      return;
    }

    case 'board': {
      const action = rest[0] || 'list';
      if (action === 'add') {
        const name = label(rest.slice(1)) || 'Untitled board';
        const data = await call('POST', '/api/boards', { name, surface: flags.surface || 'white' });
        print(data, () => `board ${data.board.id} "${data.board.name}" created (rev ${data.rev})`);
        return;
      }
      if (action === 'rename') {
        const id = rest[1];
        const name = label(rest.slice(2));
        if (!id || !name) fail('usage: board rename <board> "New name"', 2);
        const data = await call('PATCH', `/api/boards/${encodeURIComponent(id)}`, { name });
        print(data, () => `renamed ${data.board.id} to "${data.board.name}"`);
        return;
      }
      if (action === 'rm' || action === 'delete') {
        const id = rest[1];
        if (!id) fail('usage: board rm <board>', 2);
        const data = await call('DELETE', `/api/boards/${encodeURIComponent(id)}`);
        print(data, () => `removed board ${id} (rev ${data.rev})`);
        return;
      }
      const data = await call('GET', '/api/boards');
      print(data, (d) => d.boards.map((b) => `${b.id}  ${b.name}`).join('\n'));
      return;
    }

    default:
      fail(`Unknown command "${cmd}".\n\n${HELP}`, 2);
  }
}

main().catch((err) => {
  fail(err.message || String(err), err.status === 404 ? 1 : 1);
});
