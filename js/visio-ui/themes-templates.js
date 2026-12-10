// FlowCraft Visio Studio: Themes, Templates, Auto-Layout & Process Validator

export const VISIO_THEMES = [
  {
    id: 'visio-blue',
    name: 'Visio Classic Blue',
    accent: '#3955a3',
    fills: ['#d9e2f3', '#b4c6e7', '#8eaadb', '#edf2fa', '#fff2cc'],
    stroke: '#2f5597',
    ink: '#1f2d4a',
    link: '#2f5597',
  },
  {
    id: 'fabric',
    name: 'Modern Fabric',
    accent: '#0078d4',
    fills: ['#eff6fc', '#deecf9', '#c7e0f4', '#e8f5e9', '#fff4ce'],
    stroke: '#0078d4',
    ink: '#201f1e',
    link: '#0078d4',
  },
  {
    id: 'emerald',
    name: 'Fresh Emerald',
    accent: '#107c10',
    fills: ['#e8f5e9', '#c8e6c9', '#dcedc8', '#e0f2f1', '#fff9c4'],
    stroke: '#107c10',
    ink: '#1b3a1b',
    link: '#107c10',
  },
  {
    id: 'warm',
    name: 'Warm Executive',
    accent: '#c55a11',
    fills: ['#fbe5d6', '#f8cbad', '#fff2cc', '#fde9d9', '#ededed'],
    stroke: '#c55a11',
    ink: '#3d1c00',
    link: '#843c0c',
  },
  {
    id: 'blueprint',
    name: 'Blueprint Outline',
    accent: '#005a9e',
    fills: ['transparent', 'transparent', 'transparent', 'transparent', 'transparent'],
    stroke: '#0078d4',
    ink: '#004578',
    link: '#0078d4',
  },
  {
    id: 'mono',
    name: 'Print Monochrome',
    accent: '#323130',
    fills: ['#ffffff', '#f3f2f1', '#edebe9', '#ffffff', '#faf9f8'],
    stroke: '#201f1e',
    ink: '#201f1e',
    link: '#323130',
  },
];

export const PAGE_SIZES = {
  letter: { name: 'Letter (8.5 × 11 in)', w: 1056, h: 816 },
  a4: { name: 'A4 (210 × 297 mm)', w: 1123, h: 794 },
  tabloid: { name: 'Tabloid (11 × 17 in)', w: 1632, h: 1056 },
  widescreen: { name: 'Widescreen (16:9)', w: 1280, h: 720 },
  infinite: { name: 'Infinite Canvas', w: 0, h: 0 },
};

export const TEMPLATE_CATALOG = [
  { id: 'concept', name: 'Concept Map', cat: 'Concepts & Strategy', desc: 'Central concept linked to drivers, insights & open questions', kind: 'visio' },
  { id: 'crm', name: 'CRM Sales Pipeline', cat: 'Business & CRM', desc: 'Lead intake, qualification gate, demo, proposal & closed won', kind: 'visio' },
  { id: 'callcenter', name: 'Call Center & Support', cat: 'Business & CRM', desc: 'Inbound phones, IVR menu, voicemails/mailboxes & Tier 1/2 queues', kind: 'visio' },
  { id: 'company', name: 'Company Hierarchy', cat: 'Business & CRM', desc: 'Executive C-Suite, VPs, Directors & department headcount', kind: 'visio' },
  { id: 'swot', name: 'SWOT Strategy Matrix', cat: 'Concepts & Strategy', desc: '4-quadrant Strengths, Weaknesses, Opportunities & Threats', kind: 'visio' },
  { id: 'journey', name: 'Customer Journey', cat: 'Business & CRM', desc: '5-stage Awareness -> Advocacy funnel with conversion metrics', kind: 'visio' },
  { id: 'cloud', name: 'Cloud Microservices', cat: 'IT & Architecture', desc: 'CDN, API Gateway, Pods, Msg Queue, SQL & Security Shield', kind: 'visio' },
  { id: 'er', name: 'Database Schema (ER)', cat: 'IT & Architecture', desc: 'Accounts, Contacts, Deals & Invoices with 1:N relations', kind: 'visio' },
  { id: 'floorplan', name: 'Office Floorplan', cat: 'Concepts & Strategy', desc: 'Reception, Conference, Dev Bullpen, Server Room & doors', kind: 'visio' },
  { id: 'flowchart', name: 'Basic Flowchart', cat: 'Process & Visio', desc: 'Start, approval decision loop, subprocess & completion', kind: 'visio' },
  { id: 'swimlane', name: 'Cross-Functional Swimlanes', cat: 'Process & Visio', desc: 'Customer, Operations & Engineering handoff lanes', kind: 'visio' },
  { id: 'network', name: 'Network Topology', cat: 'IT & Architecture', desc: 'ISP, Firewall, Core Switch, Servers, AI Node & SQL', kind: 'visio' },
  { id: 'orgchart', name: 'Organization Chart', cat: 'Business & CRM', desc: 'Clean compact executive & engineering org chart', kind: 'visio' },
  { id: 'uml', name: 'UML Architecture', cat: 'IT & Architecture', desc: 'Actor, Controller class, Router component & Store', kind: 'visio' },
  { id: 'project', name: 'Enterprise Project Map', cat: 'Mind Maps', desc: 'Radial MindManager plan with tasks, costs, dates & roll-ups', kind: 'mindmap' },
  { id: 'roadmap', name: 'Product Roadmap', cat: 'Mind Maps', desc: 'Quarterly right-tree roadmap synced to Kanban & Gantt', kind: 'mindmap' },
  { id: 'fishbone', name: 'Fishbone Root Cause', cat: 'Mind Maps', desc: 'Ishikawa People / Process / Tech / Data analysis', kind: 'mindmap' },
  { id: 'traffic', name: 'Web Traffic Funnel', cat: 'Boolean Logic', desc: 'SEO vs Paid split with interactive YES/NO conversion sim', kind: 'logic' },
  { id: 'server', name: 'Server Request Logic', cat: 'Boolean Logic', desc: 'Rate Limit -> Auth -> Cache Hit YES/NO simulator', kind: 'logic' },
  { id: 'planner', name: 'Project Go / No-Go', cat: 'Boolean Logic', desc: '3-gate Strategic Fit, Budget & Risk decision planner', kind: 'logic' },
  { id: 'formula', name: 'Formula & Boolean Lab', cat: 'Boolean Logic', desc: 'Live A/B interactive +/- inputs with A+B, AxB, A/B & IF', kind: 'formula' },
];

