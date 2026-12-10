// FlowCraft MindManager Enterprise Engine (Zero-dependency ES module)
// Supports:
// - Topic Hierarchy (Central, Main, Subtopic, Sibling, Boundary, Collapse)
// - 4 MindManager Layouts: Radial Mind Map, Right Tree, Org Chart, Fishbone (Ishikawa)
// - Enterprise Task Roll-Up (Progress %, Cost $, Effort h, Start/Due Dates)
// - SmartRules Conditional Formatting (Priority, Done, Blocked, Overdue, High Budget)
// - OPML 2.0 Import/Export, Markdown Outline Import/Export, Interactive HTML5 Map Export
// - Enterprise Project Plan, Product Roadmap, and Fishbone Templates

const BRANCH_PALETTE = [
  { fill: '#e8eef9', stroke: '#3955a3', ink: '#1b2b52' },
  { fill: '#e6f4ea', stroke: '#107c10', ink: '#143d18' },
  { fill: '#fff4ce', stroke: '#c19c00', ink: '#423500' },
  { fill: '#fce8e6', stroke: '#c53929', ink: '#4a1410' },
  { fill: '#f3e8fd', stroke: '#7719aa', ink: '#310b47' },
  { fill: '#e0f7fa', stroke: '#008272', ink: '#063b34' },
];

export const MM_STATUSES = ['Todo', 'In Progress', 'Review', 'Done', 'Blocked'];

export const DEFAULT_SMART_RULES = [
  { id: 'done', name: 'Completed (100% / Done)', enabled: true },
  { id: 'blocked', name: 'Blocked Task Alert', enabled: true },
  { id: 'p1', name: 'Priority 1 (Critical)', enabled: true },
  { id: 'overdue', name: 'Overdue Task Warning', enabled: true },
  { id: 'budget', name: 'High Budget ($10k+)', enabled: true },
];

export function ensureMM(item) {
  if (!item.mm || typeof item.mm !== 'object') {
    item.mm = {
      parentId: null,
      role: 'main',
      collapsed: false,
      priority: 0,
      progress: 0,
      status: 'Todo',
      owner: '',
      start: '',
      due: '',
      cost: 0,
      effort: 0,
      tags: [],
      notes: '',
      milestone: false,
    };
  }
  return item.mm;
}

export function getTopicItems(items) {
  return (items || []).filter((it) => it && it.type === 'box' && !it.container && !it.material);
}

export function buildTopicTree(items) {
  const topics = getTopicItems(items);
  const byId = new Map(topics.map((t) => [t.id, t]));
  const children = new Map(topics.map((t) => [t.id, []]));
  const parentOf = new Map();

  // First use explicit mm.parentId
  for (const t of topics) {
    if (t.mm?.parentId && byId.has(t.mm.parentId) && t.mm.parentId !== t.id) {
      parentOf.set(t.id, t.mm.parentId);
      children.get(t.mm.parentId).push(t);
    }
  }
  // Fallback to directed arrows for regular Visio diagrams converted into Mind Maps
  for (const a of (items || [])) {
    if (a.type !== 'arrow' || !a.from || !a.to) continue;
    if (!byId.has(a.from) || !byId.has(a.to) || a.from === a.to) continue;
    if (!parentOf.has(a.to)) {
      // Prevent cycles
      let cur = a.from;
      let cycle = false;
      const seen = new Set([a.to]);
      while (cur) {
        if (seen.has(cur)) { cycle = true; break; }
        seen.add(cur);
        cur = parentOf.get(cur);
      }
      if (!cycle) {
        parentOf.set(a.to, a.from);
        children.get(a.from).push(byId.get(a.to));
      }
    }
  }

  const roots = topics.filter((t) => !parentOf.has(t.id));
  return { topics, byId, children, parentOf, roots };
}

function getDescendants(rootId, children) {
  const out = [];
  const stack = [...(children.get(rootId) || [])];
  const seen = new Set([rootId]);
  while (stack.length) {
    const cur = stack.shift();
    if (seen.has(cur.id)) continue;
    seen.add(cur.id);
    out.push(cur);
    for (const ch of (children.get(cur.id) || [])) stack.push(ch);
  }
  return out;
}

