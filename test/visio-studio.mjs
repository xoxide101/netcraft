import assert from 'node:assert/strict';
import { exportVsdxBytes } from '../js/visio-ui/vsdx-export.js';
import { makeTemplateItems, autoLayoutItems, validateDiagram } from '../js/visio-ui/themes-templates.js';
import { parseVisio } from '../js/visio.js';

let seq = 1;
const uid = () => `t${seq++}`;

// 1. Test all 5 templates generate valid diagrams
for (const tplId of ['flowchart', 'swimlane', 'network', 'orgchart', 'uml']) {
  const tpl = makeTemplateItems(tplId, uid);
  assert.ok(tpl.items.length >= 5, `template ${tplId} has items`);
}
console.log('ok   all 5 Visio templates build cleanly');

// 2. Test Auto-Layout (Top-Down & Left-Right)
{
  const tpl = makeTemplateItems('flowchart', uid);
  assert.equal(autoLayoutItems(tpl.items, 'LR'), true);
  const start = tpl.items.find((i) => i.label === 'Start Process');
  const end = tpl.items.find((i) => i.label === 'Complete');
  assert.ok(end.x > start.x, 'LR layout flows left to right');
  assert.equal(autoLayoutItems(tpl.items, 'TB'), true);
  assert.ok(end.y > start.y, 'TB layout flows top to bottom');
  console.log('ok   Auto-Layout (TB and LR)');
}

// 3. Test Process Validator
{
  const tpl = makeTemplateItems('flowchart', uid);
  assert.equal(validateDiagram(tpl.items).length, 0, 'clean flowchart template has 0 validation issues');
  tpl.items.push({ id: 'orphan', type: 'box', shape: 'process', x: 0, y: 0, w: 120, h: 60, label: 'Orphan' });
  const issues = validateDiagram(tpl.items);
  assert.ok(issues.some((s) => s.includes('Orphan')), 'validator catches disconnected shape');
  console.log('ok   Process Diagram Validator');
}

// 4. Real .vsdx Export -> parseVisio() Round-Trip!
{
  const tpl = makeTemplateItems('network', uid);
  const bytes = exportVsdxBytes([{ id: 'b1', name: tpl.name, items: tpl.items }]);
  assert.ok(bytes instanceof Uint8Array && bytes.length > 500, 'generates valid VSDX ZIP bytes');
  assert.equal(bytes[0], 0x50); // 'P'
  assert.equal(bytes[1], 0x4b); // 'K'

  const parsed = await parseVisio(bytes.buffer);
  assert.equal(parsed.boards.length, 1, 'round-trip preserves 1 page');
  assert.equal(parsed.boards[0].name, 'Network Topology', 'round-trip preserves page name');
  const boxes = parsed.boards[0].items.filter((i) => i.type === 'box');
  const arrows = parsed.boards[0].items.filter((i) => i.type === 'arrow');
  assert.equal(boxes.length, 7, 'round-trip preserves all 7 network shapes');
  assert.equal(arrows.length, 6, 'round-trip preserves all 6 glued connectors');
  assert.ok(boxes.some((b) => b.label === 'Edge Firewall'), 'round-trip preserves shape text');
  console.log('ok   Real .vsdx Export -> parseVisio() round-trip (7 shapes, 6 glued connectors)');
}