export function makeTemplateItems(templateId, uid) {
  const id = () => uid();

  if (templateId === 'concept') {
    const core = id(), d1 = id(), d2 = id(), d3 = id(), d4 = id(), n1 = id(), n2 = id();
    return {
      name: 'Concept Map',
      items: [
        { id: core, type: 'box', shape: 'terminator', x: 370, y: 230, w: 200, h: 68, label: 'Core Concept\n(Central Idea)', fill: '#3955a3', stroke: '#2b4182', ink: '#ffffff', data: { Domain: 'Strategy' } },
        { id: d1, type: 'box', shape: 'process', x: 80, y: 70, w: 185, h: 64, label: 'Problem / Driver\nWhy it matters', fill: '#fbe5d6', stroke: '#c55a11', ink: '#3d1c00' },
        { id: d2, type: 'box', shape: 'process', x: 670, y: 70, w: 185, h: 64, label: 'Key Capabilities\nWhat it unlocks', fill: '#e8f5e9', stroke: '#107c10', ink: '#143d18' },
        { id: d3, type: 'box', shape: 'process', x: 80, y: 390, w: 185, h: 64, label: 'Evidence & Data\nMetrics / Proof', fill: '#deecf9', stroke: '#0078d4', ink: '#062640' },
        { id: d4, type: 'box', shape: 'thoughtBubble', x: 660, y: 375, w: 205, h: 100, label: 'Open Questions\nNext experiments?', fill: '#fff2cc', stroke: '#bf9000', ink: '#3b2f05' },
        { id: n1, type: 'box', shape: 'callout', x: 380, y: 60, w: 180, h: 68, label: 'Target Audience\nWho benefits most', fill: '#f3e8fd', stroke: '#7719aa', ink: '#310b47' },
        { id: n2, type: 'box', shape: 'document', x: 380, y: 400, w: 180, h: 72, label: 'Decision Brief\nSummary & Next Step', fill: '#edf2fa', stroke: '#2f5597', ink: '#1f2d4a' },
        { id: id(), type: 'arrow', from: d1, fromPort: 'e', to: core, toPort: 'w', line: 'curved', label: 'motivates', color: '#c55a11' },
        { id: id(), type: 'arrow', from: core, fromPort: 'e', to: d2, toPort: 'w', line: 'curved', label: 'enables', color: '#107c10' },
        { id: id(), type: 'arrow', from: d3, fromPort: 'e', to: core, toPort: 'w', line: 'curved', label: 'validates', color: '#0078d4' },
        { id: id(), type: 'arrow', from: core, fromPort: 'e', to: d4, toPort: 'w', line: 'curved', label: 'raises', color: '#bf9000' },
        { id: id(), type: 'arrow', from: n1, fromPort: 's', to: core, toPort: 'n', line: 'orthogonal', label: 'shapes', color: '#7719aa' },
        { id: id(), type: 'arrow', from: core, fromPort: 's', to: n2, toPort: 'n', line: 'orthogonal', label: 'produces', color: '#2f5597' },
      ],
    };
  }

  if (templateId === 'crm') {
    const l1 = id(), d1 = id(), s2 = id(), s3 = id(), d2 = id(), won = id(), nur = id(), lost = id();
    return {
      name: 'CRM Sales Pipeline',
      items: [
        { id: l1, type: 'box', shape: 'terminator', x: 60, y: 170, w: 165, h: 58, label: 'Inbound / Outbound\nLead Capture', fill: '#d9e2f3', stroke: '#2f5597', ink: '#1f2d4a', data: { Leads: '240 / mo' } },
        { id: d1, type: 'box', shape: 'decision', x: 280, y: 152, w: 150, h: 94, label: 'Qualified\n(BANT)?', fill: '#fff2cc', stroke: '#bf9000', ink: '#3b2f05', data: { Rate: '42%' } },
        { id: nur, type: 'box', shape: 'process', x: 272, y: 320, w: 166, h: 60, label: 'Marketing Nurture\nDrip Sequence', fill: '#f3e8fd', stroke: '#7719aa', ink: '#310b47', data: { Stage: 'Nurture' } },
        { id: s2, type: 'box', shape: 'process', x: 495, y: 166, w: 165, h: 66, label: 'Discovery Call\n& Live Demo', fill: '#deecf9', stroke: '#0078d4', ink: '#062640', data: { Owner: 'AE Team' } },
        { id: s3, type: 'box', shape: 'document', x: 715, y: 162, w: 165, h: 74, label: 'Proposal &\nQuote Sent', fill: '#edf2fa', stroke: '#2f5597', ink: '#1f2d4a', data: { AvgDeal: '$18,500' } },
        { id: d2, type: 'box', shape: 'decision', x: 722, y: 304, w: 150, h: 94, label: 'Contract\nSigned?', fill: '#fff2cc', stroke: '#bf9000', ink: '#3b2f05', data: { WinRate: '34%' } },
        { id: won, type: 'box', shape: 'terminator', x: 940, y: 322, w: 165, h: 58, label: 'Closed Won\n-> Onboarding', fill: '#e6f4ea', stroke: '#107c10', ink: '#143d18', data: { Status: 'Won' } },
        { id: lost, type: 'box', shape: 'terminator', x: 500, y: 322, w: 160, h: 58, label: 'Closed Lost\nLog Reason', fill: '#fce8e6', stroke: '#c53929', ink: '#4a1410', data: { Status: 'Lost' } },
        { id: id(), type: 'arrow', from: l1, fromPort: 'e', to: d1, toPort: 'w', line: 'orthogonal', color: '#2f5597' },
        { id: id(), type: 'arrow', from: d1, fromPort: 's', to: nur, toPort: 'n', line: 'orthogonal', label: 'NO', color: '#7719aa' },
        { id: id(), type: 'arrow', from: d1, fromPort: 'e', to: s2, toPort: 'w', line: 'orthogonal', label: 'YES', color: '#107c10' },
        { id: id(), type: 'arrow', from: s2, fromPort: 'e', to: s3, toPort: 'w', line: 'orthogonal', color: '#0078d4' },
        { id: id(), type: 'arrow', from: s3, fromPort: 's', to: d2, toPort: 'n', line: 'orthogonal', color: '#2f5597' },
        { id: id(), type: 'arrow', from: d2, fromPort: 'e', to: won, toPort: 'w', line: 'orthogonal', label: 'YES', color: '#107c10' },
        { id: id(), type: 'arrow', from: d2, fromPort: 'w', to: lost, toPort: 'e', line: 'orthogonal', label: 'NO', color: '#c53929' },
      ],
    };
  }

  if (templateId === 'callcenter') {
    const call = id(), hrs = id(), vm = id(), ivr = id(), qSales = id(), t1 = id(), bill = id(), res = id(), t2 = id(), done = id();
    return {
      name: 'Call Center & Support',
      items: [
        { id: call, type: 'box', shape: 'terminator', x: 60, y: 170, w: 175, h: 58, label: 'Inbound Phone /\nEmail / Chat', fill: '#d9e2f3', stroke: '#2f5597', ink: '#1f2d4a', data: { Volume: '420 / day' } },
        { id: hrs, type: 'box', shape: 'decision', x: 285, y: 152, w: 150, h: 94, label: 'Business\nHours?', fill: '#fff2cc', stroke: '#bf9000', ink: '#3b2f05', data: { Hours: '8am–6pm' } },
        { id: vm, type: 'box', shape: 'queue', x: 275, y: 315, w: 172, h: 64, label: 'After-Hours Voicemail\n& Support Mailbox', fill: '#f3e8fd', stroke: '#7719aa', ink: '#310b47', data: { Box: 'support@' } },
        { id: ivr, type: 'box', shape: 'process', x: 495, y: 166, w: 170, h: 66, label: 'IVR Auto-Attendant\n1:Sales · 2:Supp · 3:Bill', fill: '#deecf9', stroke: '#0078d4', ink: '#062640', data: { Hold: '< 45s' } },
        { id: qSales, type: 'box', shape: 'queue', x: 730, y: 48, w: 170, h: 62, label: 'Sales Ring Group\n& Callback Queue', fill: '#e6f4ea', stroke: '#107c10', ink: '#143d18', data: { Ext: '100' } },
        { id: t1, type: 'box', shape: 'workstation', x: 730, y: 160, w: 170, h: 78, label: 'Tier 1 Support Desk\nLive Agent', fill: '#edf2fa', stroke: '#2f5597', ink: '#1f2d4a', data: { FCR: '78%' } },
        { id: bill, type: 'box', shape: 'queue', x: 730, y: 292, w: 170, h: 62, label: 'Billing Mailbox\n& Account Queue', fill: '#fbe5d6', stroke: '#c55a11', ink: '#3d1c00', data: { Box: 'billing@' } },
        { id: res, type: 'box', shape: 'decision', x: 960, y: 152, w: 150, h: 94, label: 'Resolved on\nTier 1?', fill: '#fff2cc', stroke: '#bf9000', ink: '#3b2f05', data: { SLA: '< 15m' } },
        { id: done, type: 'box', shape: 'terminator', x: 1170, y: 170, w: 170, h: 58, label: 'Close Ticket &\nCSAT Survey', fill: '#e6f4ea', stroke: '#107c10', ink: '#143d18', data: { CSAT: '94%' } },
        { id: t2, type: 'box', shape: 'process', x: 950, y: 312, w: 172, h: 64, label: 'Escalate Tier 2\nEngineering Queue', fill: '#fce8e6', stroke: '#c53929', ink: '#4a1410', data: { Priority: 'P1/P2' } },
        { id: id(), type: 'arrow', from: call, fromPort: 'e', to: hrs, toPort: 'w', line: 'orthogonal', color: '#2f5597' },
        { id: id(), type: 'arrow', from: hrs, fromPort: 's', to: vm, toPort: 'n', line: 'orthogonal', label: 'NO', color: '#7719aa' },
        { id: id(), type: 'arrow', from: hrs, fromPort: 'e', to: ivr, toPort: 'w', line: 'orthogonal', label: 'YES', color: '#107c10' },
        { id: id(), type: 'arrow', from: ivr, fromPort: 'n', to: qSales, toPort: 'w', line: 'orthogonal', label: '1: Sales', color: '#107c10' },
        { id: id(), type: 'arrow', from: ivr, fromPort: 'e', to: t1, toPort: 'w', line: 'orthogonal', label: '2: Support', color: '#2f5597' },
        { id: id(), type: 'arrow', from: ivr, fromPort: 's', to: bill, toPort: 'w', line: 'orthogonal', label: '3: Billing', color: '#c55a11' },
        { id: id(), type: 'arrow', from: t1, fromPort: 'e', to: res, toPort: 'w', line: 'orthogonal', color: '#2f5597' },
        { id: id(), type: 'arrow', from: res, fromPort: 'e', to: done, toPort: 'w', line: 'orthogonal', label: 'YES', color: '#107c10' },
        { id: id(), type: 'arrow', from: res, fromPort: 's', to: t2, toPort: 'n', line: 'orthogonal', label: 'NO', color: '#c53929' },
      ],
    };
  }

  if (templateId === 'company') {
    const ceo = id(), cto = id(), vps = id(), vpo = id(), cfo = id();
    const eng = id(), qa = id(), ent = id(), cs = id(), fin = id();
    return {
      name: 'Company Hierarchy',
      items: [
        { id: ceo, type: 'box', shape: 'orgRole', x: 455, y: 40, w: 200, h: 72, label: 'Chief Executive Officer\nExecutive Office', fill: '#3955a3', stroke: '#2b4182', ink: '#ffffff', data: { Headcount: '142', Role: 'CEO' } },
        { id: cto, type: 'box', shape: 'orgRole', x: 90, y: 185, w: 185, h: 70, label: 'CTO\nTechnology & R&D', fill: '#deecf9', stroke: '#0078d4', ink: '#062640', data: { Team: '58' } },
        { id: vps, type: 'box', shape: 'orgRole', x: 335, y: 185, w: 185, h: 70, label: 'VP Sales & CRM\nRevenue', fill: '#e6f4ea', stroke: '#107c10', ink: '#143d18', data: { Team: '34' } },
        { id: vpo, type: 'box', shape: 'orgRole', x: 580, y: 185, w: 185, h: 70, label: 'VP Operations\nDelivery & IT', fill: '#fff2cc', stroke: '#bf9000', ink: '#3b2f05', data: { Team: '32' } },
        { id: cfo, type: 'box', shape: 'orgRole', x: 825, y: 185, w: 185, h: 70, label: 'CFO\nFinance & Legal', fill: '#f3e8fd', stroke: '#7719aa', ink: '#310b47', data: { Team: '18' } },
        { id: eng, type: 'box', shape: 'orgRole', x: 40, y: 335, w: 150, h: 64, label: 'Core Engineering', fill: '#edf2fa', stroke: '#0078d4' },
        { id: qa, type: 'box', shape: 'orgRole', x: 210, y: 335, w: 150, h: 64, label: 'QA & Security', fill: '#edf2fa', stroke: '#0078d4' },
        { id: ent, type: 'box', shape: 'orgRole', x: 380, y: 335, w: 150, h: 64, label: 'Enterprise Sales', fill: '#e6f4ea', stroke: '#107c10' },
        { id: cs, type: 'box', shape: 'orgRole', x: 595, y: 335, w: 155, h: 64, label: 'Customer Success', fill: '#fff9e6', stroke: '#bf9000' },
        { id: fin, type: 'box', shape: 'orgRole', x: 840, y: 335, w: 155, h: 64, label: 'Accounting & FP&A', fill: '#f3e8fd', stroke: '#7719aa' },
        { id: id(), type: 'arrow', from: ceo, fromPort: 's', to: cto, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#2f5597' },
        { id: id(), type: 'arrow', from: ceo, fromPort: 's', to: vps, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#2f5597' },
        { id: id(), type: 'arrow', from: ceo, fromPort: 's', to: vpo, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#2f5597' },
        { id: id(), type: 'arrow', from: ceo, fromPort: 's', to: cfo, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#2f5597' },
        { id: id(), type: 'arrow', from: cto, fromPort: 's', to: eng, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#0078d4' },
        { id: id(), type: 'arrow', from: cto, fromPort: 's', to: qa, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#0078d4' },
        { id: id(), type: 'arrow', from: vps, fromPort: 's', to: ent, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#107c10' },
        { id: id(), type: 'arrow', from: vpo, fromPort: 's', to: cs, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#bf9000' },
        { id: id(), type: 'arrow', from: cfo, fromPort: 's', to: fin, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#7719aa' },
      ],
    };
  }

  if (templateId === 'swot') {
    const s = id(), w = id(), o = id(), t = id();
    return {
      name: 'SWOT Strategy Matrix',
      items: [
        { id: s, type: 'box', shape: 'process', container: true, x: 80, y: 70, w: 390, h: 240, label: 'Strengths (Internal +)', fill: '#e6f4ea', stroke: '#107c10', ink: '#143d18' },
        { id: w, type: 'box', shape: 'process', container: true, x: 495, y: 70, w: 390, h: 240, label: 'Weaknesses (Internal −)', fill: '#fce8e6', stroke: '#c53929', ink: '#4a1410' },
        { id: o, type: 'box', shape: 'process', container: true, x: 80, y: 340, w: 390, h: 240, label: 'Opportunities (External +)', fill: '#deecf9', stroke: '#0078d4', ink: '#062640' },
        { id: t, type: 'box', shape: 'process', container: true, x: 495, y: 340, w: 390, h: 240, label: 'Threats (External −)', fill: '#fff2cc', stroke: '#bf9000', ink: '#3b2f05' },
        { id: id(), type: 'box', shape: 'process', x: 105, y: 108, w: 340, h: 56, label: 'Fast local-first engine, zero dependencies', fill: '#ffffff', stroke: '#107c10' },
        { id: id(), type: 'box', shape: 'process', x: 105, y: 180, w: 340, h: 56, label: 'Deep Visio + MindManager + AI integration', fill: '#ffffff', stroke: '#107c10' },
        { id: id(), type: 'box', shape: 'process', x: 520, y: 108, w: 340, h: 56, label: 'Needs team sync & cloud backup onboarding', fill: '#ffffff', stroke: '#c53929' },
        { id: id(), type: 'box', shape: 'process', x: 105, y: 378, w: 340, h: 56, label: 'Cross-app Craft suite adoption & templates', fill: '#ffffff', stroke: '#0078d4' },
        { id: id(), type: 'box', shape: 'process', x: 520, y: 378, w: 340, h: 56, label: 'Incumbent SaaS lock-in & pricing', fill: '#ffffff', stroke: '#bf9000' },
      ],
    };
  }

  if (templateId === 'journey') {
    const c1 = id(), c2 = id(), c3 = id(), c4 = id(), c5 = id();
    return {
      name: 'Customer Journey Map',
      items: [
        { id: c1, type: 'box', shape: 'chevron', x: 60, y: 140, w: 175, h: 72, label: '1. Awareness\nSearch / Social', fill: '#deecf9', stroke: '#0078d4', data: { Reach: '50k' } },
        { id: c2, type: 'box', shape: 'chevron', x: 255, y: 140, w: 175, h: 72, label: '2. Consideration\nDemo / Docs', fill: '#d9e2f3', stroke: '#2f5597', data: { CTR: '18%' } },
        { id: c3, type: 'box', shape: 'chevron', x: 450, y: 140, w: 175, h: 72, label: '3. Purchase\nCheckout / PO', fill: '#fff2cc', stroke: '#bf9000', data: { Conv: '6.4%' } },
        { id: c4, type: 'box', shape: 'chevron', x: 645, y: 140, w: 175, h: 72, label: '4. Onboarding\nFirst Success', fill: '#e6f4ea', stroke: '#107c10', data: { Active: '82%' } },
        { id: c5, type: 'box', shape: 'chevron', x: 840, y: 140, w: 175, h: 72, label: '5. Advocacy\nReferrals', fill: '#f3e8fd', stroke: '#7719aa', data: { NPS: '+64' } },
        { id: id(), type: 'arrow', from: c1, fromPort: 'e', to: c2, toPort: 'w', line: 'straight', color: '#2f5597' },
        { id: id(), type: 'arrow', from: c2, fromPort: 'e', to: c3, toPort: 'w', line: 'straight', color: '#2f5597' },
        { id: id(), type: 'arrow', from: c3, fromPort: 'e', to: c4, toPort: 'w', line: 'straight', color: '#107c10' },
        { id: id(), type: 'arrow', from: c4, fromPort: 'e', to: c5, toPort: 'w', line: 'straight', color: '#7719aa' },
      ],
    };
  }

  if (templateId === 'cloud') {
    const cdn = id(), gw = id(), sh = id(), p1 = id(), p2 = id(), q = id(), db = id();
    return {
      name: 'Cloud Microservices',
      items: [
        { id: cdn, type: 'box', shape: 'cloud', x: 60, y: 170, w: 155, h: 80, label: 'Edge CDN\nTLS 1.3', fill: '#deecf9', stroke: '#0078d4' },
        { id: gw, type: 'box', shape: 'apiGateway', x: 270, y: 172, w: 155, h: 76, label: 'API Gateway\nRate Limit', fill: '#d9e2f3', stroke: '#2f5597' },
        { id: sh, type: 'box', shape: 'shield', x: 282, y: 40, w: 130, h: 82, label: 'Auth / WAF\nZero Trust', fill: '#fbe5d6', stroke: '#c55a11' },
        { id: p1, type: 'box', shape: 'pod', x: 490, y: 90, w: 155, h: 74, label: 'Core API Pod\nAuto-Scale', fill: '#e6f4ea', stroke: '#107c10' },
        { id: p2, type: 'box', shape: 'pod', x: 490, y: 245, w: 155, h: 74, label: 'Worker Pod\nAsync Jobs', fill: '#e6f4ea', stroke: '#107c10' },
        { id: q, type: 'box', shape: 'queue', x: 705, y: 250, w: 155, h: 64, label: 'Event Queue\nPub / Sub', fill: '#f3e8fd', stroke: '#7719aa' },
        { id: db, type: 'box', shape: 'database', x: 715, y: 80, w: 140, h: 88, label: 'Primary SQL\nReplicated', fill: '#fff2cc', stroke: '#bf9000' },
        { id: id(), type: 'arrow', from: cdn, fromPort: 'e', to: gw, toPort: 'w', line: 'orthogonal', label: 'HTTPS', color: '#0078d4' },
        { id: id(), type: 'arrow', from: sh, fromPort: 's', to: gw, toPort: 'n', line: 'orthogonal', label: 'JWT', color: '#c55a11' },
        { id: id(), type: 'arrow', from: gw, fromPort: 'e', to: p1, toPort: 'w', line: 'orthogonal', color: '#107c10' },
        { id: id(), type: 'arrow', from: gw, fromPort: 'e', to: p2, toPort: 'w', line: 'orthogonal', color: '#107c10' },
        { id: id(), type: 'arrow', from: p1, fromPort: 'e', to: db, toPort: 'w', line: 'orthogonal', label: 'SQL', color: '#bf9000' },
        { id: id(), type: 'arrow', from: p2, fromPort: 'e', to: q, toPort: 'w', line: 'orthogonal', label: 'Events', color: '#7719aa' },
      ],
    };
  }

  if (templateId === 'er') {
    const acc = id(), con = id(), deal = id(), inv = id();
    return {
      name: 'Database Schema (ER)',
      items: [
        { id: acc, type: 'box', shape: 'umlClass', x: 80, y: 120, w: 205, h: 140, label: 'Accounts\nPK id\nname · industry\ncreated_at', fill: '#d9e2f3', stroke: '#2f5597' },
        { id: con, type: 'box', shape: 'umlClass', x: 375, y: 60, w: 205, h: 130, label: 'Contacts\nPK id · FK account_id\nfull_name · email', fill: '#e6f4ea', stroke: '#107c10' },
        { id: deal, type: 'box', shape: 'umlClass', x: 375, y: 245, w: 205, h: 136, label: 'Deals\nPK id · FK account_id\nstage · amount · close', fill: '#fff2cc', stroke: '#bf9000' },
        { id: inv, type: 'box', shape: 'umlClass', x: 670, y: 245, w: 205, h: 136, label: 'Invoices\nPK id · FK deal_id\ntotal · paid_at', fill: '#f3e8fd', stroke: '#7719aa' },
        { id: id(), type: 'arrow', from: acc, fromPort: 'e', to: con, toPort: 'w', line: 'orthogonal', label: '1 : N', color: '#107c10' },
        { id: id(), type: 'arrow', from: acc, fromPort: 'e', to: deal, toPort: 'w', line: 'orthogonal', label: '1 : N', color: '#bf9000' },
        { id: id(), type: 'arrow', from: deal, fromPort: 'e', to: inv, toPort: 'w', line: 'orthogonal', label: '1 : N', color: '#7719aa' },
      ],
    };
  }

  if (templateId === 'floorplan') {
    return {
      name: 'Office Floorplan',
      items: [
        { id: id(), type: 'box', shape: 'room', x: 80, y: 80, w: 280, h: 200, label: 'Reception & Lobby', fill: '#faf9f8', stroke: '#323130' },
        { id: id(), type: 'box', shape: 'room', x: 360, y: 80, w: 320, h: 200, label: 'Main Conference Room', fill: '#deecf9', stroke: '#0078d4' },
        { id: id(), type: 'box', shape: 'room', x: 80, y: 280, w: 420, h: 230, label: 'Engineering & Design Studio', fill: '#e6f4ea', stroke: '#107c10' },
        { id: id(), type: 'box', shape: 'room', x: 500, y: 280, w: 180, h: 230, label: 'Server & Lab Closet', fill: '#fbe5d6', stroke: '#c55a11' },
        { id: id(), type: 'box', shape: 'door', x: 195, y: 256, w: 48, h: 48, label: '', fill: 'transparent', stroke: '#323130' },
        { id: id(), type: 'box', shape: 'door', x: 476, y: 360, w: 48, h: 48, label: '', fill: 'transparent', stroke: '#c55a11' },
      ],
    };
  }

  if (templateId === 'flowchart') {
    const s1 = id(), s2 = id(), s3 = id(), s4 = id(), s5 = id(), s6 = id();
    return {
      name: 'Basic Flowchart',
      items: [
        { id: s1, type: 'box', shape: 'terminator', x: 380, y: 60, w: 160, h: 56, label: 'Start Process', fill: '#d9e2f3', stroke: '#2f5597', ink: '#1f2d4a' },
        { id: s2, type: 'box', shape: 'process', x: 370, y: 170, w: 180, h: 68, label: 'Receive Request', fill: '#edf2fa', stroke: '#2f5597', ink: '#1f2d4a' },
        { id: s3, type: 'box', shape: 'decision', x: 380, y: 295, w: 160, h: 96, label: 'Approved?', fill: '#fff2cc', stroke: '#bf9000', ink: '#3b2f05' },
        { id: s4, type: 'box', shape: 'process', x: 640, y: 309, w: 175, h: 68, label: 'Request Revisions', fill: '#fbe5d6', stroke: '#c55a11', ink: '#3d1c00' },
        { id: s5, type: 'box', shape: 'subprocess', x: 370, y: 455, w: 180, h: 68, label: 'Execute & Deliver', fill: '#e8f5e9', stroke: '#107c10', ink: '#1b3a1b' },
        { id: s6, type: 'box', shape: 'terminator', x: 380, y: 580, w: 160, h: 56, label: 'Complete', fill: '#d9e2f3', stroke: '#2f5597', ink: '#1f2d4a' },
        { id: id(), type: 'arrow', from: s1, fromPort: 's', to: s2, toPort: 'n', line: 'orthogonal', color: '#2f5597' },
        { id: id(), type: 'arrow', from: s2, fromPort: 's', to: s3, toPort: 'n', line: 'orthogonal', color: '#2f5597' },
        { id: id(), type: 'arrow', from: s3, fromPort: 'e', to: s4, toPort: 'w', line: 'orthogonal', label: 'No', color: '#c55a11' },
        { id: id(), type: 'arrow', from: s4, fromPort: 'n', to: s2, toPort: 'e', line: 'orthogonal', label: 'Retry', color: '#c55a11' },
        { id: id(), type: 'arrow', from: s3, fromPort: 's', to: s5, toPort: 'n', line: 'orthogonal', label: 'Yes', color: '#107c10' },
        { id: id(), type: 'arrow', from: s5, fromPort: 's', to: s6, toPort: 'n', line: 'orthogonal', color: '#2f5597' },
      ],
    };
  }

  if (templateId === 'swimlane') {
    const l1 = id(), l2 = id(), l3 = id();
    const a1 = id(), a2 = id(), a3 = id(), a4 = id();
    return {
      name: 'Cross-Functional Swimlanes',
      items: [
        { id: l1, type: 'box', shape: 'swimlane', container: true, x: 80, y: 80, w: 860, h: 170, label: 'Customer', fill: 'transparent', stroke: '#2f5597' },
        { id: l2, type: 'box', shape: 'swimlane', container: true, x: 80, y: 260, w: 860, h: 170, label: 'Operations', fill: 'transparent', stroke: '#0078d4' },
        { id: l3, type: 'box', shape: 'swimlane', container: true, x: 80, y: 440, w: 860, h: 170, label: 'Engineering', fill: 'transparent', stroke: '#107c10' },
        { id: a1, type: 'box', shape: 'terminator', x: 140, y: 135, w: 150, h: 60, label: 'Submit Ticket', fill: '#d9e2f3', stroke: '#2f5597' },
        { id: a2, type: 'box', shape: 'process', x: 360, y: 315, w: 165, h: 64, label: 'Triage & Route', fill: '#deecf9', stroke: '#0078d4' },
        { id: a3, type: 'box', shape: 'process', x: 580, y: 495, w: 165, h: 64, label: 'Fix & Verify', fill: '#e8f5e9', stroke: '#107c10' },
        { id: a4, type: 'box', shape: 'terminator', x: 740, y: 135, w: 150, h: 60, label: 'Confirm Close', fill: '#d9e2f3', stroke: '#2f5597' },
        { id: id(), type: 'arrow', from: a1, fromPort: 's', to: a2, toPort: 'w', line: 'orthogonal', color: '#2f5597' },
        { id: id(), type: 'arrow', from: a2, fromPort: 's', to: a3, toPort: 'w', line: 'orthogonal', color: '#0078d4' },
        { id: id(), type: 'arrow', from: a3, fromPort: 'e', to: a4, toPort: 's', line: 'orthogonal', label: 'Resolved', color: '#107c10' },
      ],
    };
  }

  if (templateId === 'network') {
    const net = id(), fw = id(), sw = id(), srv1 = id(), srv2 = id(), db = id(), pc = id();
    return {
      name: 'Network Topology',
      items: [
        { id: net, type: 'box', shape: 'cloud', x: 400, y: 50, w: 160, h: 86, label: 'Internet / WAN', fill: '#deecf9', stroke: '#0078d4', data: { Provider: 'Fiber ISP', Speed: '10 Gbps' } },
        { id: fw, type: 'box', shape: 'firewall', x: 415, y: 190, w: 130, h: 72, label: 'Edge Firewall', fill: '#fbe5d6', stroke: '#c55a11', data: { IP: '192.168.43.1', Policy: 'Zero-Trust' } },
        { id: sw, type: 'box', shape: 'switch', x: 400, y: 315, w: 160, h: 68, label: 'Core Switch', fill: '#d9e2f3', stroke: '#2f5597', data: { VLANs: '10, 20, 43', Ports: '24x 10GbE' } },
        { id: srv1, type: 'box', shape: 'server', x: 160, y: 455, w: 145, h: 84, label: 'Web Server (.8)', fill: '#e8f5e9', stroke: '#107c10', data: { IP: '192.168.43.8', Role: 'Craft Suite' } },
        { id: srv2, type: 'box', shape: 'server', x: 408, y: 455, w: 145, h: 84, label: 'AI / LLM Node', fill: '#ede7f6', stroke: '#5e35b1', data: { GPU: 'Local', API: 'MCP + REST' } },
        { id: db, type: 'box', shape: 'database', x: 655, y: 455, w: 135, h: 84, label: 'SQL / Storage', fill: '#fff2cc', stroke: '#bf9000', data: { Engine: 'MariaDB', Backup: 'Nightly' } },
        { id: pc, type: 'box', shape: 'workstation', x: 660, y: 305, w: 145, h: 80, label: 'Admin Desk', fill: '#f3f2f1', stroke: '#323130' },
        { id: id(), type: 'arrow', from: net, fromPort: 's', to: fw, toPort: 'n', line: 'orthogonal', label: 'WAN', color: '#0078d4' },
        { id: id(), type: 'arrow', from: fw, fromPort: 's', to: sw, toPort: 'n', line: 'orthogonal', label: '10GbE', color: '#c55a11' },
        { id: id(), type: 'arrow', from: sw, fromPort: 's', to: srv1, toPort: 'n', line: 'orthogonal', color: '#2f5597' },
        { id: id(), type: 'arrow', from: sw, fromPort: 's', to: srv2, toPort: 'n', line: 'orthogonal', color: '#2f5597' },
        { id: id(), type: 'arrow', from: sw, fromPort: 's', to: db, toPort: 'n', line: 'orthogonal', color: '#2f5597' },
        { id: id(), type: 'arrow', from: sw, fromPort: 'e', to: pc, toPort: 'w', line: 'orthogonal', label: 'Mgmt', color: '#323130' },
      ],
    };
  }

  if (templateId === 'orgchart') {
    const ceo = id(), vp1 = id(), vp2 = id(), vp3 = id(), d1 = id(), d2 = id();
    return {
      name: 'Organization Chart',
      items: [
        { id: ceo, type: 'box', shape: 'orgRole', x: 400, y: 70, w: 190, h: 76, label: 'Chief Executive', fill: '#d9e2f3', stroke: '#2f5597', data: { Dept: 'Executive', Headcount: '1' } },
        { id: vp1, type: 'box', shape: 'orgRole', x: 140, y: 220, w: 180, h: 74, label: 'VP Engineering', fill: '#deecf9', stroke: '#0078d4', data: { Dept: 'Engineering' } },
        { id: vp2, type: 'box', shape: 'orgRole', x: 405, y: 220, w: 180, h: 74, label: 'VP Product', fill: '#e8f5e9', stroke: '#107c10', data: { Dept: 'Product' } },
        { id: vp3, type: 'box', shape: 'orgRole', x: 670, y: 220, w: 180, h: 74, label: 'VP Operations', fill: '#fff2cc', stroke: '#bf9000', data: { Dept: 'Operations' } },
        { id: d1, type: 'box', shape: 'orgRole', x: 80, y: 365, w: 165, h: 68, label: 'Platform Lead', fill: '#edf2fa', stroke: '#0078d4' },
        { id: d2, type: 'box', shape: 'orgRole', x: 270, y: 365, w: 165, h: 68, label: 'AI Systems Lead', fill: '#edf2fa', stroke: '#0078d4' },
        { id: id(), type: 'arrow', from: ceo, fromPort: 's', to: vp1, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#2f5597' },
        { id: id(), type: 'arrow', from: ceo, fromPort: 's', to: vp2, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#2f5597' },
        { id: id(), type: 'arrow', from: ceo, fromPort: 's', to: vp3, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#2f5597' },
        { id: id(), type: 'arrow', from: vp1, fromPort: 's', to: d1, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#0078d4' },
        { id: id(), type: 'arrow', from: vp1, fromPort: 's', to: d2, toPort: 'n', line: 'orthogonal', ends: 'none', color: '#0078d4' },
      ],
    };
  }

  // UML Architecture
  const c1 = id(), c2 = id(), c3 = id(), act = id();
  return {
    name: 'UML Architecture',
    items: [
      { id: act, type: 'box', shape: 'actor', x: 100, y: 180, w: 96, h: 120, label: 'User / AI', fill: 'transparent', stroke: '#2f5597' },
      { id: c1, type: 'box', shape: 'umlClass', x: 280, y: 160, w: 200, h: 140, label: 'BoardController\n+run(cmd)\n+undo()', fill: '#edf2fa', stroke: '#2f5597' },
      { id: c2, type: 'box', shape: 'component', x: 560, y: 110, w: 190, h: 90, label: 'GeometryRouter', fill: '#e8f5e9', stroke: '#107c10' },
      { id: c3, type: 'box', shape: 'database', x: 560, y: 260, w: 190, h: 96, label: 'IndexedDB Store', fill: '#fff2cc', stroke: '#bf9000' },
      { id: id(), type: 'arrow', from: act, fromPort: 'e', to: c1, toPort: 'w', line: 'orthogonal', label: 'Commands', color: '#2f5597' },
      { id: id(), type: 'arrow', from: c1, fromPort: 'e', to: c2, toPort: 'w', line: 'orthogonal', label: 'Route', color: '#107c10' },
      { id: id(), type: 'arrow', from: c1, fromPort: 'e', to: c3, toPort: 'w', line: 'orthogonal', label: 'Persist', color: '#bf9000' },
    ],
  };
}

// Layered Auto-Layout (Top-Down or Left-Right) for connected diagrams
export function autoLayoutItems(items, dir = 'TB') {
  const nodes = items.filter((it) => it && (it.type === 'box' || it.type === 'note') && !it.container);
  const arrows = items.filter((it) => it && it.type === 'arrow' && it.from && it.to);
  if (nodes.length < 2) return false;

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const inDeg = new Map(nodes.map((n) => [n.id, 0]));
  const adj = new Map(nodes.map((n) => [n.id, []]));

  for (const a of arrows) {
    if (byId.has(a.from) && byId.has(a.to) && a.from !== a.to) {
      adj.get(a.from).push(a.to);
      inDeg.set(a.to, (inDeg.get(a.to) || 0) + 1);
    }
  }

  // Kahn's topological layering with cycle guard (for retry/feedback loops)
  const rank = new Map();
  const q = [];
  for (const [id, deg] of inDeg) {
    if (deg === 0) { q.push(id); rank.set(id, 0); }
  }
  if (!q.length) {
    q.push(nodes[0].id);
    rank.set(nodes[0].id, 0);
  }
  const maxRank = nodes.length - 1;
  let guard = 0;
  const maxSteps = nodes.length * (arrows.length + 2);
  while (q.length && guard < maxSteps) {
    guard += 1;
    const u = q.shift();
    const r = rank.get(u) || 0;
    for (const v of adj.get(u) || []) {
      const nextR = r + 1;
      if (nextR <= maxRank && (!rank.has(v) || nextR > rank.get(v))) {
        rank.set(v, nextR);
        q.push(v);
      }
    }
  }
  for (const n of nodes) {
    if (!rank.has(n.id)) rank.set(n.id, 0);
  }

  const layers = new Map();
  for (const n of nodes) {
    const r = rank.get(n.id);
    if (!layers.has(r)) layers.set(r, []);
    layers.get(r).push(n);
  }

  const sortedRanks = [...layers.keys()].sort((a, b) => a - b);
  const gapX = 72;
  const gapY = 72;
  let cursorMain = 80;

  for (const r of sortedRanks) {
    const row = layers.get(r);
    let maxCross = 0;
    let cursorCross = 100;
    for (const n of row) {
      if (dir === 'TB') {
        n.x = Math.round(cursorCross);
        n.y = Math.round(cursorMain);
        cursorCross += (n.w || 160) + gapX;
        maxCross = Math.max(maxCross, n.h || 80);
      } else {
        n.x = Math.round(cursorMain);
        n.y = Math.round(cursorCross);
        cursorCross += (n.h || 80) + gapY;
        maxCross = Math.max(maxCross, n.w || 160);
      }
    }
    cursorMain += maxCross + (dir === 'TB' ? gapY : gapX);
  }

  // Update orthogonal connector ports cleanly for the new flow direction
  for (const a of arrows) {
    if (byId.has(a.from) && byId.has(a.to)) {
      a.line = 'orthogonal';
      a.fromPort = dir === 'TB' ? 's' : 'e';
      a.toPort = dir === 'TB' ? 'n' : 'w';
    }
  }
  return true;
}

// Visio Process Diagram Validation
export function validateDiagram(items) {
  const issues = [];
  const shapes = items.filter((it) => it && it.type === 'box' && !it.container && !it.material);
  const arrows = items.filter((it) => it && it.type === 'arrow');
  if (!shapes.length) return ['No diagram shapes on this page yet.'];

  const connected = new Set();
  const outById = new Map();
  for (const a of arrows) {
    if (a.from) {
      connected.add(a.from);
      if (!outById.has(a.from)) outById.set(a.from, []);
      outById.get(a.from).push(a);
    }
    if (a.to) connected.add(a.to);
  }

  for (const s of shapes) {
    const name = s.label || s.shape || s.id;
    if (shapes.length > 1 && !connected.has(s.id)) {
      issues.push(`Disconnected shape: “${name}” has no connectors.`);
    }
    if (s.shape === 'decision') {
      const outs = outById.get(s.id) || [];
      if (outs.length < 2) issues.push(`Decision “${name}” has fewer than 2 outgoing branches.`);
      const unlabeled = outs.filter((a) => !(a.label || '').trim());
      if (unlabeled.length) issues.push(`Decision “${name}” has ${unlabeled.length} unlabeled branch(es).`);
    }
  }
  return issues;
}