export function addSubtopic(items, parentId, uid, label = 'Subtopic') {
  const byId = new Map(items.map((i) => [i.id, i]));
  const parent = byId.get(parentId);
  if (!parent) return null;
  const pmm = ensureMM(parent);
  const { children } = buildTopicTree(items);
  const siblings = children.get(parentId) || [];
  const depth = pmm.role === 'central' ? 1 : 2;
  const pal = depth === 1
    ? BRANCH_PALETTE[siblings.length % BRANCH_PALETTE.length]
    : { fill: parent.fill || '#edf2fa', stroke: parent.stroke || '#3955a3', ink: parent.ink || '#1b2b52' };

  const side = pmm.role === 'central' ? (siblings.length % 2 === 0 ? 1 : -1) : (pmm.side || 1);
  const w = depth === 1 ? 168 : 148;
  const h = depth === 1 ? 52 : 42;
  const x = side >= 0 ? parent.x + (parent.w || 160) + 74 : parent.x - w - 74;
  const y = parent.y + siblings.length * 58;

  const topic = {
    id: uid(),
    type: 'box',
    shape: depth === 1 ? 'process' : 'terminator',
    x: Math.round(x),
    y: Math.round(y),
    w,
    h,
    label,
    fill: pal.fill,
    stroke: pal.stroke,
    ink: pal.ink,
    mm: {
      parentId: parent.id,
      role: depth === 1 ? 'main' : 'sub',
      side,
      collapsed: false,
      priority: 0,
      progress: 0,
      status: 'Todo',
      owner: '',
      start: '',
      due: '',
      cost: 0,
      effort: 0,
      tags: [],
      notes: '',
      milestone: false,
    },
  };
  const branch = {
    id: uid(),
    type: 'arrow',
    from: parent.id,
    fromPort: side >= 0 ? 'e' : 'w',
    to: topic.id,
    toPort: side >= 0 ? 'w' : 'e',
    line: 'curved',
    color: pal.stroke,
    mmBranch: true,
  };
  return { topic, branch };
}

export function addSiblingTopic(items, itemId, uid, label = 'Sibling Topic') {
  const { parentOf } = buildTopicTree(items);
  const parentId = parentOf.get(itemId);
  if (!parentId) return addSubtopic(items, itemId, uid, label);
  return addSubtopic(items, parentId, uid, label);
}

export function createBoundaryForBranch(items, rootId, uid) {
  const { byId, children } = buildTopicTree(items);
  const root = byId.get(rootId);
  if (!root) return null;
  const group = [root, ...getDescendants(rootId, children)];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const it of group) {
    minX = Math.min(minX, it.x);
    minY = Math.min(minY, it.y);
    maxX = Math.max(maxX, it.x + (it.w || 150));
    maxY = Math.max(maxY, it.y + (it.h || 50));
  }
  const pad = 26;
  return {
    id: uid(),
    type: 'box',
    shape: 'process',
    container: true,
    x: Math.round(minX - pad),
    y: Math.round(minY - pad - 8),
    w: Math.round(maxX - minX + pad * 2),
    h: Math.round(maxY - minY + pad * 2 + 8),
    label: `${root.label || 'Branch'} Boundary`,
    fill: 'rgba(57, 85, 163, 0.06)',
    stroke: root.stroke || '#3955a3',
    ink: root.ink || '#1b2b52',
    mmBoundaryFor: rootId,
  };
}

