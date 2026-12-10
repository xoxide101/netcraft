import assert from 'node:assert/strict';
import {
  makeMindMapTemplate,
  addSubtopic,
  addSiblingTopic,
  createBoundaryForBranch,
  layoutMindMap,
  computeTaskRollups,
  applySmartRules,
  exportOpml,
  parseOpml,
  exportMarkdownOutline,
  parseMarkdownOutline,
  exportHtml5Interactive,
} from '../js/visio-ui/mindmap-engine.js';

let seq = 1;
const uid = () => `mm_${seq++}`;

// 1. Templates & Roll-Up accuracy
for (const kind of ['project', 'roadmap', 'fishbone']) {
  const tpl = makeMindMapTemplate(kind, uid);
  const boxes = tpl.items.filter((i) => i.type === 'box');
  const arrows = tpl.items.filter((i) => i.type === 'arrow');
  assert.ok(boxes.length >= 8, `${kind} template has >=8 topics`);
  assert.ok(arrows.length >= 7, `${kind} template has >=7 branch links`);
}
console.log('ok   all 3 MindManager Enterprise templates build cleanly');

// 2. Subtopic, Sibling, Boundary, and Roll-Ups
{
  const tpl = makeMindMapTemplate('project', uid);
  const root = tpl.items.find((i) => i.mm?.role === 'central');
  assert.ok(root, 'has central topic');
  assert.ok(root.mm.cost > 30000, 'central topic rolls up total project cost');
  assert.ok(root.mm.progress > 0 && root.mm.progress < 100, 'central topic rolls up average progress');
  assert.equal(root.mm.start, '2026-12-01', 'rolls up earliest start date');
  assert.equal(root.mm.due, '2027-01-25', 'rolls up latest due date');

  const sub = addSubtopic(tpl.items, root.id, uid, '5. Compliance');
  tpl.items.push(sub.topic, sub.branch);
  const sib = addSiblingTopic(tpl.items, sub.topic.id, uid, '6. Support');
  tpl.items.push(sib.topic, sib.branch);
  const boundary = createBoundaryForBranch(tpl.items, sub.topic.id, uid);
  assert.equal(boundary.container, true, 'boundary is a container box');

  for (const mode of ['radial', 'right', 'org', 'fishbone']) {
    assert.equal(layoutMindMap(tpl.items, mode), true, `layout ${mode} succeeds`);
  }
  const matched = applySmartRules(tpl.items);
  assert.ok(matched >= 4, 'SmartRules formats matching topics');
  computeTaskRollups(tpl.items);
  console.log('ok   Topics, Boundaries, 4 Layouts (Radial/Right/Org/Fishbone), Roll-Up & SmartRules');
}

// 3. OPML 2.0, Markdown Outline, and Interactive HTML5 Export
{
  const tpl = makeMindMapTemplate('project', uid);
  const opml = exportOpml({ name: tpl.name, items: tpl.items });
  assert.ok(opml.includes('<opml version="2.0">'), 'valid OPML 2.0 header');
  const parsedOpml = parseOpml(opml, uid);
  assert.ok(parsedOpml.items.filter((i) => i.type === 'box').length >= 12, 'OPML round-trip preserves all topics');

  const md = exportMarkdownOutline({ name: tpl.name, items: tpl.items });
  assert.ok(md.includes('# Enterprise Project Map'), 'valid Markdown outline');
  const parsedMd = parseMarkdownOutline(md, uid);
  assert.ok(parsedMd.items.filter((i) => i.type === 'box').length >= 12, 'Markdown round-trip preserves topics');

  const html = exportHtml5Interactive({ name: tpl.name, items: tpl.items });
  assert.ok(html.includes('<!doctype html>') && html.includes('Filter topics'), 'standalone HTML5 interactive map');
  console.log('ok   OPML 2.0 round-trip, Markdown Outline round-trip & HTML5 Interactive Export');
}
