// FlowCraft Boolean Logic & Interactive Flow Simulation Engine (Zero-dependency ES module)
// Supports:
// - 1-Click YES / NO Decision Branching (spawns labeled YES & NO branches from any node)
// - Interactive Step-by-Step Flow Simulator (walks Start -> Decisions -> Outcomes, tracks trail)
// - Boolean Gate Evaluation (AND, OR, NOT, XOR)
// - 3 Real-World Logic Templates: Web Traffic Funnel, Server Request Logic, Project Go/No-Go Planner

export function evalBooleanGate(gate, inputs = []) {
  const vals = inputs.map(Boolean);
  switch (String(gate || 'AND').toUpperCase()) {
    case 'AND': return vals.length > 0 && vals.every(Boolean);
    case 'OR': return vals.some(Boolean);
    case 'NOT': return !vals[0];
    case 'XOR': return vals.filter(Boolean).length % 2 === 1;
    case 'NAND': return !(vals.length > 0 && vals.every(Boolean));
    case 'NOR': return !vals.some(Boolean);
    default: return vals.every(Boolean);
  }
}

export function addYesNoBranch(items, sourceId, uid) {
  const byId = new Map((items || []).map((i) => [i.id, i]));
  const src = byId.get(sourceId);
  if (!src) return null;

  const created = [];
  let decision = src;

  // If the selected shape isn't already a decision diamond, spawn one below/right of it
  if (src.shape !== 'decision') {
    decision = {
      id: uid(),
      type: 'box',
      shape: 'decision',
      x: Math.round(src.x + ((src.w || 160) - 150) / 2),
      y: Math.round(src.y + (src.h || 64) + 74),
      w: 150,
      h: 92,
      label: 'Condition?',
      fill: '#fff2cc',
      stroke: '#bf9000',
      ink: '#3b2f05',
      data: { Logic: 'YES / NO' },
    };
    created.push(decision);
    created.push({
      id: uid(),
      type: 'arrow',
      from: src.id,
      fromPort: 's',
      to: decision.id,
      toPort: 'n',
      line: 'orthogonal',
      color: '#2f5597',
    });
  }

  const yesBox = {
    id: uid(),
    type: 'box',
    shape: 'process',
    x: Math.round(decision.x + (decision.w || 150) + 92),
    y: Math.round(decision.y + ((decision.h || 92) - 58) / 2),
    w: 162,
    h: 58,
    label: 'YES Action',
    fill: '#e6f4ea',
    stroke: '#107c10',
    ink: '#143d18',
    data: { Branch: 'YES' },
  };
  const noBox = {
    id: uid(),
    type: 'box',
    shape: 'process',
    x: Math.round(decision.x + ((decision.w || 150) - 162) / 2),
    y: Math.round(decision.y + (decision.h || 92) + 76),
    w: 162,
    h: 58,
    label: 'NO Action',
    fill: '#fce8e6',
    stroke: '#c53929',
    ink: '#4a1410',
    data: { Branch: 'NO' },
  };
  const yesArrow = {
    id: uid(),
    type: 'arrow',
    from: decision.id,
    fromPort: 'e',
    to: yesBox.id,
    toPort: 'w',
    line: 'orthogonal',
    label: 'YES',
    color: '#107c10',
  };
  const noArrow = {
    id: uid(),
    type: 'arrow',
    from: decision.id,
    fromPort: 's',
    to: noBox.id,
    toPort: 'n',
    line: 'orthogonal',
    label: 'NO',
    color: '#c53929',
  };
  created.push(yesBox, noBox, yesArrow, noArrow);
  return { decisionId: decision.id, yesId: yesBox.id, noId: noBox.id, items: created };
}

export function findEntryNode(items) {
  const boxes = (items || []).filter((i) => i.type === 'box' && !i.container && !i.material);
  if (!boxes.length) return null;
  const incoming = new Set((items || []).filter((i) => i.type === 'arrow' && i.to).map((i) => i.to));
  const term = boxes.find((b) => b.shape === 'terminator' && !incoming.has(b.id));
  if (term) return term;
  const root = boxes.find((b) => !incoming.has(b.id));
  return root || boxes[0];
}

export function getOutgoingChoices(items, nodeId) {
  const byId = new Map((items || []).map((i) => [i.id, i]));
  const arrows = (items || []).filter((i) => i.type === 'arrow' && i.from === nodeId && i.to && byId.has(i.to));
  return arrows.map((a, idx) => {
    const target = byId.get(a.to);
    const raw = (a.label || '').trim();
    const upper = raw.toUpperCase();
    const kind = upper === 'YES' || upper === 'TRUE' || upper === 'PASS' || upper === 'OK'
      ? 'yes'
      : upper === 'NO' || upper === 'FALSE' || upper === 'FAIL' || upper === 'DENY'
        ? 'no'
        : 'next';
    return {
      arrowId: a.id,
      toId: a.to,
      label: raw || (arrows.length === 1 ? 'Next' : `Path ${idx + 1}`),
      targetLabel: (target?.label || target?.text || 'Step').replace(/\n/g, ' '),
      kind,
    };
  });
}