// ------------------------------------------------------- 4 MindManager Layout Engines
export function layoutMindMap(items, mode = 'radial') {
  const { topics, children, roots } = buildTopicTree(items);
  if (!topics.length) return false;
  const root = topics.find((t) => t.mm?.role === 'central') || roots[0];
  if (!root) return false;

  const arrowsByPair = new Map();
  for (const a of items) {
    if (a.type === 'arrow') arrowsByPair.set(`${a.from}->${a.to}`, a);
  }

  const subtreeH = new Map();
  const calcH = (node, seen = new Set()) => {
    if (seen.has(node.id)) return node.h || 46;
    seen.add(node.id);
    const kids = node.mm?.collapsed ? [] : (children.get(node.id) || []);
    if (!kids.length) {
      const h = (node.h || 46) + 36;
      subtreeH.set(node.id, h);
      return h;
    }
    let sum = 0;
    for (const k of kids) sum += calcH(k, seen);
    const h = Math.max((node.h || 46) + 36, sum);
    subtreeH.set(node.id, h);
    return h;
  };
  calcH(root);

  const setBranchStyle = (fromId, toId, fromPort, toPort, line) => {
    const a = arrowsByPair.get(`${fromId}->${toId}`);
    if (a) {
      a.fromPort = fromPort;
      a.toPort = toPort;
      a.line = line;
    }
  };

  if (mode === 'org') {
    const subtreeW = new Map();
    const calcW = (node, seen = new Set()) => {
      if (seen.has(node.id)) return (node.w || 150) + 28;
      seen.add(node.id);
      const kids = node.mm?.collapsed ? [] : (children.get(node.id) || []);
      if (!kids.length) {
        const w = (node.w || 150) + 28;
        subtreeW.set(node.id, w);
        return w;
      }
      let sum = 0;
      for (const k of kids) sum += calcW(k, seen);
      const w = Math.max((node.w || 150) + 28, sum);
      subtreeW.set(node.id, w);
      return w;
    };
    calcW(root);
    const placeOrg = (node, cx, y, seen = new Set()) => {
      if (seen.has(node.id)) return;
      seen.add(node.id);
      node.x = Math.round(cx - (node.w || 160) / 2);
      node.y = Math.round(y);
      const kids = node.mm?.collapsed ? [] : (children.get(node.id) || []);
      if (!kids.length) return;
      const totalW = kids.reduce((s, k) => s + (subtreeW.get(k.id) || 180), 0);
      let curX = cx - totalW / 2;
      for (const k of kids) {
        const kw = subtreeW.get(k.id) || 180;
        placeOrg(k, curX + kw / 2, y + (node.h || 56) + 64, seen);
        setBranchStyle(node.id, k.id, 's', 'n', 'orthogonal');
        curX += kw;
      }
    };
    placeOrg(root, 600, 70);
    return true;
  }

  if (mode === 'fishbone') {
    const kids = children.get(root.id) || [];
    const spineY = 360;
    const headX = 940;
    root.x = headX;
    root.y = Math.round(spineY - (root.h || 64) / 2);
    kids.forEach((branch, idx) => {
      const top = idx % 2 === 0;
      const col = Math.floor(idx / 2);
      const bx = headX - 240 - col * 240;
      const by = top ? spineY - 190 : spineY + 140;
      branch.x = Math.round(bx);
      branch.y = Math.round(by);
      setBranchStyle(root.id, branch.id, 'w', top ? 's' : 'n', 'straight');
      const subs = branch.mm?.collapsed ? [] : (children.get(branch.id) || []);
      subs.forEach((sub, sIdx) => {
        sub.x = Math.round(bx - 160);
        sub.y = Math.round(by + (top ? -54 * (sIdx + 1) : 54 * (sIdx + 1)));
        setBranchStyle(branch.id, sub.id, 'w', 'e', 'straight');
      });
    });
    return true;
  }

  // Radial (balanced left + right) or Right-Side Mind Map
  const centerX = mode === 'radial' ? 560 : 120;
  const centerY = 360;
  root.x = Math.round(centerX - (root.w || 180) / 2);
  root.y = Math.round(centerY - (root.h || 62) / 2);

  const mainKids = root.mm?.collapsed ? [] : (children.get(root.id) || []);
  const rightKids = mode === 'right' ? mainKids : mainKids.filter((_, i) => i % 2 === 0);
  const leftKids = mode === 'right' ? [] : mainKids.filter((_, i) => i % 2 === 1);

  const placeSide = (list, dir, parent, seen = new Set()) => {
    const totalH = list.reduce((s, n) => s + (subtreeH.get(n.id) || 64), 0);
    let curY = (parent.y + (parent.h || 56) / 2) - totalH / 2;
    for (const node of list) {
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      const nh = subtreeH.get(node.id) || 64;
      const midY = curY + nh / 2;
      const nw = node.w || 156;
      const nhBox = node.h || 46;
      node.x = Math.round(dir > 0 ? parent.x + (parent.w || 170) + 78 : parent.x - nw - 78);
      node.y = Math.round(midY - nhBox / 2);
      if (node.mm) node.mm.side = dir;
      setBranchStyle(parent.id, node.id, dir > 0 ? 'e' : 'w', dir > 0 ? 'w' : 'e', 'curved');
      const kids = node.mm?.collapsed ? [] : (children.get(node.id) || []);
      if (kids.length) placeSide(kids, dir, node, seen);
      curY += nh;
    }
  };

  placeSide(rightKids, 1, root);
  placeSide(leftKids, -1, root);
  return true;
}

// ------------------------------------------------------- Enterprise Task Roll-Up Engine
export function computeTaskRollups(items) {
  const { topics, children } = buildTopicTree(items);
  const visited = new Set();

  const walk = (node) => {
    if (visited.has(node.id)) return ensureMM(node);
    visited.add(node.id);
    const mm = ensureMM(node);
    const kids = children.get(node.id) || [];

    if (kids.length) {
      let progSum = 0;
      let costSum = 0;
      let effortSum = 0;
      let minStart = '';
      let maxDue = '';
      for (const k of kids) {
        const kmm = walk(k);
        progSum += Number(kmm.progress) || 0;
        costSum += Number(kmm.cost) || 0;
        effortSum += Number(kmm.effort) || 0;
        if (kmm.start && (!minStart || kmm.start < minStart)) minStart = kmm.start;
        if (kmm.due && (!maxDue || kmm.due > maxDue)) maxDue = kmm.due;
      }
      mm.progress = Math.round(progSum / kids.length);
      mm.cost = Math.round(costSum * 100) / 100;
      mm.effort = Math.round(effortSum * 10) / 10;
      if (minStart) mm.start = minStart;
      if (maxDue) mm.due = maxDue;
      mm.rolledUp = true;
      if (mm.progress === 100) mm.status = 'Done';
      else if (mm.progress > 0 && mm.status === 'Todo') mm.status = 'In Progress';
    } else {
      mm.rolledUp = false;
    }

    syncTopicDataBadges(node);
    return mm;
  };

  for (const t of topics) walk(t);
  return topics.length;
}

