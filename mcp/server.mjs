#!/usr/bin/env node
/* NetCraft MCP server: a small bridge between an AI client and one board file.
 *
 *   node mcp/server.mjs --board ./netcraft-board.json
 *
 * It speaks MCP over stdio: one JSON-RPC 2.0 object on a line, in and out. It
 * reads and writes only the board file, and writes through a temp file and a
 * rename, so a crash cannot leave half a board.
 *
 * The board is the app's own JSON export:
 *   { format: "wbcraft.board", version: 1, savedAt, board: { id, name, items } }
 * A bare { items: [...] } is accepted and kept in that shape.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const VERSION = '0.1';
const PROTOCOL = '2024-11-05';
const MAX_TEXT = 4000;
const MAX_LIST = 200;

const argv = process.argv.slice(2);
const at = argv.indexOf('--board');
const BOARD = path.resolve((at >= 0 && argv[at + 1]) || process.env.NETCRAFT_BOARD || 'netcraft-board.json');

let wrapped = true;
let board = null;

// ---------------------------------------------------------------- the board
function loadBoard() {
  let raw = null;
  try { raw = JSON.parse(fs.readFileSync(BOARD, 'utf8')); } catch { /* a new board */ }
  if (raw && raw.board && Array.isArray(raw.board.items)) {
    wrapped = true;
    board = raw.board;
  } else if (raw && Array.isArray(raw.items)) {
    wrapped = false;
    board = raw;
  } else {
    wrapped = true;
    board = { id: 'mcp-board', name: 'MCP board', items: [] };
  }
  if (!board || typeof board !== 'object') board = { id: 'mcp-board', name: 'MCP board', items: [] };
  if (!Array.isArray(board.items)) board.items = [];
  // Only the objects the app knows can stay in a board.
  board.items = board.items.filter((it) => it && typeof it === 'object'
    && typeof it.id === 'string' && typeof it.type === 'string');
}