export function makeLogicTemplate(kind, uid) {
  const items = [];
  const box = (shape, x, y, w, h, label, style, data) => {
    const id = uid();
    items.push({ id, type: 'box', shape, x, y, w, h, label, ...style, ...(data ? { data } : {}) });
    return id;
  };
  const link = (from, fromPort, to, toPort, label = '', color = '#2f5597') => {
    items.push({ id: uid(), type: 'arrow', from, fromPort, to, toPort, line: 'orthogonal', label, color });
  };

  const BLUE = { fill: '#e8eef9', stroke: '#3955a3', ink: '#1b2b52' };
  const AMBER = { fill: '#fff2cc', stroke: '#bf9000', ink: '#3b2f05' };
  const GREEN = { fill: '#e6f4ea', stroke: '#107c10', ink: '#143d18' };
  const RED = { fill: '#fce8e6', stroke: '#c53929', ink: '#4a1410' };
  const PURPLE = { fill: '#f3e8fd', stroke: '#7719aa', ink: '#310b47' };

  if (kind === 'traffic') {
    const start = box('terminator', 80, 60, 175, 56, 'Web Visitor\nArrives', BLUE, { Traffic: '10,000 / wk' });
    const d1 = box('decision', 92, 170, 152, 92, 'Organic or\nAd Click?', AMBER, { Split: '62% / 38%' });
    const seo = box('process', 340, 186, 170, 60, 'SEO Content\nLanding Page', GREEN, { Bounce: '28%' });
    const ad = box('process', 82, 322, 170, 60, 'Campaign\nPromo Page', PURPLE, { CPC: '$1.40' });
    const d2 = box('decision', 350, 306, 152, 92, 'Signed Up or\nAdded Cart?', AMBER, { Conv: '14%' });
    const win = box('terminator', 600, 324, 170, 56, 'Convert &\nOnboard User', GREEN, { Value: '$49/mo' });
    const ret = box('process', 340, 462, 172, 60, 'Retargeting &\nEmail Follow-up', RED, { Recovery: '6%' });

    link(start, 's', d1, 'n', '', '#3955a3');
    link(d1, 'e', seo, 'w', 'YES (SEO)', '#107c10');
    link(d1, 's', ad, 'n', 'NO (Paid)', '#7719aa');
    link(seo, 's', d2, 'n', '', '#3955a3');
    link(ad, 'e', d2, 'w', '', '#3955a3');
    link(d2, 'e', win, 'w', 'YES', '#107c10');
    link(d2, 's', ret, 'n', 'NO', '#c53929');
    return { name: 'Web Traffic Funnel', items };
  }

  if (kind === 'planner') {
    const start = box('terminator', 90, 60, 175, 56, 'New Initiative\nProposal', BLUE, { Stage: 'Intake' });
    const d1 = box('decision', 102, 170, 152, 92, 'Strategic\nFit?', AMBER, { Gate: '1 of 3' });
    const no1 = box('terminator', 350, 188, 165, 56, 'Archive /\nPark Idea', RED, { Outcome: 'No-Go' });
    const d2 = box('decision', 102, 320, 152, 92, 'Budget &\nTeam Ready?', AMBER, { Gate: '2 of 3' });
    const defer = box('process', 350, 336, 165, 60, 'Defer to\nNext Quarter', PURPLE, { Queue: 'Backlog' });
    const d3 = box('decision', 102, 470, 152, 92, 'Risk Level\nAcceptable?', AMBER, { Gate: '3 of 3' });
    const mit = box('process', 350, 486, 165, 60, 'Run Pilot &\nMitigate Risk', AMBER, { Scope: '2 Weeks' });
    const go = box('terminator', 90, 622, 175, 56, 'APPROVED\nLaunch Project', GREEN, { Outcome: 'GO' });

    link(start, 's', d1, 'n', '', '#3955a3');
    link(d1, 'e', no1, 'w', 'NO', '#c53929');
    link(d1, 's', d2, 'n', 'YES', '#107c10');
    link(d2, 'e', defer, 'w', 'NO', '#c53929');
    link(d2, 's', d3, 'n', 'YES', '#107c10');
    link(d3, 'e', mit, 'w', 'NO', '#c53929');
    link(d3, 's', go, 'n', 'YES', '#107c10');
    return { name: 'Project Go / No-Go Planner', items };
  }

  // Default: Computer / Server Request Logic
  const start = box('terminator', 80, 60, 175, 56, 'HTTP Request\nReceived', BLUE, { Endpoint: '/api/data' });
  const d1 = box('decision', 92, 168, 152, 92, 'Rate Limit\nOK?', AMBER, { Limit: '100 req/m' });
  const e429 = box('terminator', 344, 186, 162, 56, 'Return 429\nToo Many Req', RED, { Status: '429' });
  const d2 = box('decision', 92, 316, 152, 92, 'Auth Token\nValid?', AMBER, { Auth: 'JWT' });
  const e401 = box('terminator', 344, 334, 162, 56, 'Return 401\nUnauthorized', RED, { Status: '401' });
  const d3 = box('decision', 92, 464, 152, 92, 'Redis Cache\nHit?', AMBER, { TTL: '60s' });
  const fast = box('terminator', 344, 482, 162, 56, 'Return 200\nCached JSON', GREEN, { Latency: '4 ms' });
  const db = box('database', 96, 614, 144, 72, 'Query SQL &\nUpdate Cache', BLUE, { Latency: '38 ms' });
  const ok = box('terminator', 344, 622, 162, 56, 'Return 200\nFresh JSON', GREEN, { Status: '200 OK' });

  link(start, 's', d1, 'n', '', '#3955a3');
  link(d1, 'e', e429, 'w', 'NO', '#c53929');
  link(d1, 's', d2, 'n', 'YES', '#107c10');
  link(d2, 'e', e401, 'w', 'NO', '#c53929');
  link(d2, 's', d3, 'n', 'YES', '#107c10');
  link(d3, 'e', fast, 'w', 'YES', '#107c10');
  link(d3, 's', db, 'n', 'NO', '#c53929');
  link(db, 'e', ok, 'w', '', '#107c10');
  return { name: 'Server Request Logic', items };
}