export function syncTopicDataBadges(item) {
  const mm = item.mm;
  if (!mm) return;
  if (!item.data || typeof item.data !== 'object') item.data = {};
  if (mm.priority) item.data.Priority = `P${mm.priority}`;
  else delete item.data.Priority;
  if (mm.progress != null && (mm.progress > 0 || mm.status !== 'Todo' || mm.rolledUp)) {
    item.data.Progress = `${mm.progress}%`;
  } else {
    delete item.data.Progress;
  }
  if (mm.owner) item.data.Owner = mm.owner;
  else delete item.data.Owner;
  if (mm.due) item.data.Due = mm.due;
  else delete item.data.Due;
  if (mm.cost) item.data.Cost = `$${Number(mm.cost).toLocaleString()}`;
  else delete item.data.Cost;
  if (mm.status && mm.status !== 'Todo') item.data.Status = mm.status;
  else delete item.data.Status;
}

// ------------------------------------------------------- SmartRules Conditional Automation
export function applySmartRules(items, rules = DEFAULT_SMART_RULES) {
  const enabled = new Set(rules.filter((r) => r.enabled).map((r) => r.id));
  const today = new Date().toISOString().slice(0, 10);
  let matched = 0;

  for (const it of getTopicItems(items)) {
    const mm = it.mm;
    if (!mm) continue;
    const isDone = mm.status === 'Done' || Number(mm.progress) >= 100;
    const isBlocked = mm.status === 'Blocked';
    const isOverdue = Boolean(mm.due && mm.due < today && !isDone);
    const isP1 = Number(mm.priority) === 1;
    const isHighBudget = Number(mm.cost) >= 10000;

    if (enabled.has('done') && isDone) {
      it.fill = '#e6f4ea';
      it.stroke = '#107c10';
      it.ink = '#143d18';
      matched += 1;
    } else if (enabled.has('blocked') && isBlocked) {
      it.fill = '#fce8e6';
      it.stroke = '#c53929';
      it.ink = '#4a1410';
      matched += 1;
    } else if (enabled.has('overdue') && isOverdue) {
      it.fill = '#fff0f0';
      it.stroke = '#d13438';
      it.ink = '#5c0e11';
      matched += 1;
    } else if (enabled.has('p1') && isP1) {
      it.fill = '#fbe5d6';
      it.stroke = '#c55a11';
      it.ink = '#3d1c00';
      matched += 1;
    } else if (enabled.has('budget') && isHighBudget) {
      it.fill = '#fff4ce';
      it.stroke = '#bf9000';
      it.ink = '#423500';
      matched += 1;
    }
    syncTopicDataBadges(it);
  }
  return matched;
}

