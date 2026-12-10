import assert from 'node:assert/strict';
import {
  buildGroupExplorerModel,
  createGroupAroundItems,
  ungroupContainer,
} from '../js/core/groups.js';
import { makeTemplateItems } from '../js/visio-ui/themes-templates.js';

let seq = 1;
const uid = () => `g_${seq++}`;

// 1. Spatial containment & cross-group connections on Swimlanes template
{
  const tpl = makeTemplateItems('swimlane', uid);
  const model = buildGroupExplorerModel(tpl.items);
  assert.equal(model.groups.length, 3, 'detects 3 swimlane groups');
  assert.equal(model.links.length, 3, 'detects 3 links');
  assert.equal(model.groupConnections.length, 3, 'detects 3 cross-group connections (Customer->Ops->Eng->Customer)');
  console.log('ok   Spatial containment & cross-group connections on Swimlanes');
}

// 2. Group creation & ungrouping
{
  const items = [
    { id: 'a', type: 'box', shape: 'process', x: 100, y: 100, w: 120, h: 60, label: 'Alpha' },
    { id: 'b', type: 'box', shape: 'process', x: 260, y: 100, w: 120, h: 60, label: 'Beta' },
    { id: 'c', type: 'box', shape: 'process', x: 500, y: 100, w: 120, h: 60, label: 'Gamma' },
    { id: 'l1', type: 'arrow', from: 'b', to: 'c', label: 'sends' },
  ];
  const res = createGroupAroundItems(items, ['a', 'b'], uid, 'Core Pair');
  items.unshift(res.groupBox);
  const model = buildGroupExplorerModel(items);
  assert.equal(model.groups.length, 1);
  assert.equal(model.membersByGroup.get(res.groupBox.id).length, 2);
  assert.equal(model.outgoingByItem.get(res.groupBox.id).length, 1, 'rolls up outgoing link to group');

  const un = ungroupContainer(items, res.groupBox.id);
  assert.equal(un.releasedIds.length, 2);
  assert.equal(un.nextItems.some((i) => i.id === res.groupBox.id), false);
  console.log('ok   Group creation, membership tracking & ungrouping');
}
