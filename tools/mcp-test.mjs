// The MCP server on a temp board. Run: node tools/mcp-test.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.resolve(here, '..', 'mcp', 'server.mjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'netcraft-mcp-'));
const boardPath = path.join(dir, 'board.json');
const child = spawn(process.execPath, [serverPath, '--board', boardPath], { stdio: ['pipe', 'pipe', 'pipe'] });

let fails = 0;
const check = (name, ok, extra = '') => {
  if (!ok) { fails += 1; console.error(`FAIL ${name} ${extra}`); } else console.log(`ok   ${name}`);
};

const pending = new Map();
let nextId = 1;
const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
rl.on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.id != null && pending.has(msg.id)) {
    const done = pending.get(msg.id);
    pending.delete(msg.id);
    done(msg);
  }
});
let stderr = '';
child.stderr.on('data', (b) => { stderr += b.toString(); });

function call(method, params) {
  const id = nextId;
  nextId += 1;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`timeout on ${method}`)); }, 5000);
    pending.set(id, (msg) => { clearTimeout(timer); resolve(msg); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}
const note = (method, params) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
const toolText = (msg) => (msg.result && msg.result.content && msg.result.content[0] && msg.result.content[0].text) || '';
const toolJson = (msg) => { try { return JSON.parse(toolText(msg)); } catch { return null; } };

try {
  const init = await call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  check('initialize names the server', init.result?.serverInfo?.name === 'netcraft-mcp');
  check('initialize gives the protocol', init.result?.protocolVersion === '2024-11-05');
  check('initialize offers tools', Boolean(init.result?.capabilities?.tools));
  note('notifications/initialized', {});
  await new Promise((r) => setTimeout(r, 80));
  check('the server does not write on start', !fs.existsSync(boardPath));

  const pong = await call('ping');
  check('ping answers', Boolean(pong.result) && !pong.error);

  const list = await call('tools/list');
  const names = (list.result?.tools || []).map((t) => t.name);
  check('tools/list has the seven tools', names.length === 7 && names.includes('add_note') && names.includes('export_needs'), names.join(','));

  const empty = await call('tools/call', { name: 'board_summary', arguments: {} });
  check('a new board is empty', /Items: 0/.test(toolText(empty)), toolText(empty));

  const a = await call('tools/call', { name: 'add_note', arguments: { text: 'First note', x: 10, y: 20 } });
  const first = toolJson(a);
  check('add_note returns an id', Boolean(first && first.id), toolText(a));
  const b = await call('tools/call', { name: 'add_note', arguments: { text: 'Second note' } });
  const second = toolJson(b);
  check('a second note gets its own id', second && second.id && second.id !== first.id);

  const one = await call('tools/call', { name: 'get_item', arguments: { id: first.id } });
  check('get_item returns the note', /First note/.test(toolText(one)));

  const bad = await call('tools/call', { name: 'link_items', arguments: { from: first.id, to: first.id } });
  check('a link to itself is an error, not a crash', bad.result?.isError === true && /different/.test(toolText(bad)), toolText(bad));

  const good = await call('tools/call', { name: 'link_items', arguments: { from: first.id, to: second.id, label: 'needs 443', port: 443, why: 'test need', dep: true } });
  const arrow = toolJson(good);
  check('a good link is made', Boolean(arrow && arrow.id), toolText(good));

  const needs = await call('tools/call', { name: 'export_needs', arguments: {} });
  const csvText = toolText(needs);
  check('the needs CSV has a header', csvText.startsWith('from,to,from_title,to_title,port,why'), csvText.slice(0, 80));
  check('the needs CSV has the link', csvText.includes(',443,') && csvText.includes('test need'));

  const moved = await call('tools/call', { name: 'move_item', arguments: { id: first.id, x: 55, y: 66 } });
  check('move_item moves the note', toolJson(moved)?.x === 55 && toolJson(moved)?.y === 66);

  const notes = await call('tools/call', { name: 'list_items', arguments: { type: 'note' } });
  check('list_items filters by type', /2 items of type note/.test(toolText(notes)), toolText(notes).split('\n')[0]);

  const unknown = await call('tools/nope');
  check('an unknown method is -32601', unknown.error && unknown.error.code === -32601);

  const badTool = await call('tools/call', { name: 'no_such_tool', arguments: {} });
  check('an unknown tool is a tool error', badTool.result?.isError === true && /No tool named/.test(toolText(badTool)));

  const doc = JSON.parse(fs.readFileSync(boardPath, 'utf8'));
  check('the file keeps the app wrapper', doc.format === 'wbcraft.board' && doc.version === 1 && Boolean(doc.board));
  check('the file holds both notes and the link', doc.board.items.length === 3, String(doc.board.items.length));
  const noteOnDisk = doc.board.items.find((it) => it.id === first.id);
  check('the move is on disk', noteOnDisk.x === 55 && noteOnDisk.y === 66);
  const arrowOnDisk = doc.board.items.find((it) => it.id === arrow.id);
  check('the link keeps its port and reason', arrowOnDisk.port === 443 && arrowOnDisk.why === 'test need' && arrowOnDisk.dep === true);
} catch (e) {
  fails += 1;
  console.error(`FAIL ${e.message}`);
  if (stderr) console.error(stderr.slice(0, 800));
} finally {
  child.kill();
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(fails ? `\n${fails} failure(s)` : '\nall MCP checks passed');
process.exit(fails ? 1 : 0);