// ------------------------------------------------------- MindManager Enterprise Templates
export function makeMindMapTemplate(kind, uid) {
  const items = [];
  const addTopic = (parentId, label, opts = {}) => {
    const isCentral = !parentId;
    const pal = opts.pal || BRANCH_PALETTE[0];
    const topic = {
      id: uid(),
      type: 'box',
      shape: isCentral ? 'terminator' : (opts.shape || 'process'),
      x: 0,
      y: 0,
      w: isCentral ? 196 : (opts.w || 164),
      h: isCentral ? 64 : (opts.h || 48),
      label,
      fill: isCentral ? '#3955a3' : pal.fill,
      stroke: isCentral ? '#2b4182' : pal.stroke,
      ink: isCentral ? '#ffffff' : pal.ink,
      mm: {
        parentId,
        role: isCentral ? 'central' : (opts.role || 'main'),
        collapsed: false,
        priority: opts.priority || 0,
        progress: opts.progress || 0,
        status: opts.status || 'Todo',
        owner: opts.owner || '',
        start: opts.start || '',
        due: opts.due || '',
        cost: opts.cost || 0,
        effort: opts.effort || 0,
        tags: opts.tags || [],
        notes: opts.notes || '',
        milestone: Boolean(opts.milestone),
      },
    };
    items.push(topic);
    if (parentId) {
      items.push({
        id: uid(),
        type: 'arrow',
        from: parentId,
        fromPort: 'e',
        to: topic.id,
        toPort: 'w',
        line: 'curved',
        color: pal.stroke,
        mmBranch: true,
      });
    }
    return topic.id;
  };

  if (kind === 'roadmap') {
    const root = addTopic(null, '2026 Product Roadmap');
    const q1 = addTopic(root, 'Q1: Core Platform', { pal: BRANCH_PALETTE[0], owner: 'Platform' });
    addTopic(q1, 'Visio Studio Shell', { pal: BRANCH_PALETTE[0], role: 'sub', priority: 1, progress: 100, status: 'Done', owner: 'Core', start: '2026-01-05', due: '2026-02-15', cost: 4500, effort: 80 });
    addTopic(q1, 'Real .vsdx Export', { pal: BRANCH_PALETTE[0], role: 'sub', priority: 1, progress: 100, status: 'Done', owner: 'Core', start: '2026-02-01', due: '2026-03-10', cost: 3200, effort: 55 });

    const q2 = addTopic(root, 'Q2: MindManager Suite', { pal: BRANCH_PALETTE[1], owner: 'Product' });
    addTopic(q2, 'Kanban & Gantt Views', { pal: BRANCH_PALETTE[1], role: 'sub', priority: 1, progress: 75, status: 'In Progress', owner: 'UI Team', start: '2026-04-01', due: '2026-05-20', cost: 5800, effort: 95 });
    addTopic(q2, 'SmartRules & Roll-Up', { pal: BRANCH_PALETTE[1], role: 'sub', priority: 2, progress: 50, status: 'In Progress', owner: 'Engine', start: '2026-04-15', due: '2026-06-15', cost: 4100, effort: 60 });

    const q3 = addTopic(root, 'Q3: Enterprise Sync', { pal: BRANCH_PALETTE[4], owner: 'Cloud' });
    addTopic(q3, 'OPML & HTML5 Publish', { pal: BRANCH_PALETTE[4], role: 'sub', priority: 2, progress: 25, status: 'Review', owner: 'Export', start: '2026-07-01', due: '2026-08-15', cost: 2900, effort: 40 });
    addTopic(q3, 'SSO & Audit Trail', { pal: BRANCH_PALETTE[4], role: 'sub', priority: 3, progress: 0, status: 'Todo', owner: 'Security', start: '2026-08-01', due: '2026-09-30', cost: 6400, effort: 90 });

    computeTaskRollups(items);
    layoutMindMap(items, 'right');
    return { name: 'Product Roadmap', items };
  }

  if (kind === 'fishbone') {
    const root = addTopic(null, 'Release Delay\n(Root Cause)');
    const ppl = addTopic(root, 'People', { pal: BRANCH_PALETTE[0] });
    addTopic(ppl, 'QA Bottleneck', { pal: BRANCH_PALETTE[0], role: 'sub', priority: 1, status: 'In Progress', owner: 'QA Lead' });
    addTopic(ppl, 'Onboarding Gap', { pal: BRANCH_PALETTE[0], role: 'sub', priority: 2, status: 'Todo', owner: 'Eng Mgr' });

    const proc = addTopic(root, 'Process', { pal: BRANCH_PALETTE[1] });
    addTopic(proc, 'Manual Sign-Off', { pal: BRANCH_PALETTE[1], role: 'sub', priority: 1, status: 'Blocked', owner: 'Ops' });
    addTopic(proc, 'Late Scope Changes', { pal: BRANCH_PALETTE[1], role: 'sub', priority: 2, status: 'Review', owner: 'PM' });

    const tech = addTopic(root, 'Technology', { pal: BRANCH_PALETTE[3] });
    addTopic(tech, 'Flaky CI Runner', { pal: BRANCH_PALETTE[3], role: 'sub', priority: 1, status: 'In Progress', owner: 'DevOps' });
    addTopic(tech, 'Legacy Export Lib', { pal: BRANCH_PALETTE[3], role: 'sub', priority: 3, status: 'Done', progress: 100, owner: 'Core' });

    const data = addTopic(root, 'Data & Spec', { pal: BRANCH_PALETTE[2] });
    addTopic(data, 'Missing Edge Cases', { pal: BRANCH_PALETTE[2], role: 'sub', priority: 2, status: 'Todo', owner: 'Arch' });

    computeTaskRollups(items);
    layoutMindMap(items, 'fishbone');
    return { name: 'Fishbone Analysis', items };
  }

  // Default: Strategic Enterprise Project Plan (Radial Mind Map)
  const root = addTopic(null, 'Enterprise Launch\nMaster Plan');

  const disc = addTopic(root, '1. Discovery & Scope', { pal: BRANCH_PALETTE[0] });
  addTopic(disc, 'Stakeholder Interviews', { pal: BRANCH_PALETTE[0], role: 'sub', priority: 2, progress: 100, status: 'Done', owner: 'Alex', start: '2026-12-01', due: '2026-12-08', cost: 2400, effort: 24 });
  addTopic(disc, 'Architecture Spec', { pal: BRANCH_PALETTE[0], role: 'sub', priority: 1, progress: 100, status: 'Done', owner: 'Jordan', start: '2026-12-06', due: '2026-12-14', cost: 3600, effort: 36 });

  const build = addTopic(root, '2. Core Delivery', { pal: BRANCH_PALETTE[1] });
  addTopic(build, 'API & Data Pipeline', { pal: BRANCH_PALETTE[1], role: 'sub', priority: 1, progress: 75, status: 'In Progress', owner: 'Sam', start: '2026-12-10', due: '2026-12-28', cost: 8500, effort: 90 });
  addTopic(build, 'Desktop & Mobile UI', { pal: BRANCH_PALETTE[1], role: 'sub', priority: 1, progress: 50, status: 'In Progress', owner: 'Maya', start: '2026-12-12', due: '2027-01-06', cost: 7200, effort: 80 });

  const sec = addTopic(root, '3. Security & QA', { pal: BRANCH_PALETTE[3] });
  addTopic(sec, 'Pen-Test & Audit', { pal: BRANCH_PALETTE[3], role: 'sub', priority: 1, progress: 25, status: 'Review', owner: 'SecOps', start: '2026-12-20', due: '2027-01-12', cost: 6500, effort: 45 });
  addTopic(sec, 'Load Testing (10k)', { pal: BRANCH_PALETTE[3], role: 'sub', priority: 2, progress: 0, status: 'Todo', owner: 'QA Team', start: '2027-01-04', due: '2027-01-16', cost: 3100, effort: 30 });

  const gtm = addTopic(root, '4. Go-To-Market', { pal: BRANCH_PALETTE[4] });
  addTopic(gtm, 'Docs & Training Kit', { pal: BRANCH_PALETTE[4], role: 'sub', priority: 2, progress: 50, status: 'In Progress', owner: 'Enablement', start: '2026-12-18', due: '2027-01-18', cost: 2800, effort: 35 });
  addTopic(gtm, 'Customer Rollout', { pal: BRANCH_PALETTE[4], role: 'sub', priority: 1, progress: 0, status: 'Todo', owner: 'Launch', start: '2027-01-19', due: '2027-01-25', cost: 4200, effort: 40, milestone: true });

  computeTaskRollups(items);
  layoutMindMap(items, 'radial');
  return { name: 'Enterprise Project Map', items };
}