function saveBoard() {
  const doc = wrapped
    ? { format: 'wbcraft.board', version: 1, savedAt: new Date().toISOString(), board }
    : board;
  const dir = path.dirname(BOARD);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${BOARD}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(doc, null, 2)}\n`);
  fs.renameSync(tmp, BOARD);
}

const uid = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const round = (v) => Math.round(Number(v));
const text = (v, d = '') => (typeof v === 'string' ? v : d);
const titleOf = (it) => String(it.title || it.label || it.text || it.id || '').split('\n')[0].slice(0, 80);
const find = (id) => board.items.find((it) => it.id === id);

function summary() {
  const byType = {};
  for (const it of board.items) byType[it.type] = (byType[it.type] || 0) + 1;
  const devices = board.items.filter((it) => it.type === 'box' && it.device).length;
  const links = board.items.filter((it) => it.type === 'arrow').length;
  const needs = board.items.filter((it) => it.type === 'arrow' && (it.dep || it.port || it.why)).length;
  const lines = [
    `Board: ${String(board.name || board.id || 'untitled')}`,
    `Items: ${board.items.length}`,
    `Devices: ${devices} · Links: ${links} · Needs: ${needs}`,
    ...Object.entries(byType).sort().map(([k, v]) => `${k}: ${v}`),
  ];
  return lines.join('\n');
}

function listItems(args) {
  const type = text(args.type).trim();
  const all = type ? board.items.filter((it) => it.type === type) : board.items;
  const rows = all.slice(0, MAX_LIST).map((it) => {
    const bits = [it.id, it.type, titleOf(it)];
    if (it.device) bits.push(String(it.device));
    if (it.type === 'arrow') bits.push(`${it.from || '?'} -> ${it.to || '?'}`);
    return bits.join('\t');
  });
  const head = `${all.length} item${all.length === 1 ? '' : 's'}${type ? ` of type ${type}` : ''}`
    + (all.length > MAX_LIST ? ` · showing ${MAX_LIST}` : '');
  return [head, ...rows].join('\n');
}

function getItem(args) {
  const it = find(text(args.id));
  if (!it) throw new Error(`no item ${text(args.id) || '(no id)'}`);
  const json = JSON.stringify(it, null, 2);
  return json.length > 8000 ? `${json.slice(0, 8000)}\n… (cut)` : json;
}

function addNote(args) {
  const body = text(args.text).trim();
  if (!body) throw new Error('a note needs text');
  const x = Number.isFinite(Number(args.x)) ? round(args.x) : 100;
  const y = Number.isFinite(Number(args.y)) ? round(args.y) : 100;
  const it = { id: uid('n'), type: 'note', text: body.slice(0, MAX_TEXT), x, y, w: 240, h: 110 };
  board.items.push(it);
  saveBoard();
  return JSON.stringify({ id: it.id, type: it.type, x: it.x, y: it.y });
}

function moveItem(args) {
  const it = find(text(args.id));
  if (!it) throw new Error(`no item ${text(args.id) || '(no id)'}`);
  if (!Number.isFinite(Number(args.x)) || !Number.isFinite(Number(args.y))) {
    throw new Error('x and y must be numbers');
  }
  it.x = round(args.x);
  it.y = round(args.y);
  saveBoard();
  return JSON.stringify({ id: it.id, x: it.x, y: it.y });
}

function linkItems(args) {
  const from = text(args.from).trim();
  const to = text(args.to).trim();
  if (!from || !to) throw new Error('a link needs from and to ids');
  if (from === to) throw new Error('a link needs two different items');
  if (!find(from)) throw new Error(`no item ${from}`);
  if (!find(to)) throw new Error(`no item ${to}`);
  const it = { id: uid('a'), type: 'arrow', from, to, label: text(args.label).slice(0, 80) };
  const port = Number(args.port);
  if (Number.isFinite(port) && port > 0) it.port = Math.max(1, Math.min(65535, Math.round(port)));
  if (args.why !== undefined && args.why !== '') it.why = text(args.why).slice(0, 120);
  if (args.dep === true) it.dep = true;
  board.items.push(it);
  saveBoard();
  return JSON.stringify({ id: it.id, from, to });
}

const csv = (v) => {
  const s = String(v == null ? '' : v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function exportNeeds() {
  const needs = board.items.filter((it) => it.type === 'arrow' && (it.dep || it.port || it.why));
  const lines = ['from,to,from_title,to_title,port,why'];
  for (const a of needs) {
    const f = find(a.from);
    const t = find(a.to);
    lines.push([a.from, a.to, f ? titleOf(f) : '', t ? titleOf(t) : '', a.port || '', a.why || ''].map(csv).join(','));
  }
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------- the tools
const TOOLS = [
  { name: 'board_summary', description: 'Counts of the board: items, devices, links, needs and each type.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'list_items', description: `List items, optionally one type. At most ${MAX_LIST}.`, inputSchema: { type: 'object', properties: { type: { type: 'string' } }, additionalProperties: false } },
  { name: 'get_item', description: 'One item as JSON, by id.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false } },
  { name: 'add_note', description: 'Add a note to the board.', inputSchema: { type: 'object', properties: { text: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' } }, required: ['text'], additionalProperties: false } },
  { name: 'move_item', description: 'Move one item to x and y.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' } }, required: ['id', 'x', 'y'], additionalProperties: false } },
  { name: 'link_items', description: 'Add a link from one item to another, with an optional label, port and reason.', inputSchema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' }, port: { type: 'number' }, why: { type: 'string' }, dep: { type: 'boolean' } }, required: ['from', 'to'], additionalProperties: false } },
  { name: 'export_needs', description: 'The links that carry dep, port or why, as CSV.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
];

const HANDLERS = {
  board_summary: summary,
  list_items: listItems,
  get_item: getItem,
  add_note: addNote,
  move_item: moveItem,
  link_items: linkItems,
  export_needs: exportNeeds,
};

// ---------------------------------------------------------------- JSON-RPC
const send = (obj) => process.stdout.write(`${JSON.stringify(obj)}\n`);
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } });

function onMessage(msg) {
  const id = msg && msg.id;
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    if (id !== undefined) fail(id, -32600, 'not a JSON-RPC 2.0 request');
    return;
  }
  const method = msg.method;
  const isNote = method.startsWith('notifications/');
  if (method === 'initialize') {
    reply(id, {
      protocolVersion: PROTOCOL,
      capabilities: { tools: {} },
      serverInfo: { name: 'netcraft-mcp', version: VERSION },
    });
    return;
  }
  if (isNote) return; // no reply to a notification
  if (method === 'ping') { reply(id, {}); return; }
  if (method === 'tools/list') { reply(id, { tools: TOOLS }); return; }
  if (method === 'tools/call') {
    const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
    const name = text(params.name);
    const handler = HANDLERS[name];
    if (!handler) {
      reply(id, { content: [{ type: 'text', text: `No tool named ${name || '(none)'}. Try tools/list.` }], isError: true });
      return;
    }
    try {
      const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      const out = handler(args);
      reply(id, { content: [{ type: 'text', text: String(out).slice(0, 20000) }] });
    } catch (e) {
      reply(id, { content: [{ type: 'text', text: e.message || 'the tool failed' }], isError: true });
    }
    return;
  }
  fail(id, -32601, `unknown method: ${method}`);
}

loadBoard();
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { fail(null, -32700, 'the line is not JSON'); return; }
  onMessage(msg);
});