// ------------------------------------------------------- OPML 2.0 Import / Export
function escXml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportOpml(board) {
  const { children, roots } = buildTopicTree(board.items);
  const seen = new Set();
  const renderNode = (node, indent) => {
    if (seen.has(node.id)) return '';
    seen.add(node.id);
    const mm = node.mm || {};
    const attrs = [`text="${escXml(node.label || 'Topic')}"`];
    if (mm.priority) attrs.push(`priority="P${mm.priority}"`);
    if (mm.progress) attrs.push(`progress="${mm.progress}"`);
    if (mm.status && mm.status !== 'Todo') attrs.push(`status="${escXml(mm.status)}"`);
    if (mm.owner) attrs.push(`owner="${escXml(mm.owner)}"`);
    if (mm.start) attrs.push(`start="${escXml(mm.start)}"`);
    if (mm.due) attrs.push(`due="${escXml(mm.due)}"`);
    if (mm.cost) attrs.push(`cost="${mm.cost}"`);
    if (mm.notes) attrs.push(`_note="${escXml(mm.notes)}"`);
    const kids = children.get(node.id) || [];
    if (!kids.length) return `${indent}<outline ${attrs.join(' ')} />\n`;
    return `${indent}<outline ${attrs.join(' ')}>\n${kids.map((k) => renderNode(k, indent + '  ')).join('')}${indent}</outline>\n`;
  };
  const body = roots.map((r) => renderNode(r, '    ')).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head>\n    <title>${escXml(board.name || 'FlowCraft Mind Map')}</title>\n  </head>\n  <body>\n${body}  </body>\n</opml>\n`;
}

export function parseOpml(xmlText, uid) {
  // Zero-dependency lightweight OPML outline parser (works in both browser & Node tests!)
  const items = [];
  const stack = [];
  const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(xmlText);
  const name = titleMatch ? titleMatch[1].trim() : 'Imported OPML Map';

  const unesc = (s) => String(s || '')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

  const tagRe = /<(\/?)outline\b([^>]*?)(\/?)>/gi;
  let m;
  let branchIdx = 0;
  while ((m = tagRe.exec(xmlText))) {
    const isClose = m[1] === '/';
    const attrStr = m[2] || '';
    const selfClose = m[3] === '/';
    if (isClose) {
      stack.pop();
      continue;
    }
    const getAttr = (k) => {
      const r = new RegExp(`\\b${k}\\s*=\\s*"([^"]*)"`, 'i').exec(attrStr);
      return r ? unesc(r[1]) : '';
    };
    const label = getAttr('text') || getAttr('title') || 'Topic';
    const parentId = stack.length ? stack[stack.length - 1] : null;
    const isCentral = !parentId && items.length === 0;
    const pal = BRANCH_PALETTE[(stack.length === 1 ? branchIdx++ : branchIdx) % BRANCH_PALETTE.length];
    const id = uid();
    const prioRaw = getAttr('priority').replace(/^P/i, '');
    const topic = {
      id,
      type: 'box',
      shape: isCentral ? 'terminator' : 'process',
      x: 0,
      y: 0,
      w: isCentral ? 190 : 160,
      h: isCentral ? 60 : 46,
      label,
      fill: isCentral ? '#3955a3' : pal.fill,
      stroke: isCentral ? '#2b4182' : pal.stroke,
      ink: isCentral ? '#ffffff' : pal.ink,
      mm: {
        parentId,
        role: isCentral ? 'central' : (stack.length === 1 ? 'main' : 'sub'),
        collapsed: false,
        priority: Number(prioRaw) || 0,
        progress: Number(getAttr('progress')) || 0,
        status: getAttr('status') || 'Todo',
        owner: getAttr('owner') || '',
        start: getAttr('start') || '',
        due: getAttr('due') || '',
        cost: Number(getAttr('cost')) || 0,
        effort: Number(getAttr('effort')) || 0,
        tags: [],
        notes: getAttr('_note') || '',
        milestone: false,
      },
    };
    items.push(topic);
    if (parentId) {
      items.push({
        id: uid(),
        type: 'arrow',
        from: parentId,
        fromPort: 'e',
        to: id,
        toPort: 'w',
        line: 'curved',
        color: pal.stroke,
        mmBranch: true,
      });
    }
    if (!selfClose) stack.push(id);
  }
  if (items.length) {
    computeTaskRollups(items);
    layoutMindMap(items, 'radial');
  }
  return { name, items };
}

// ------------------------------------------------------- Markdown Outline Import / Export
export function exportMarkdownOutline(board) {
  const { children, roots } = buildTopicTree(board.items);
  const lines = [`# ${board.name || 'Mind Map'}`, ''];
  const seen = new Set();
  const walk = (node, depth) => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    const mm = node.mm || {};
    const meta = [];
    if (mm.priority) meta.push(`P${mm.priority}`);
    if (mm.status && mm.status !== 'Todo') meta.push(mm.status);
    if (mm.progress) meta.push(`${mm.progress}%`);
    if (mm.owner) meta.push(`@${mm.owner}`);
    if (mm.due) meta.push(`due:${mm.due}`);
    if (mm.cost) meta.push(`$${mm.cost}`);
    const suffix = meta.length ? ` _(${meta.join(' · ')})_` : '';
    lines.push(`${'  '.repeat(depth)}- ${String(node.label || 'Topic').replace(/\n/g, ' ')}${suffix}`);
    for (const k of (children.get(node.id) || [])) walk(k, depth + 1);
  };
  for (const r of roots) walk(r, 0);
  return lines.join('\n') + '\n';
}

export function parseMarkdownOutline(mdText, uid) {
  const lines = String(mdText || '').split(/\r?\n/).filter((l) => l.trim());
  const items = [];
  const stack = []; // [{ depth, id }]
  let title = 'Imported Outline';
  let branchIdx = 0;

  for (const raw of lines) {
    const hMatch = /^#\s+(.+)/.exec(raw.trim());
    if (hMatch && !items.length) {
      title = hMatch[1].trim();
      const id = uid();
      items.push({
        id,
        type: 'box',
        shape: 'terminator',
        x: 0, y: 0, w: 190, h: 60,
        label: title,
        fill: '#3955a3', stroke: '#2b4182', ink: '#ffffff',
        mm: { parentId: null, role: 'central', collapsed: false, priority: 0, progress: 0, status: 'Todo', owner: '', start: '', due: '', cost: 0, effort: 0, tags: [], notes: '', milestone: false },
      });
      stack.push({ depth: -1, id });
      continue;
    }
    const bMatch = /^(\s*)[-*+]\s+(.+)/.exec(raw);
    if (!bMatch) continue;
    const depth = Math.floor(bMatch[1].length / 2);
    const label = bMatch[2].trim();
    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
    const parentId = stack.length ? stack[stack.length - 1].id : null;
    const isCentral = !parentId && items.length === 0;
    const pal = BRANCH_PALETTE[(depth === 0 ? branchIdx++ : branchIdx) % BRANCH_PALETTE.length];
    const id = uid();
    items.push({
      id,
      type: 'box',
      shape: isCentral ? 'terminator' : 'process',
      x: 0, y: 0, w: isCentral ? 190 : 160, h: isCentral ? 60 : 46,
      label,
      fill: isCentral ? '#3955a3' : pal.fill,
      stroke: isCentral ? '#2b4182' : pal.stroke,
      ink: isCentral ? '#ffffff' : pal.ink,
      mm: { parentId, role: isCentral ? 'central' : (depth <= 1 ? 'main' : 'sub'), collapsed: false, priority: 0, progress: 0, status: 'Todo', owner: '', start: '', due: '', cost: 0, effort: 0, tags: [], notes: '', milestone: false },
    });
    if (parentId) {
      items.push({
        id: uid(),
        type: 'arrow',
        from: parentId,
        fromPort: 'e',
        to: id,
        toPort: 'w',
        line: 'curved',
        color: pal.stroke,
        mmBranch: true,
      });
    }
    stack.push({ depth, id });
  }

  if (items.length) {
    computeTaskRollups(items);
    layoutMindMap(items, 'radial');
  }
  return { name: title, items };
}

// ------------------------------------------------------- Interactive HTML5 Map Export
export function exportHtml5Interactive(board) {
  const { children, roots } = buildTopicTree(board.items);
  const seen = new Set();
  const renderLi = (node) => {
    if (seen.has(node.id)) return '';
    seen.add(node.id);
    const mm = node.mm || {};
    const badges = [];
    if (mm.priority) badges.push(`<span class="b p">P${mm.priority}</span>`);
    if (mm.status && mm.status !== 'Todo') badges.push(`<span class="b s">${escXml(mm.status)}</span>`);
    if (mm.progress) badges.push(`<span class="b g">${mm.progress}%</span>`);
    if (mm.owner) badges.push(`<span class="b">@${escXml(mm.owner)}</span>`);
    if (mm.due) badges.push(`<span class="b">${escXml(mm.due)}</span>`);
    if (mm.cost) badges.push(`<span class="b">$${Number(mm.cost).toLocaleString()}</span>`);
    const kids = children.get(node.id) || [];
    const inner = `<span class="lbl">${escXml(node.label || 'Topic')}</span>${badges.join('')}`;
    if (!kids.length) return `<li><div class="leaf">${inner}</div></li>`;
    return `<li><details open><summary>${inner}</summary><ul>${kids.map(renderLi).join('')}</ul></details></li>`;
  };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escXml(board.name || 'FlowCraft Mind Map')}</title>
<style>
  body{font-family:"Segoe UI",system-ui,sans-serif;background:#f3f2f1;color:#201f1e;margin:0;padding:24px}
  .card{max-width:960px;margin:0 auto;background:#fff;border:1px solid #d2d0ce;border-radius:8px;padding:20px 24px;box-shadow:0 4px 16px rgba(0,0,0,.08)}
  header{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:2px solid #3955a3;padding-bottom:12px;margin-bottom:16px}
  h1{margin:0;font-size:20px;color:#3955a3}
  input{padding:6px 10px;border:1px solid #c8c6c4;border-radius:4px;font-size:13px;width:240px}
  ul{list-style:none;padding-left:22px;margin:6px 0}
  summary,.leaf{display:flex;align-items:center;gap:6px;padding:5px 8px;border-radius:4px;cursor:pointer}
  summary:hover,.leaf:hover{background:#e8eef9}
  .lbl{font-weight:600}
  .b{font-size:11px;padding:1px 7px;border-radius:999px;background:#edebe9;color:#323130}
  .b.p{background:#fbe5d6;color:#a4262c}.b.g{background:#e6f4ea;color:#107c10}.b.s{background:#e8eef9;color:#3955a3}
</style>
</head>
<body>
<div class="card">
  <header>
    <h1>${escXml(board.name || 'FlowCraft Mind Map')}</h1>
    <input id="q" type="search" placeholder="Filter topics..." oninput="filter(this.value)"/>
  </header>
  <ul id="tree">${roots.map(renderLi).join('')}</ul>
</div>
<script>
function filter(q){
  q=q.trim().toLowerCase();
  for(const li of document.querySelectorAll('#tree li')){
    li.style.display=!q||li.textContent.toLowerCase().includes(q)?'':'none';
  }
}
</script>
</body>
</html>`;
}
