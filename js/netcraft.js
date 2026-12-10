/* NetCraft — the live layer on this FlowCraft board.
 *
 * The board keeps the map. A tile is a real object: a box with its own `device`
 * key, so the board file carries what the tile stands for.
 *
 *   box.device = "mac:aa:00:00:00:00:08"   a device, followed by MAC
 *   box.device = "ip:192.168.1.120"        a device with no MAC, followed by address
 *
 * The key is on the box, so undo, copy, export and the collab server all keep
 * it. This file only reads that key and paints the object from the scan.
 *
 * Two kinds of change:
 *   - what you do (move, resize, relabel, add) is a normal command, so undo works;
 *   - what the network does (a device goes down) calls `status`, which paints
 *     without an undo entry. You cannot undo a fact, and a poll must not fill
 *     your undo history.
 *
 * What this file adds:
 *   - a panel and a Network tab: scan, facts, checks, pulse, library, probe;
 *   - three layers: a room, a rack and the overall map;
 *   - primary boards that keep their id when renamed, and a role for each board;
 *   - a master layout with cards, a card filter and the layer path;
 *   - a snapshot on clear, with a page in the Library, and a Present view.
 *
 * Browser state: localStorage for the master id, the primary ids, the roles,
 * the snapshots and the libraries; IndexedDB for the fact record. The keys and
 * the main functions are in docs/CODE.md.
 */
import { badgeSvg } from './icons.js?v=1';
// The local record: a small SQLite file in this browser, for questions about
// the past. It loads with the first scan, not with the page.
import { facts as records } from './facts-db.js?v=6';
// Six checks of a device, through the probe, and the words the card shows.
import { CHECK_KINDS, checkPath, checkText, checksSummary, cleanChecks, defaultTargets } from './checks.js?v=1';
// The rack model: U slots, widths on a 12-column face, and patches.
import { autoSpot, cleanMount, cleanRack, FACES, fits, mountSpan, nextId, rackRows, slotCols } from './rack.js?v=1';
// Live traffic from Prometheus, and the TZSP exporter's bytes.
import { DEFAULT_QUERY, bytesWord, matchTiles, parseTargets, parseTraffic, perSecond } from './traffic.js?v=2';
// The document library: pages, wiki-links, backlinks, revisions, review dates.
import { addDoc, backlinks, cleanDoc, dueDocs, emptyLibrary, lineDiff, linkTitles, removeDoc, restoreRevision, searchDocs, updateDoc } from './library.js?v=1';
// nmap discovery: the range guard and the devices that are not on the map.
import { candidateTitle, isPrivateRange, portList, unknownHosts } from './discover.js?v=1';
// A live pulse: the echo and port ack words, and the age of the last answer.
import { ackFor, addPulse, ageWords, cleanPulse, lastPulseFor, liveSummary, MAX_PULSES, pulseCounts, pulsePlan } from './pulse.js?v=2';
// The overall map: one card for each board, and the status of each board.
import { CARD_GX, CARD_H, CARD_W, MASTER_NAME, ROLES, cardSlots, cleanRole, countWords, guessRole, isBoardCard, layerPath, masterBoardId as masterIdOf, matchesFilter, miniMap, missingCards, problemList, problemWords, roleWords, summarizeBoard, timeWords, worstTone } from './layout.js?v=6';

(() => {
  'use strict';

  const LEGACY_KEY = 'netcraft.map'; // boards made before the device field
  const POLL_MS = 60000;

  // The build number is the ?v= on this file in index.html. The browser takes it
  // from the file it loaded, so an old copy on a server shows an old number.
  const BUILD = (() => {
    try { return new URL(import.meta.url).searchParams.get('v') || 'dev'; } catch { return 'dev'; }
  })();

  // ---------------------------------------------------------------- colours
  const SKIN = {
    up: { fill: '#e7f6ec', stroke: '#2e7d4f', word: 'up' },
    down: { fill: '#fdeaea', stroke: '#b23b3b', word: 'down' },
    maint: { fill: '#fdf6e3', stroke: '#c98a12', word: 'maintenance' },
    stale: { fill: '#f1f1f1', stroke: '#9a9a9a', word: 'not seen' },
  };

  // How a tile takes its colour. State is the truth. The other modes are views:
  // they let a person read port density or health at a glance. `off` leaves
  // every colour as the person set it.
  const FILL_KEY = 'netcraft.fillBy';
  const FILL_MODES = [['state', 'State'], ['ports', 'Open ports'], ['score', 'Fault score'],
    ['loss', 'Ping loss']];
  const fillBy = () => {
    try {
      const v = localStorage.getItem(FILL_KEY);
      return FILL_MODES.some(([k]) => k === v) ? v : 'state';
    } catch { return 'state'; }
  };
  const saveFillBy = (v) => {
    try { localStorage.setItem(FILL_KEY, v); } catch { /* blocked */ }
  };
  const PORTS_LOW = '#f2f0ea';
  const PORTS_HIGH = '#bfe0c8';

  // Two colours, mixed by t = 0..1. The inputs are plain #rrggbb.
  function mix(a, b, t) {
    const one = /^#([0-9a-f]{6})$/i.exec(String(a || ''));
    const two = /^#([0-9a-f]{6})$/i.exec(String(b || ''));
    if (!one || !two) return a || b || '#f1f1f1';
    const k = Math.max(0, Math.min(1, Number(t) || 0));
    const parts = [0, 2, 4].map((i) => {
      const x = parseInt(one[1].slice(i, i + 2), 16);
      const y = parseInt(two[1].slice(i, i + 2), 16);
      return Math.round(x + (y - x) * k).toString(16).padStart(2, '0');
    });
    return `#${parts.join('')}`;
  }

  // The colour of one tile under a mode. The line is a darker shade of the same
  // colour, so a tile reads as one object.
  function fillSkinOf(it, d, mode) {
    const st = tileState(it, d);
    if (mode === 'ports') {
      const n = Array.isArray(d && d.ports) ? d.ports.length : 0;
      const t = Math.min(1, n / 6);
      return { fill: mix(PORTS_LOW, PORTS_HIGH, t), stroke: mix('#b9b5aa', '#2f7d51', t) };
    }
    if (mode === 'score' || mode === 'loss') {
      const pings = pingsOf(it);
      let pct = null;
      if (mode === 'score') pct = st === 'down' ? 100 : scoreOf(it, false);
      else if (pings.length) pct = Math.round((pings.split('').filter((c) => c === '0').length / pings.length) * 100);
      if (pct == null) return st === 'down' ? SKIN.down : SKIN.stale;
      const t = Math.min(1, Math.max(0, pct / 100));
      return { fill: mix('#e7f6ec', '#fdeaea', t), stroke: mix('#2e7d4f', '#b23b3b', t) };
    }
    return SKIN[st] || SKIN.stale;
  }

  // ------------------------------------------------------------- sample data
  // The shape of data/devices.json, so the map can be tried without a server.
  const SAMPLE = {
    at: 0,
    range: 'sample',
    devices: {
      '192.168.1.1': { ip: '192.168.1.1', name: 'Gateway', ptr: '', mac: 'aa:00:00:00:00:01', vendor: 'Router', v6: [], ports: [80, 443], alive: true, last: 0, watch: false },
      '192.168.1.8': { ip: '192.168.1.8', name: 'NAS', ptr: 'nas.lan', mac: 'aa:00:00:00:00:08', vendor: 'QNAP', v6: [{ a: '2001:db8::8', eui: true }], ports: [139, 443, 445, 8080], alive: true, last: 0, watch: true, status: { ok: true, up24: 99.7, up7: 99.9 } },
      '192.168.1.20': { ip: '192.168.1.20', name: 'proxmox-1', ptr: '', mac: 'aa:00:00:00:00:20', vendor: 'Proxmox', v6: [{ a: '2001:db8::20', eui: true }], ports: [8006], alive: true, last: 0, watch: true, status: { ok: true, up24: 100, up7: 100 } },
      '192.168.1.21': { ip: '192.168.1.21', name: 'Wiki (VM)', ptr: '', mac: 'aa:00:00:00:00:21', vendor: 'Proxmox', v6: [], ports: [80], alive: true, last: 0, watch: false },
      '192.168.1.41': { ip: '192.168.1.41', name: 'craft-2', ptr: '', mac: 'aa:00:00:00:00:41', vendor: 'Supermicro', v6: [{ a: '2001:db8::41', eui: true }], ports: [22, 80], alive: true, last: 0, watch: true, status: { ok: false, up24: 97.1, up7: 99.4 } },
      '192.168.1.55': { ip: '192.168.1.55', name: 'Printer', ptr: '', mac: 'aa:00:00:00:00:55', vendor: 'Brother', v6: [], ports: [631, 9100], alive: true, last: 0, watch: false },
      '192.168.1.77': { ip: '192.168.1.77', name: 'Front camera', ptr: '', mac: 'aa:00:00:00:00:77', vendor: 'Reolink', v6: [], ports: [554, 8000], alive: true, last: 0, watch: false },
      '192.168.1.120': { ip: '192.168.1.120', name: 'Old phone', ptr: '', mac: 'aa:00:00:00:00:78', vendor: 'Xiaomi', v6: [], ports: [], alive: false, last: 0, watch: false },
    },
  };

  // ------------------------------------------------------------------ helpers
  const el = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k in e) e[k] = v;
      else e.setAttribute(k, v);
    }
    for (const k of kids.flat(9)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  };

  // One icon set for the panel, so every button speaks the same way: a mark on
  // the button, and the name on a hover (and to a screen reader). The paths are
  // on a 24 x 24 grid and draw with the line of the button, so they match.
  const ICONS = {
    scan: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12l6-6',
    stop: 'M6 6h12v12H6z',
    status: 'M3 12h4l2-6 3 12 2-6h7',
    hosts: 'M4 6h5v5H4zM15 6h5v5h-5zM6.5 11v5h11v-5M9 18h6',
    setup: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M8 15v4',
    import: 'M12 4v9M8 10l4 4 4-4M4 16v3h16v-3',
    defaults: 'M12 4l2.4 5 5.6.6-4 3.9 1 5.5-5-2.7-5 2.7 1-5.5-4-3.9 5.6-.6z',
    subnet: 'M5 4h14v16H5zM8 8h8M8 12h2M12 12h2M16 12h.1M8 16h2M12 16h2',
    portals: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3.5 3 14 0 18',
    dns: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4 4',
    probe: 'M3 12h3l2-5 3 10 2-5h8',
    merge: 'M4 6h16M4 12h16M4 18h16M9 4v16M15 4v16',
    icons: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    props: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 11v5M12 8h.1',
    path: 'M5 18l4-7 5 4 5-9M5 18h.1M19 6h.1',
    debug: 'M4 5h16v14H4zM7 9h6M7 13h8M7 16h4',
    group: 'M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4',
    connect: 'M9 15l6-6M8 12l-2 2a3 3 0 0 0 4 4l2-2M16 12l2-2a3 3 0 0 0-4-4l-2 2',
    size: 'M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6',
    history: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2',
    sql: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
    place: 'M12 4v10M8 10l4 4 4-4M4 18h16',
    refresh: 'M20 12a8 8 0 1 1-2.5-5.8M20 4v4h-4',
    pin: 'M12 3l7 7-2 1-1 5-4 4-2-2 4-4-5 1-1-2z',
    sample: 'M9 4h6M10 4v5l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V4',
    forget: 'M9 15l6-6M8 12l-2 2a3 3 0 0 0 4 4l2-2M16 12l2-2a3 3 0 0 0-4-4l-2 2M4 4l16 16',
    plates: 'M4 6h16v5H4zM4 13h10v5H4z',
    rename: 'M4 20h4l10-10-4-4L4 16zM14 6l4 4',
    lock: 'M7 11h10v9H7zM9 11V8a3 3 0 0 1 6 0v3M12 15v2',
    unlock: 'M7 11h10v9H7zM9 11V8a3 3 0 0 1 6 0M12 15v2',
    copy: 'M9 9h10v10H9zM5 15V5h10',
    external: 'M14 4h6v6M20 4l-8 8M18 14v5H5V6h5',
    save: 'M5 12l4 4 10-10',
    trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
    close: 'M6 6l12 12M18 6L6 18',
    fan: 'M6 6v12M6 12h8M14 8l4 4-4 4',
    map: 'M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14',
    board: 'M4 4h16v16H4zM10 4v16M4 12h6',
    clear: 'M4 17l7-7 6 6-7 7H4zM14 7l3 3',
    check: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6',
    rack: 'M6 3h12v18H6zM9 7h6M9 11h6M9 15h6',
    zone: 'M4 5h16v14H4zM4 9h16M7 7h.1',
    traffic: 'M3 17l4-6 4 3 4-7 6 4M4 20h16',
    library: 'M5 4h9l5 5v11H5zM9 13h6M9 16h6',
    view: 'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z',
    live: 'M2 12h4l2.2-6 3.2 12 2.4-8 2 2H22',
    discover: 'M12 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 3v4M12 14v3M3 12h4M17 12h3',
    fix: 'M5 4h9l5 5v11H5zM9 12h6M12 9v6',
    cut: 'M6 6l12 12M18 6L6 18',
    plus: 'M12 5v14M5 12h14',
    open: 'M4 8h6l2 2h8v9H4z',
  };

  // The drawing of one mark, on the shared 24 x 24 grid.
  function iconSvg(key) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ICONS[key] || ICONS.props);
    svg.append(path);
    return svg;
  }

  // A button whose words become a mark. The words stay as the name: on a hover,
  // on a touch press and hold, and to a screen reader.
  function markify(btn, key, label) {
    btn.textContent = '';
    btn.classList.add('nc-ico');
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.append(iconSvg(key));
    return btn;
  }

  // A count on a mark: how many objects or rows a press will take.
  function chip(btn, n) {
    if (n == null || Number(n) < 0) return btn;
    btn.append(el('i', { class: 'nc-n' }, String(n)));
    const base = btn.getAttribute('aria-label') || btn.title || '';
    if (base) {
      btn.title = `${base} (${n})`;
      btn.setAttribute('aria-label', btn.title);
    }
    return btn;
  }

  // A button with one mark. `label` is the name: it shows on a hover and to a
  // screen reader, so a row of marks stays clear.
  function iconBtn(key, label, onclick, extra = {}) {
    const svg = iconSvg(key);
    const b = el('button', {
      type: 'button',
      class: `nc-ico${extra.main ? ' main' : ''}${extra.sm ? ' sm' : ''}`,
      title: label,
      'aria-label': label,
      onclick,
    }, svg);
    // A count on the mark: how many objects or rows a press will take.
    if (extra.count != null) {
      b.append(el('i', { class: 'nc-n' }, String(extra.count)));
      b.title = `${label} (${extra.count})`;
      b.setAttribute('aria-label', b.title);
    }
    return b;
  }

  // A title does not show on a touch screen. A press and hold on a mark shows
  // its name for a moment, in a small tag above the button.
  const tipEl = el('div', { class: 'nc-tip', hidden: true });
  document.body.append(tipEl);
  let tipTimer = 0;
  const hideTip = () => { clearTimeout(tipTimer); tipEl.hidden = true; };
  document.addEventListener('pointerdown', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button.nc-ico') : null;
    if (!b || e.pointerType === 'mouse') return;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => {
      const label = b.getAttribute('aria-label') || b.title || '';
      if (!label) return;
      tipEl.textContent = label;
      const r = b.getBoundingClientRect();
      tipEl.hidden = false;
      tipEl.style.left = `${Math.max(6, Math.min(window.innerWidth - 190, r.left + r.width / 2 - 80))}px`;
      tipEl.style.top = `${Math.max(6, r.top - 32)}px`;
    }, 420);
  }, true);
  for (const ev of ['pointerup', 'pointercancel', 'scroll']) {
    document.addEventListener(ev, hideTip, true);
  }

  const readLegacy = () => {
    try {
      const m = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
      return m && m.v === 1 && m.boards ? m : null;
    } catch { return null; }
  };
  const writeLegacy = (m) => {
    try { localStorage.setItem(LEGACY_KEY, JSON.stringify(m)); } catch { /* full or blocked */ }
  };

  const keyOf = (d) => (d.mac ? `mac:${d.mac.toLowerCase()}` : `ip:${d.ip}`);

  // A portal is the page a device serves. Dashy and Nginx Proxy Manager know
  // the real name, such as https://app.example.com, which is better than an
  // address and a port. The portals stay in this browser.
  const PORTAL_KEY = 'netcraft.portals';
  const readPortals = () => {
    try {
      const v = JSON.parse(localStorage.getItem(PORTAL_KEY) || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch { return {}; }
  };
  const savePortals = (map) => {
    try { localStorage.setItem(PORTAL_KEY, JSON.stringify(map)); } catch { /* blocked */ }
  };
  const normMac = (m) => String(m || '').toLowerCase().replace(/[^0-9a-f]/g, '');
  function portalOf(d) {
    if (!d) return null;
    const map = readPortals();
    return map[`ip:${d.ip}`] || (d.mac ? map[`mac:${normMac(d.mac)}`] : null) || null;
  }
  function setPortal(d, url, title, source) {
    if (!d || !d.ip || !url) return;
    const map = readPortals();
    const rec = { url, title: title || '', source: source || '' };
    map[`ip:${d.ip}`] = rec;
    if (d.mac) map[`mac:${normMac(d.mac)}`] = rec;
    savePortals(map);
  }

  // The last import, row by row: the device it joined and what changed. The
  // table reads this, so a check after a reload is still possible.
  const MERGE_KEY = 'netcraft.lastMerge';
  const readMerge = () => {
    try {
      const v = JSON.parse(localStorage.getItem(MERGE_KEY) || 'null');
      return v && Array.isArray(v.rows) ? v : { at: 0, rows: [] };
    } catch { return { at: 0, rows: [] }; }
  };
  const saveMerge = (v) => {
    try { localStorage.setItem(MERGE_KEY, JSON.stringify(v)); } catch { /* blocked */ }
  };
  const FIELD_WORD = {
    host: 'host name', ttl: 'TTL', comments: 'comment', filtered: 'filtered ports',
    loss: 'packet loss', proxy: 'proxy', netbios: 'NetBIOS', web: 'web detect', http: 'HTTP sender',
  };
  const fieldWord = (f) => FIELD_WORD[f] || f;
  const stateOf = (d) => (!d.alive ? 'down' : d.status && d.status.ok === false ? 'down' : 'up');
  // A person can put a device into maintenance: the tile turns amber and the
  // state says so, but the record keeps what the scan saw.
  const tileState = (it, d) => (it && it.maint ? 'maint' : stateOf(d));

  // ------------------------------------------------------------- the stencil
  // The scan says what a device answers, not what it looks like. These rules
  // turn its words into a shape. The first rule that matches wins; a device the
  // rules do not know stays a plain box, so the map never invents a type.
  const STENCIL = [
    'server', 'router', 'switch', 'firewall', 'workstation',
    'nas', 'san', 'hypervisor', 'vm', 'container', 'printer', 'camera',
    'phone', 'tablet', 'laptop', 'tv', 'iot', 'accessPoint', 'modem',
    'ups', 'patchPanel', 'web', 'mail', 'fileShare', 'backup',
  ];

  // Names for the shape menu in the device dialog.
  const STENCIL_LABEL = {
    server: 'Server', router: 'Router', switch: 'Switch', firewall: 'Firewall',
    workstation: 'Workstation', nas: 'NAS', san: 'Storage array',
    hypervisor: 'Hypervisor host', vm: 'Virtual machine', container: 'Container',
    printer: 'Printer', camera: 'Camera', phone: 'Phone', tablet: 'Tablet',
    laptop: 'Laptop', tv: 'TV', iot: 'IoT device', accessPoint: 'Access point',
    modem: 'Modem', ups: 'UPS', patchPanel: 'Patch panel', web: 'Web / globe',
    mail: 'Mail server', fileShare: 'File share', backup: 'Backup',
  };

  // The main shape says the role, not the model. A router links many things, so
  // it is a hexagon: many points, many connections. A server is a square. An
  // endpoint is a circle. A guarded or powered thing is a diamond. The badge on
  // the object is the small picture of what the thing is.
  const MAIN_SHAPE = {
    router: 'hexagon', switch: 'hexagon', accessPoint: 'hexagon', modem: 'hexagon',
    loadBalancer: 'hexagon', apiGateway: 'hexagon', patchPanel: 'hexagon', firewall: 'hexagon',
    server: 'process', nas: 'process', san: 'process', hypervisor: 'process', rack: 'process',
    vm: 'process', container: 'process', web: 'process', mail: 'process', fileShare: 'process',
    backup: 'process', queue: 'process',
    workstation: 'circle', laptop: 'circle', phone: 'circle', tablet: 'circle', tv: 'circle',
    printer: 'circle', camera: 'circle', iot: 'circle',
    ups: 'decision', shield: 'decision',
  };
  const SCAN_SHAPES = new Set(STENCIL); // device drawings from before badges
  const BODY_SHAPES = [['process', 'Square'], ['circle', 'Circle'], ['triangle', 'Triangle'], ['decision', 'Diamond'], ['hexagon', 'Hexagon']];
  const BADGE_RINGS = [['inside', 'Inside'], ['edge', 'On the line'], ['outside', 'Outside']];
  const BADGE_SIDES = [['centre', 'Centre'], ['top', 'Top'], ['top-right', 'Top right'], ['right', 'Right'],
    ['bottom-right', 'Bottom right'], ['bottom', 'Bottom'], ['bottom-left', 'Bottom left'], ['left', 'Left'], ['top-left', 'Top left']];
  const BADGE_KIND_LIST = [['type', 'What it is'], ['text', 'Text (words)'], ['state', 'State ring'], ['mark', 'Alert mark'], ['custom', 'Your picture']];
  // A badge that holds words. "title" is the old name for it: a board made
  // before the text badge keeps its pill.
  const BADGE_SHAPE_LIST = [['circle', 'Circle'], ['square', 'Square'], ['rounded', 'Rounded square'], ['diamond', 'Diamond'], ['triangle', 'Triangle'], ['none', 'No plate']];

  // A state ring shows the truth even when a person sets the tile colours.
  // A ping sample every poll, the last 100 kept. The score is the share that
  // did not answer, so 1 miss in 10 reads 10; 100 samples is the cap. A device
  // that is down now reads 100, and the stored score stays for the report.
  const PING_MAX = 100;
  const pingsOf = (it) => String((it && it.pings) || '').replace(/[^01]/g, '').slice(-PING_MAX);
  const scoreOf = (it, down) => {
    if (down) return 100;
    const p = pingsOf(it);
    if (!p.length) return null;
    let bad = 0;
    for (const c of p) if (c === '0') bad += 1;
    return Math.round((bad / p.length) * 100);
  };
  // The inner ring NetCraft used to add beside the icon. A poll takes it away,
  // so one coloured circle with the icon on it is enough.
  const autoRing = (b) => b && b.kind === 'state' && !b.src && b.at === 'outside-top-left' && Number(b.size) === 18;

  // Pictures for the badges. The 25 drawn types come with NetCraft; a pack of
  // your own pictures sits in assets/icons and is read once per visit.
  let ICON_PACK = {};
  // index.json is either { type: file } or a plain list of files. In a list the
  // type comes from the file name: server.png, switch-white.png, rack_cabinet.svg.
  function packFromJson(j) {
    const rows = Array.isArray(j)
      ? j.filter((f) => typeof f === 'string' && f).map((f) => {
        const base = f.replace(/\.[^.]+$/, '');
        const guess = base.toLowerCase().split(/[-_ ]/)[0];
        return [STENCIL.includes(guess) ? guess : base, f];
      })
      : Object.entries(j || {}).filter(([, f]) => typeof f === 'string' && f);
    return Object.fromEntries(rows);
  }
  async function loadIconPack() {
    try {
      const res = await fetch(new URL('assets/icons/index.json', location.href).href, { cache: 'force-cache' });
      if (!res.ok) return;
      const j = await res.json();
      if (j && typeof j === 'object') ICON_PACK = packFromJson(j);
    } catch { /* no pack: the drawn types are enough */ }
  }
  const packPath = (file) => (/^(https?:|data:|\/)/.test(file) ? file : `assets/icons/${file}`);
  const typeImage = (type) => (ICON_PACK[type] ? packPath(ICON_PACK[type]) : `type:${type}`);
  const typeBadge = (type) => ({ kind: 'type', src: typeImage(type), shape: 'circle', at: 'outside-top-right', size: 30, tone: '' });
  // The title plate of a tile. Empty words follow the name of the object, so a
  // renamed tile renames its plate too.
  const nameBadge = () => ({ kind: 'text', src: '', text: '', shape: 'rounded', at: 'outside-top', size: 27, tone: '', ink: '#202629' });
  const showsTitle = (b) => Boolean(b && (b.kind === 'text' || b.kind === 'title') && !b.svc);

  // The look of a new tile: the title, the icon inside, the icon outside. A
  // place of its own keeps these as your defaults, so a scan gives the same
  // three badges every time. `type:*` means the picture of the tile's own type.
  const DEFAULTS_KEY = 'netcraft.defaults';
  const DEFAULT_BADGES = () => ([
    { kind: 'text', src: '', text: '', shape: 'rounded', at: 'outside-top', size: 27, tone: '', ink: '#202629' },
    { kind: 'type', src: 'type:*', shape: 'circle', at: 'inside-top', size: 33, tone: '' },
    { kind: 'type', src: 'type:*', shape: 'circle', at: 'outside-top-right', size: 27, tone: '' },
  ]);
  const cleanInk = (v) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v.toLowerCase() : '');

  const readDefaults = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(DEFAULTS_KEY) || 'null');
      const rows = raw && Array.isArray(raw.badges) ? raw.badges : null;
      if (!rows) return { badges: DEFAULT_BADGES() };
      return {
        badges: rows.slice(0, 6).map((b) => ({
          kind: ['type', 'state', 'mark', 'custom', 'text'].includes(b && b.kind) ? b.kind : 'type',
          src: String((b && b.src) || ''),
          text: String((b && b.text) || '').slice(0, 80),
          shape: String((b && b.shape) || 'circle'),
          at: String((b && b.at) || 'outside-top-right'),
          size: Math.max(16, Math.min(96, Math.round(Number(b && b.size) || 27))),
          tone: String((b && b.tone) || ''),
          ...(cleanInk(b && b.ink) ? { ink: cleanInk(b.ink) } : {}),
        })),
      };
    } catch { return { badges: DEFAULT_BADGES() }; }
  };
  const saveDefaults = (defaults) => {
    try { localStorage.setItem(DEFAULTS_KEY, JSON.stringify(defaults)); } catch { /* blocked */ }
  };

  // The badges a new tile takes. A tile is never left with no badge at all.
  const badgesForNewTile = (type) => {
    const out = [];
    for (const b of readDefaults().badges) {
      const src = b.kind === 'type'
        ? (b.src && b.src !== 'type:*' ? b.src : typeImage(type || 'process'))
        : '';
      out.push({ ...b, src });
    }
    return out.length ? out : [typeBadge(type || 'process')];
  };

  // A link rate in the words a network map uses: 100 M, 1 G, 2.5 G, 10 G.
  const rateText = (mbps) => {
    const n = Number(mbps) || 0;
    if (!n) return '';
    if (n >= 1000) return `${Math.round(n / 100) / 10} G`;
    return `${Math.round(n)} M`;
  };
  const SPEEDS = [[0, 'Not set'], [10, '10 Mbit/s'], [100, '100 Mbit/s'], [1000, '1 Gbit/s'], [2500, '2.5 Gbit/s'],
    [10000, '10 Gbit/s'], [25000, '25 Gbit/s'], [40000, '40 Gbit/s'], [100000, '100 Gbit/s']];
  // A link is as good as its worse end.
  const linkState = (a, b) => (a === 'down' || b === 'down' ? 'down' : a === 'maint' || b === 'maint' ? 'maint' : 'up');
  // One order for every tile: the title first, the type inside second, the type
  // outside third, and the rest after them. A service mark keeps the back.
  const badgeRank = (b) => (b && b.svc ? 4
    : b && b.kind === 'text' ? 0
      : b && b.kind === 'type' && String(b.at || '').startsWith('inside') ? 1
        : b && b.kind === 'type' ? 2 : 3);
  const orderBadges = (list) => (list || [])
    .map((b, i) => [b, i])
    .sort((p, q) => (badgeRank(p[0]) - badgeRank(q[0])) || (p[1] - q[1]))
    .map(([b]) => b);
  const badgesOf = (it) => {
    if (Array.isArray(it.badges)) return it.badges;
    if (it.badge) return [{ kind: 'type', src: it.badge, shape: 'circle', at: it.badgeAt || 'outside-top-right', size: it.badgeSize || 30, tone: '' }];
    return [];
  };

  // The icon a tile shows: the inside type badge first, then any type badge,
  // then the tile shape. A custom picture is kept as its own path.
  const iconTypeOf = (it, d) => {
    const list = it ? badgesOf(it) : [];
    const b = list.find((x) => x.kind === 'type' && String(x.at || '').startsWith('inside'))
      || list.find((x) => x.kind === 'type');
    const src = b ? String(b.src || '') : '';
    if (src.startsWith('type:')) return src.slice(5);
    if (src) return src;
    const guess = (it && it.shape) || (d && guessType(d).shape) || '';
    return badgeSvg(guess) ? guess : 'server';
  };
  const iconUrl = (type) => {
    if (!type) return '';
    if (/^(https?:|data:|\/|assets\/)/.test(type)) return type;
    const svg = badgeSvg(type) || badgeSvg('server');
    return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : '';
  };
  const iconOf = (it, d) => iconUrl(iconTypeOf(it, d));

  // The scan knows which ports answer, not how many the device has. These are
  // starting guesses by shape; a tile keeps its own number once you set one.
  const PORT_GUESS = {
    switch: 24, patchPanel: 24, router: 5, firewall: 4, server: 2, nas: 2, san: 2,
    hypervisor: 2, vm: 1, container: 1, workstation: 1, printer: 1, camera: 1,
    phone: 1, tablet: 1, laptop: 1, tv: 1, iot: 1, accessPoint: 1, modem: 1,
    ups: 2, web: 1, mail: 1, fileShare: 1, backup: 1,
  };

  // The usual port face for a kind of device: the rows and the way it runs.
  // A router shows 2 across by 3 down until a person picks another size.
  const PORT_TABLE_GUESS = { router: { rows: 3, flow: 'h' } };

  // How many ports, in how many rows, and which way the table runs. A table
  // that runs across keeps the rows you typed; one that runs down turns them
  // into columns, so 24 ports in 2 rows is 2 x 12 or 12 x 2.
  function gridFrom(ports, rows, flow) {
    const p = Math.max(1, Math.min(2500, Math.round(Number(ports) || 1)));
    const r = Math.max(1, Math.min(50, Math.round(Number(rows) || 1)));
    const across = Math.max(1, Math.min(50, Math.ceil(p / r)));
    return flow === 'v' ? `${across}x${r}` : `${r}x${across}`;
  }

  // The first rule that matches the name, the PTR record or the maker wins.
  // Specific words come first: a guest called "Wiki (VM)" is a VM, not a host.
  const STENCIL_RULES = [
    ['firewall', /firewall|pfsense|opnsense|fortigate|sophos|untangle|sonicwall/i],
    ['vm', /\bvm\b|virtual.?machine|virtualbox|\bguest\b/i],
    ['hypervisor', /proxmox|esxi|vmware|hyper.?v|xenserver|virtuozzo/i],
    ['container', /docker|kubernetes|\bk8s\b|container|podman|\blxc\b/i],
    ['nas', /\bnas\b|qnap|synology|freenas|truenas|openmediavault|unraid/i],
    ['san', /\bsan\b|storage.?array|netapp|isilon|pure.?storage|\bceph\b/i],
    ['accessPoint', /access.?point|\bap-?\d+\b|\bunifi\b|\bwifi\b|wireless/i],
    ['modem', /modem|fibre.?box|\bonu\b|\bdsl\b/i],
    ['switch', /\bswitch\b|\bsw-?\d+\b/i],
    ['router', /\brouter\b|\bgateway\b|dream.?machine/i],
    ['printer', /printer|scanner|brother|epson|canon|xerox|kyocera|ricoh/i],
    ['camera', /camera|\bcam\b|reolink|hikvision|dahua|\baxis\b|onvif/i],
    ['phone', /\bphone\b|iphone|android|pixel|galaxy|xiaomi|samsung|oneplus|huawei|\bpoco\b/i],
    ['tablet', /ipad|tablet|kindle|surface.?pro/i],
    ['laptop', /laptop|macbook|notebook|thinkpad|chromebook|ideapad/i],
    ['tv', /\btv\b|television|roku|apple.?tv|chromecast|fire.?stick|bravia|\bwebos\b/i],
    ['ups', /\bups\b|\bapc\b|cyberpower|\beaton\b|tripp.?lite/i],
    ['patchPanel', /patch.?panel|\bpatch\b|keystone/i],
    ['iot', /\biot\b|sensor|smart.?plug|thermostat|tasmota|shelly|esp32|esp8266|sonoff|\btuya\b|zigbee/i],
    ['mail', /\bmail\b|\bsmtp\b|imap|exchange|postfix|dovecot/i],
    ['web', /\bweb\b|webserver|\bwww\b|nginx|apache|httpd|wordpress|\biis\b|caddy/i],
    ['fileShare', /\bsmb\b|\bnfs\b|file.?share|samba|\bafp\b|nextcloud|seafile/i],
    ['backup', /backup|veeam|bacula|borg|restic|\bpbs\b/i],
    ['server', /\bserver\b|\bsrv\b|supermicro|poweredge|proliant|\bipmi\b|\bbmc\b/i],
    ['workstation', /desktop|\bpc\b|imac|monitor|display|workstation/i],
  ];

  // A private network answers on .1 at the edge, but a test range may not; the
  // address rule comes last so a name or a maker always wins.
  const GATEWAY_IP = /^(10\.\d+|172\.(1[6-9]|2\d|3[01])|192\.168)\.\d+\.1$/;

  // A port that only one kind of device opens. This beats a maker guess,
  // because it is what the device actually does.
  const PORT_SHAPE = [
    [8006, 'hypervisor'], [9100, 'printer'], [631, 'printer'],
    [554, 'camera'], [8554, 'camera'], [32400, 'tv'],
    [548, 'fileShare'], [2049, 'fileShare'],
  ];

  // Makers sell a kind of thing. A Netgear box is networking, a Dell is a
  // computer, a Synology is storage. This is the third guess, after the words
  // in the name and PTR, and after a port that gives the device away.
  const MAKER_SHAPE = [
    [/\b(hpe|proliant|poweredge|supermicro|inspur)\b/i, 'server'],
    [/synology|qnap|drobo|buffalo|netapp|truenas|freenas|western digital|seagate/i, 'nas'],
    [/brother|epson|canon|xerox|ricoh|kyocera|lexmark/i, 'printer'],
    [/reolink|hikvision|dahua|\baxis\b|amcrest|foscam|uniview|annke/i, 'camera'],
    [/ubiquiti|unifi|aruba|meraki|ruckus/i, 'accessPoint'],
    [/cisco|juniper|extreme networks|mikrotik|zyxel/i, 'switch'],
    [/netgear|tp-?link|d-?link|linksys|trendnet|tenda|mercusys|asus|fritz/i, 'router'],
    [/apple|samsung|xiaomi|oneplus|huawei|oppo|vivo|motorola|google/i, 'phone'],
    [/dell|lenovo|acer|msi|gigabyte|intel|amd|raspberry/i, 'workstation'],
    [/\bapc\b|cyberpower|eaton|tripp/i, 'ups'],
    [/vmware|proxmox|nutanix|citrix/i, 'hypervisor'],
  ];

  // The type of a device and the reason for the guess. '' means no guess, and
  // the tile keeps whatever shape it has.
  function guessType(d) {
    if (!d) return { shape: '', why: '' };
    const words = [d.name, d.ptr].filter(Boolean).join(' ');
    for (const [shape, re] of STENCIL_RULES) if (re.test(words)) return { shape, why: 'the name or PTR' };
    for (const [port, shape] of PORT_SHAPE) if ((d.ports || []).includes(port)) return { shape, why: `port ${port}` };
    const maker = String(vendorOf(d) || '');
    for (const [re, shape] of MAKER_SHAPE) if (maker && re.test(maker)) return { shape, why: `the maker, ${maker}` };
    if (GATEWAY_IP.test(d.ip || '')) return { shape: 'router', why: 'the .1 address' };
    return { shape: '', why: '' };
  }

  const stencilOf = (d) => guessType(d).shape;

  // A shape the scan set follows the device type; a shape you picked stays.
  const scanShape = (it) => !it.shapePicked && (!it.shape || it.shape === 'process' || STENCIL.includes(it.shape));

  // ------------------------------------------------------------------- facts
  // A tile carries what a person asks about a device: who made it, which ports
  // answer, and when it was last seen. The facts sit on a third line of the
  // label, and only while the first two lines are the ones NetCraft wrote.
  // What to call a device. A scan often has no names: the maker, then the last
  // two octets of the MAC, are then the only words that tell devices apart.
  const shortMac = (mac) => {
    const parts = String(mac || '').split(':').filter(Boolean);
    return parts.length >= 2 ? parts.slice(-2).join(':').toLowerCase() : '';
  };

  // The MAC tells the maker when the scan does not. The table is a CSV with a
  // macPrefix and a vendorName column (assets/mac-vendors.csv). The longest
  // prefix wins: MA-S has 9 hex digits, MA-M 7, MA-L 6.
  let MAC_MAP = null;
  let macLoading = false;
  const macHex = (mac) => String(mac || '').replace(/[^0-9a-f]/gi, '').toUpperCase();

  function vendorFromMac(mac) {
    if (!MAC_MAP) return '';
    const hex = macHex(mac);
    for (const len of [9, 7, 6]) {
      if (hex.length < len) continue;
      const name = MAC_MAP.get(hex.slice(0, len));
      if (name) return name;
    }
    return '';
  }

  async function loadMacTable() {
    if (MAC_MAP || macLoading) return;
    macLoading = true;
    try {
      const res = await fetch(new URL('assets/mac-vendors.csv', location.href).href, { cache: 'force-cache' });
      if (!res.ok) return;
      const text = await res.text();
      const map = new Map();
      for (const line of text.split('\n')) {
        const cut = line.indexOf(',');
        if (cut < 1) continue;
        const end = line.indexOf(',', cut + 1);
        const prefix = macHex(line.slice(0, cut));
        const name = (end > 0 ? line.slice(cut + 1, end) : line.slice(cut + 1)).trim();
        if (prefix.length >= 6 && name) map.set(prefix, name);
      }
      if (map.size) MAC_MAP = map;
    } catch { /* no table: the maker from the scan is all we have */ } finally { macLoading = false; }
  }

  // The maker the scan sent, or the one the MAC points at.
  const vendorOf = (d) => (d && d.vendor) || vendorFromMac(d && d.mac);

  const nameOf = (d) => d.name || d.ptr || vendorOf(d) || (d.mac ? `Device ${shortMac(d.mac)}` : d.ip);

  // A time from the server, in milliseconds. PHP sends seconds, some answers
  // send an ISO string, and a few send nothing. One place reads all three, so
  // a poll, a device and the card cannot drift apart.
  const stamp = (v) => {
    if (v == null || v === '') return 0;
    if (typeof v === 'string' && !/^\s*\d+(\.\d+)?\s*$/.test(v)) return Date.parse(v) || 0;
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n < 1e12 ? Math.round(n * 1000) : Math.round(n);
  };

  function ago(ts) {
    const ms = stamp(ts);
    if (!ms) return '';
    const min = Math.round((Date.now() - ms) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return `${min} min ago`;
    const h = Math.round(min / 60);
    if (h < 48) return `${h} h ago`;
    return `${Math.round(h / 24)} d ago`;
  }

  const stateWord = (d) => (d.maint ? 'maintenance'
    : !d.alive ? 'down' : d.status && d.status.ok === false ? 'failing' : 'up');

  // What a tile can show, in the order the map shows it. The scan collects all
  // of it; this list is only about display, and it is kept per browser.
  const DISPLAY_KEY = 'netcraft.display';
  const FIELD_LIST = [
    ['name', 'Name'], ['ip', 'IPv4'], ['v6', 'IPv6'], ['mac', 'MAC'],
    ['maker', 'Maker'], ['ptr', 'PTR'], ['type', 'Type'],
    ['ports', 'Open ports'], ['state', 'State'],
  ];
  const FIELD_IDS = FIELD_LIST.map(([id]) => id);
  const SIZE_LIST = [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']];
  // Where the words go: inside the body, or in a small box under the picture.
  const LABEL_LIST = [['inside', 'Inside the object'], ['box', 'In a box under']];
  const SIZE_H = { small: 120, normal: 156, large: 196 };
  const SIZE_FONT = { small: 10, normal: 11, large: 12 };
  // The standard sizes. Three of them are the tile sizes the panel already
  // uses, so a tile set here keeps in step with a change of the default. The
  // other two fit a tile with a long name, or a compact row.
  const TILE_STD_W = 210;
  const SIZE_STEPS = [
    ['compact', 'Compact', TILE_STD_W, 104, 10],
    ['small', 'Small', TILE_STD_W, 120, 10],
    ['normal', 'Normal', TILE_STD_W, 156, 11],
    ['large', 'Large', TILE_STD_W, 196, 12],
    ['wide', 'Wide', 300, 120, 11],
  ];
  const SIZE_MIN = 48;
  const SIZE_MAX_W = 320;
  const SIZE_MAX_H = 240;
  // The standard size a box is nearest, and whether it is that size at all.
  const nearestSizeName = (w, h) => {
    const W = Number(w) || 0, H = Number(h) || 0;
    let best = 'Normal', bestD = Infinity;
    for (const [, name, sw, sh] of SIZE_STEPS) {
      const d = Math.abs(W - sw) + Math.abs(H - sh);
      if (d < bestD) { bestD = d; best = name; }
    }
    return bestD === 0 ? best : `nearest ${best}`;
  };

  // Text layouts: a template of words for one object, with the place and the
  // size it shows at. A tile can carry several, each in a spot of its own.
  const TEXT_AT = [['inside', 'In the body'], ['box', 'Box under'], ['above', 'Above'], ['below', 'Below']];
  const TEXT_SIZE = [['s', 'S'], ['m', 'M'], ['l', 'L']];
  const TEXT_PX = { s: 9.5, m: 11.5, l: 14 };
  const DEFAULT_TPL = '{name}\n{ipv4}\n{ipv6}\n{mac}\n{ports} · {open} of {total}\n{state}';
  const TEXT_TOKENS = [['{name}', 'Name'], ['{ipv4}', 'IPv4'], ['{ipv6}', 'IPv6'], ['{mac}', 'MAC'],
    ['{ports}', 'Open ports'], ['{open}', 'Open count'], ['{total}', 'Ports in all'],
    ['{type}', 'Type'], ['{state}', 'State'], ['{vendor}', 'Maker'], ['{ptr}', 'PTR']];
  // A port table is rows x columns, any size up to 50 each, the way you make a
  // table in a word processor. 24x2 is a row of 24 pairs; 2x12 is a tall block.
  const PORT_ROWS_MAX = 50;
  // Six steps for a badge. XS is the smallest size that still shows the mark
  // and its words, so nothing goes below it. The rest grow from there.
  const BADGE_SIZES = [['xs', 'XS', 16], ['s', 'S', 21], ['sm', 'SM', 27], ['m', 'M', 33], ['ml', 'ML', 41], ['l', 'L', 52]];
  const BADGE_MIN = BADGE_SIZES[0][2];

  let display = (() => {
    const fallback = { size: 'normal', fields: ['name', 'ip', 'mac', 'v6', 'ports', 'state'], label: 'inside', tpl: '', tsize: 'm' };
    try {
      const raw = JSON.parse(localStorage.getItem(DISPLAY_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return fallback;
      const fields = Array.isArray(raw.fields) ? raw.fields.filter((f) => FIELD_IDS.includes(f)) : [];
      return {
        size: SIZE_H[raw.size] ? raw.size : fallback.size,
        fields: fields.length ? [...new Set(fields)] : fallback.fields,
        label: TEXT_AT.some(([id]) => id === raw.label) ? raw.label : 'inside',
        tpl: typeof raw.tpl === 'string' ? raw.tpl.slice(0, 400) : '',
        tsize: TEXT_SIZE.some(([id]) => id === raw.tsize) ? raw.tsize : 'm',
      };
    } catch { return fallback; }
  })();
  const saveDisplay = () => {
    try { localStorage.setItem(DISPLAY_KEY, JSON.stringify(display)); } catch { /* blocked */ }
  };

  // One line of text for one field, or '' when the device has nothing to say.
  function fieldText(f, d, total, shape) {
    switch (f) {
      case 'name': return nameOf(d);
      case 'ip': return d.ip || '';
      case 'v6': return (d.v6 || []).map((v) => v && v.a).filter(Boolean).join(' ');
      case 'mac': return d.mac ? String(d.mac).toLowerCase() : '';
      case 'maker': return vendorOf(d);
      case 'ptr': return d.ptr || '';
      case 'type': return shape ? (STENCIL_LABEL[shape] || shape) : '';
      case 'ports': {
        const ports = Array.isArray(d.ports) ? d.ports : [];
        return `${ports.join(' ') || 'no ports'}${total > 0 ? ` · ${ports.length} of ${total}` : ''}`;
      }
      case 'state': return stateWord(d);
      default: return '';
    }
  }

  // The fields as a template. When no template is set, this is the default
  // layout, so a tile always has words a person can edit and keep.
  const FIELD_TPL = {
    name: '{name}', ip: '{ipv4}', v6: '{ipv6}', mac: '{mac}', maker: '{vendor}',
    ptr: '{ptr}', type: '{type}', ports: '{ports} · {open} of {total}', state: '{state}',
  };
  const tplOfDisplay = () => String(display.tpl || '')
    || (factsOn ? display.fields : ['name', 'ip']).map((f) => FIELD_TPL[f]).filter(Boolean).join('\n')
    || DEFAULT_TPL;

  // The label is the fields you chose, in your order. Name and IPv4 stay even
  // with facts off, so a tile is never blank.
  function labelFor(d, withFacts, total = 0, shape = '') {
    const fields = withFacts ? display.fields : ['name', 'ip'];
    const lines = fields.map((f) => fieldText(f, d, total, shape)).filter(Boolean);
    return lines.length ? lines.join('\n') : d.ip;
  }

  // One text layout, filled from the record on the tile. A number after a name
  // picks a second address: {ipv4:2}. The scan holds one address per device now,
  // so a second one reads blank until it sends more.
  function textOf(tpl, d, it) {
    const ports = Array.isArray(d && d.ports) ? d.ports : [];
    const type = typeOf(it, d);
    const map = {
      name: nameOf(d),
      ipv4: (d && d.ip) || '',
      ipv6: (d.v6 || []).map((v) => v && v.a).filter(Boolean).join(' ') || 'none',
      mac: d.mac ? String(d.mac).toLowerCase() : 'unknown',
      ports: ports.join(' ') || 'none',
      open: String(ports.length),
      total: String(portsTotal(it, d)),
      type: type ? (STENCIL_LABEL[type] || type) : 'unknown',
      state: it && it.maint ? 'maintenance' : stateWord(d),
      vendor: vendorOf(d) || 'unknown',
      ptr: (d && d.ptr) || 'none',
    };
    return String(tpl || '')
      .replace(/\{([a-z0-9]+)(?::(\d+))?\}/gi, (m, k, n) => {
        if (n && Number(n) > 1) return '';
        const key = String(k).toLowerCase();
        return map[key] !== undefined ? map[key] : m;
      })
      .split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  }

  // What the object is: the type its badge names, or the guess from the scan.
  // The shape is only the role, so a router tile is a hexagon, not a router.
  const typeOf = (it, d) => {
    const b = it && typeof it.badge === 'string' ? it.badge : '';
    if (b.startsWith('type:')) return b.slice(5);
    return stencilOf(d) || '';
  };

  // Open ports over the total. A tile's own number wins over the guess.
  const portsTotal = (it, d) => {
    const open = Array.isArray(d && d.ports) ? d.ports.length : 0;
    const own = Number(it && it.portTotal);
    const guess = Number.isFinite(own) && own > 0 ? Math.round(own) : (PORT_GUESS[typeOf(it, d)] || 0);
    // A total under the number already open would read as nonsense.
    return Math.max(open, guess);
  };

  // A facts line carries a middot or a word NetCraft uses. Words that look like
  // neither are yours, and paint leaves them alone.
  const FACTS_LOOK = / · |\bports?\b|last seen|not seen|checks failing/;
  const LINE_PORTS = /^(no ports|\d[\d ]*)( · \d+ of \d+)?$/;

  // True while every line is one NetCraft could have written for this device;
  // your own words make the label yours, and paint leaves it alone. The older
  // three-line form counts too, so an old board updates.
  function labelIsOurs(it, d) {
    const lines = String(it.label || '').split('\n');
    if (!lines[0]) return false;
    const allowed = new Set();
    // The record on the tile is the older one at this point, so a label written
    // by an earlier poll still counts as NetCraft's own.
    const recs = [it.maint ? { ...d, maint: true } : d,
      it.facts && { ...it.facts, maint: Boolean(it.maint) }].filter(Boolean);
    for (const rec of recs) {
      for (const [id] of FIELD_LIST) {
        const t = fieldText(id, rec, portsTotal(it, rec), it.shape);
        if (t) allowed.add(t);
      }
    }
    if (lines.every((l) => allowed.has(l) || LINE_PORTS.test(l))) return true;
    return lines.length === 3 && lines[0] === nameOf(d) && lines[1] === d.ip && FACTS_LOOK.test(lines[2]);
  }

  // A new label from the record. A name a person gave stays on the first line;
  // every line below it follows the network.
  function relabel(it, d) {
    // A name a person gave is the name the tile shows, even when the scan has
    // one of its own.
    const rec = { ...d, ...(it.maint ? { maint: true } : {}), ...(it.title ? { name: it.title } : {}) };
    const full = labelFor(rec, factsOn, portsTotal(it, rec), typeOf(it, d));
    if (!it.titlePicked) return full;
    const body = full.split('\n').slice(1).join('\n');
    const title = String(it.label || '').split('\n')[0] || '';
    return title + (body ? `\n${body}` : '');
  }

  // --------------------------------------------------------------- view flags
  function readFlag(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : v === '1';
    } catch { return fallback; }
  }
  const writeFlag = (key, on) => {
    try { localStorage.setItem(key, on ? '1' : '0'); } catch { /* blocked */ }
  };

  let factsOn = readFlag('netcraft.facts', true); // facts on the tiles
  let platesOn = readFlag('netcraft.plates', true); // the title plate above a tile

  const LEAN_KEY = 'netcraft.lean';
  // Lean view: the map only. ?net=1 turns it on, ?net=0 off; the menu keeps the
  // choice for the next visit.
  let leanOn = (() => {
    try {
      const q = new URLSearchParams(location.search).get('net');
      if (q !== null) { writeFlag(LEAN_KEY, q === '1'); return q === '1'; }
      return readFlag(LEAN_KEY, false);
    } catch { return false; }
  })();

  function applyLean() {
    document.body.classList.toggle('net-lean', leanOn);
  }

  // ------------------------------------------------------------- the panel
  const css = `
  #nc-panel{position:fixed;right:78px;bottom:64px;width:300px;z-index:1700;background:var(--panel,#fff);
    color:var(--ink,#1b1a19);border:1px solid var(--line,#d8d5cd);border-radius:12px;
    box-shadow:0 14px 38px rgba(0,0,0,.22);font:13px/1.45 "Segoe UI",system-ui,sans-serif;
    max-height:calc(100dvh - 176px)}
  #nc-body{max-height:calc(100dvh - 236px);overflow-y:auto}
  /* The panel clears the right-edge sliders, and on a phone it uses the width. */
  @media (max-width:640px){
    #nc-panel{left:8px;right:48px;width:auto;bottom:72px;max-height:calc(100dvh - 200px)}
    #nc-body{max-height:calc(100dvh - 260px)}
  }
  #nc-panel header{display:flex;align-items:center;gap:8px;padding:9px 12px;border-bottom:1px solid var(--line,#e4e1d8)}
  #nc-panel header b{font-size:13.5px;letter-spacing:.2px}
  #nc-dot{width:8px;height:8px;border-radius:50%;background:#9a9a9a}
  #nc-min{margin-left:auto;border:0;background:none;cursor:pointer;color:inherit;font-size:16px;line-height:1;padding:2px 6px}
  #nc-body{padding:10px 12px 12px}
  #nc-panel[data-min="1"] #nc-body{display:none}
  .nc-state{color:var(--dim,#6b6a66);margin-bottom:8px;word-break:break-word}
  /* A monitor dashboard in one row: the state counts, each a door to the list. */
  .nc-counts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:0 0 9px}
  .nc-count{display:flex;align-items:center;gap:4px;padding:5px 6px;border:1px solid var(--line,#e2ded4);
    border-radius:8px;background:#f6f4ee;color:#6b6a66;cursor:pointer;font:inherit;text-align:left}
  .nc-count:hover{background:#eeebe3}
  .nc-count i{width:7px;height:7px;border-radius:50%;background:#9a9a9a;flex:none}
  .nc-count b{font-size:14px;line-height:1;color:#1b1a19;font-variant-numeric:tabular-nums}
  .nc-count span{font-size:9px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;margin-left:auto;color:#8a8984}
  .nc-count.st-down{background:#fbeeee;border-color:#ecd3d3}
  .nc-count.st-down i{background:#c24545}
  .nc-count.st-down b{color:#a83232}
  .nc-count.st-failing{background:#fdf7e6;border-color:#eadfbd}
  .nc-count.st-failing i{background:#d29a2a}
  .nc-count.st-failing b{color:#94660f}
  .nc-count.st-maintenance{background:#faf5e5;border-color:#e6dcb8}
  .nc-count.st-maintenance i{background:#c9a13a}
  .nc-count.st-maintenance b{color:#7d6115}
  .nc-count.st-up{background:#eef7f0;border-color:#d5e7da}
  .nc-count.st-up i{background:#2f8f5b}
  .nc-count.st-up b{color:#1d6b45}
  .nc-row{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0}
  .nc-row button{background:var(--panel-2,#f2f0ea);color:inherit;border:1px solid var(--line,#d8d5cd);
    border-radius:7px;padding:5px 10px;cursor:pointer;font:inherit}
  .nc-row button.main{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  /* A button that is one mark. Its name shows on a hover and to a screen
     reader, so a row of marks stays short and clear. */
  .nc-row button.nc-ico{width:34px;height:30px;padding:0;display:inline-grid;place-items:center}
  button.nc-ico{position:relative;padding:0;display:inline-grid;place-items:center;cursor:pointer}
  button.nc-ico svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.7;
    stroke-linecap:round;stroke-linejoin:round}
  .nc-row button.nc-ico:hover{filter:brightness(.96)}
  button.nc-ico:disabled{opacity:.45;cursor:default;filter:none}
  .nc-row button.nc-ico[aria-pressed="true"]{border-color:#2f6f4f;box-shadow:inset 0 0 0 1px #2f6f4f}
  /* The count on a mark: "set 3 sizes". */
  button.nc-ico .nc-n{position:absolute;right:-4px;top:-5px;min-width:15px;height:15px;border-radius:8px;
    background:#2f6f4f;color:#fff;font:600 9.5px/15px system-ui,sans-serif;text-align:center;padding:0 3px;pointer-events:none}
  /* The first day a port was seen, under the open ports. */
  .nc-seen{margin:4px 0 0;font-size:11px;color:#6d6a61;line-height:1.4}
  body[data-surface="black"] .nc-seen{color:#aaa69c}
  /* The size of a tile, in the card: a quiet line that opens the Size window. */
  .nc-size-line{display:inline-flex;align-items:center;gap:4px;margin:0 0 8px;padding:3px 9px;
    border:1px solid #dcd8cd;border-radius:7px;background:#f6f4ee;color:#1b1a19;font:inherit;font-size:11.5px;cursor:pointer}
  .nc-size-line b{font-variant-numeric:tabular-nums}
  .nc-size-line:hover{background:#efece3}
  .nc-size-lock{color:#8a6a1a;font-weight:600}
  /* A port speed row: the number, a set of speed chips, the plug and the
     duplex. The chips are marks that stay on, so a port can list 100M/1G/10G. */
  .nc-speed-chips{display:flex;flex-wrap:wrap;gap:3px}
  .nc-speed-chip{border:1px solid #d8d5cd;background:#fff;color:#3d3b36;border-radius:6px;
    padding:2px 6px;font:inherit;font-size:10.5px;line-height:1.35;cursor:pointer}
  .nc-speed-chip:hover{background:#f1eee7}
  .nc-speed-chip.on{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  .nc-speed-chip.on[aria-pressed="true"]{box-shadow:none}
  /* A checkbox row in the Size window. */
  .nc-cfgrow{display:flex;align-items:center;gap:7px;margin:6px 0;font-size:12px;cursor:pointer}
  .nc-cfgfile{display:flex;gap:6px;margin:6px 0 2px}
  .nc-cfgfile button.nc-ico{width:34px;height:30px}
  /* A file picker with a mark in place of the browser button. */
  .nc-filelabel{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border:1px solid #c9c5b9;
    border-radius:7px;background:#f4f2ec;color:#1b1a19;font-size:12px;cursor:pointer}
  .nc-filelabel:hover{background:#e9e6dd}
  .nc-filelabel svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.7;
    stroke-linecap:round;stroke-linejoin:round}
  /* Marks in the card, a window foot and the fan bar. */
  .acts button.nc-ico,.nc-gapply button.nc-ico,.nc-fan-bar button.nc-ico{width:32px;height:29px;padding:0}
  .nc-card-quick button.nc-ico{width:28px;height:24px;padding:0}
  .nc-host-view.nc-ico{width:30px;height:26px;padding:0}
  .nc-gapply button.nc-ico .nc-n{right:-5px;top:-6px}
  /* The name of a mark on a touch screen, after a press and hold. */
  .nc-tip{position:fixed;z-index:9999;background:#1b1a19;color:#fff;padding:4px 8px;border-radius:6px;
    font:11.5px/1.35 system-ui,sans-serif;pointer-events:none;max-width:190px;text-align:center;
    box-shadow:0 4px 14px rgba(0,0,0,.25)}
  .nc-tip[hidden]{display:none}
  /* A small mark, for the quick row of the card. */
  button.nc-ico.sm{width:28px;height:24px}
  button.nc-ico.sm svg{width:14px;height:14px}
  .nc-hint{color:var(--dim,#8a8984);font-size:11.5px;margin:8px 0 0}
  .nc-ver{font-size:10.5px;font-weight:600;letter-spacing:.2px;padding:1px 5px;border-radius:5px;
    color:#2f4a3a;background:#dfeede;border:1px solid #c3ddc2;cursor:default}
  .nc-bad{color:#b23b3b}
  .nc-facts{margin:9px 0 0;padding:8px 10px;border:1px solid var(--line,#e4e1d8);border-radius:8px;background:var(--panel-2,#f7f5f0)}
  .nc-facts h4{margin:0 0 5px;font-size:12.5px}
  .nc-facts div{display:flex;justify-content:space-between;gap:10px;font-size:11.5px;line-height:1.5}
  .nc-facts div span:first-child{color:var(--dim,#7a7974);flex:0 0 auto}
  .nc-facts div span:last-child{text-align:right;word-break:break-word}
  .nc-type{display:flex;align-items:center;gap:8px;margin:8px 0 0;padding-top:7px;border-top:1px solid var(--line,#e4e1d8);font-size:11.5px}
  .nc-type>span{color:var(--dim,#7a7974)}
  .nc-type-sel{flex:1;min-width:0;padding:3px 6px;border:1px solid var(--line,#d8d5cd);border-radius:6px;
    background:var(--panel,#fff);color:inherit;font:inherit}
  .nc-list{max-height:150px;overflow:auto;margin:6px 0 0;padding:0;list-style:none;border-top:1px solid var(--line,#e4e1d8)}
  .nc-list li{display:flex;align-items:center;gap:6px;padding:4px 0;font-size:11.5px;border-bottom:1px solid var(--line,#efede6)}
  .nc-list li span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-list li button{padding:2px 7px;font-size:11px}
  .nc-more{color:var(--dim,#8a8984);font-size:11px;margin:8px 0 0}
  .nc-disp{margin:10px 0 0;padding-top:8px;border-top:1px solid var(--line,#e4e1d8);font-size:11.5px}
  .nc-disp summary{cursor:pointer;color:var(--dim,#7a7974);user-select:none}
  .nc-scan{margin:8px 0 0;font-size:11.5px}
  .nc-scan summary{cursor:pointer;color:var(--dim,#7a7974);user-select:none}
  .nc-scan .nc-field{display:flex;align-items:center;gap:8px;margin-top:6px}
  .nc-scan .nc-field span{flex:0 0 52px;color:var(--dim,#6b6a66)}
  .nc-scan input{flex:1;min-width:0;padding:4px 6px;border:1px solid var(--line,#d8d5cd);border-radius:6px;
    background:var(--panel,#fff);color:inherit;font:inherit}
  /* One address range: from, to, and a remove button. */
  .nc-scan .nc-arow{display:flex;align-items:center;gap:5px;margin-top:5px}
  .nc-scan .nc-arow span{flex:0 0 auto;color:var(--dim,#6b6a66)}
  .nc-scan .nc-arow button{flex:0 0 24px;height:24px;padding:0;line-height:1;
    border:1px solid var(--line,#d8d5cd);border-radius:6px;background:var(--panel-2,#f2f0ea);color:inherit;cursor:pointer;font:inherit}
  .nc-scan .nc-row input{flex:1;min-width:0}
  /* The port sets and the saved groups, as one chip for each. */
  .nc-chips{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0 2px}
  .nc-chips button{padding:3px 8px;border:1px solid var(--line,#d8d5cd);border-radius:999px;
    background:var(--panel-2,#f2f0ea);color:inherit;font:inherit;font-size:11px;cursor:pointer}
  .nc-chips button.on{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  .nc-chips .grp{display:flex;align-items:center;gap:3px}
  .nc-chips .grp button.x{width:20px;height:20px;padding:0;border-radius:50%;font-size:11px;line-height:1}
  .nc-size{display:flex;align-items:center;gap:8px;margin:8px 0 6px}
  .nc-size>span{color:var(--dim,#7a7974)}
  .nc-size-sel{flex:1;padding:3px 6px;border:1px solid var(--line,#d8d5cd);border-radius:6px;
    background:var(--panel,#fff);color:inherit;font:inherit}
  .nc-fields{list-style:none;margin:0;padding:0}
  .nc-fields li{display:flex;align-items:center;gap:6px;padding:2px 0}
  .nc-fields li span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-fields li button{width:22px;height:20px;padding:0;line-height:1;border:1px solid var(--line,#d8d5cd);
    border-radius:5px;background:var(--panel-2,#f2f0ea);color:inherit;cursor:pointer;font:inherit}
  .nc-fields li input{margin:0}
  /* One button for each step, S M L, wherever a size is chosen. */
  .nc-sml{display:flex;gap:3px;flex-wrap:wrap}
  .nc-sml button{min-width:26px;height:24px;padding:0 6px;border:1px solid var(--line,#d8d5cd);
    border-radius:6px;background:var(--panel-2,#f2f0ea);color:inherit;cursor:pointer;font:inherit;font-size:11.5px}
  .nc-sml button.on{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  .nc-size.top{align-items:flex-start}
  .nc-size.top > span{padding-top:2px}
  .nc-grid-box{display:flex;flex-direction:column;gap:6px;margin-top:4px}
  .nc-grid-head{display:flex;align-items:center;gap:6px}
  .nc-grid-note{flex:1;font-size:11px;color:var(--dim,#6b6a66)}
  .nc-grid-head button{min-width:34px;height:22px;border:1px solid var(--line,#d8d5cd);border-radius:6px;
    background:var(--panel-2,#f2f0ea);color:inherit;cursor:pointer;font:inherit;font-size:11px}
  .nc-grid-head button.on{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  .nc-speeds{margin:6px 0 0;border:1px solid #e4e1d8;border-radius:8px;max-height:200px;overflow:auto;background:#fff}
  .nc-speed-row{display:flex;align-items:center;gap:6px;padding:4px 8px;border-bottom:1px solid #f0ede4;font-size:11.5px}
  .nc-speed-row:last-child{border-bottom:0}
  .nc-speed-row b{flex:0 0 44px;font-family:ui-monospace,Consolas,monospace;font-weight:600}
  .nc-speed-row select{flex:1;min-width:0;padding:2px 4px;border:1px solid #d8d5cd;border-radius:5px;
    background:#fff;color:inherit;font:inherit;font-size:11px}
  .nc-speed-row select:last-child{flex:0 0 82px}
  /* A port square with a speed says so on a hover. */
  .box-ports span[title]{pointer-events:auto;cursor:help}
  .nc-grid-nums{display:flex;align-items:center;gap:10px;font-size:11px;color:var(--dim,#6b6a66);flex-wrap:wrap}
  .nc-grid-nums label{display:flex;align-items:center;gap:5px}
  .nc-grid-lbl{color:var(--dim,#6b6a66)}
  .nc-grid-nums input{width:54px;padding:2px 4px;border:1px solid var(--line,#d8d5cd);border-radius:5px;
    background:var(--panel,#fff);color:inherit;font:inherit}
  .nc-texts{display:flex;flex-direction:column;gap:8px;margin-top:6px}
  .nc-trow{padding:7px 8px;border:1px solid var(--line,#e4e1d8);border-radius:8px;background:var(--panel-2,#f7f5f0)}
  .nc-trow .l1{display:flex;align-items:center;gap:6px;margin-bottom:5px}
  .nc-trow .l1 select{flex:1;min-width:0;padding:3px 6px;border:1px solid var(--line,#d8d5cd);border-radius:6px;background:var(--panel,#fff);color:inherit;font:inherit}
  .nc-tpl{width:100%;box-sizing:border-box;padding:5px 6px;border:1px solid var(--line,#d8d5cd);border-radius:6px;
    background:var(--panel,#fff);color:inherit;font:11.5px/1.45 ui-monospace,Menlo,Consolas,monospace;resize:vertical}
  .nc-toks{display:flex;flex-wrap:wrap;gap:3px;margin-top:5px}
  .nc-toks button{padding:1px 6px;border:1px solid var(--line,#d8d5cd);border-radius:5px;
    background:var(--panel,#fff);color:inherit;cursor:pointer;font:inherit;font-size:10.5px}
  .nc-toks button:hover{border-color:#2f6f4f;color:#2f6f4f}
  .nc-addall{margin:6px 0 0;background:#2f6f4f;border:1px solid #2f6f4f;color:#fff;
    border-radius:7px;padding:5px 10px;cursor:pointer;font:inherit}
  .nc-facts[hidden],.nc-unplaced[hidden]{display:none}
  /* View or Edit: two doors, one panel. View reads; Edit writes. */
  .nc-modes{display:flex;gap:2px;margin:6px 0 3px;padding:2px;background:#262c33;border-radius:7px}
  .nc-mode{flex:1 1 0;border:0;background:transparent;color:#a9b3ab;font:inherit;font-size:11.5px;
    padding:3px 0;border-radius:5px;cursor:pointer}
  .nc-mode:hover{color:#e6ebe7}
  .nc-mode.on{background:#f4f2ec;color:#1e2a24;font-weight:600}
  .nc-mode-note{font-size:10px;line-height:1.35;color:#8f9a92;margin:0 0 4px}
  .nc-mode-body[hidden]{display:none}
  #nc-panel .nc-mode-body .nc-row{margin:3px 0}
  /* A labelled door: icon and word together. */
  #nc-panel .nc-pillbtn{display:inline-flex;align-items:center;gap:4px;width:auto;min-width:0;min-height:24px;
    padding:3px 7px;border:1px solid #3a4249;background:#2a3138;color:#dfe5e0;border-radius:7px;
    font:inherit;font-size:10.5px;line-height:1.2;cursor:pointer}
  #nc-panel .nc-pillbtn svg{width:13px;height:13px;flex:0 0 auto}
  #nc-panel .nc-pillbtn .nc-pill-t{white-space:nowrap}
  #nc-panel .nc-pillbtn:hover{background:#333b43;border-color:#4a545c}
  #nc-panel .nc-pillbtn[aria-pressed="true"]{border-color:#7fae8e}
  #nc-panel .nc-pillbtn[disabled]{opacity:.45;cursor:default}
  /* A window of its own: the scan, the defaults, the import and the
     properties of one object. The panel only launches them. */
  .nc-win{position:fixed;left:16px;bottom:52px;width:390px;max-height:72vh;display:flex;flex-direction:column;
    background:var(--panel,#fff);color:var(--ink,#1b1a19);border:1px solid var(--line,#d8d5cd);border-radius:12px;
    box-shadow:0 18px 48px rgba(0,0,0,.3);font:13px/1.45 "Segoe UI",system-ui,sans-serif}
  .nc-win[hidden]{display:none}
  #nc-win-properties{top:96px;bottom:auto;max-height:58vh}
  .nc-win header{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid var(--line,#e4e1d8)}
  .nc-win header b{font-size:13px}
  .nc-win-sp{flex:1}
  .nc-win header .x{border:0;background:none;color:inherit;font-size:18px;line-height:1;cursor:pointer;padding:0 4px}
  .nc-win-body{padding:10px 12px 12px;overflow:auto;min-height:0}
  .nc-win-body h5{margin:12px 0 4px;font-size:11px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim,#6b6a66)}
  @media (max-width:640px){ .nc-win{left:8px;right:8px;width:auto;bottom:8px;max-height:76vh} }

  /* A text badge is a place to write: click it, and the words open. */
  .box-badge.kind-title{pointer-events:auto;cursor:text}
  #nc-badge-edit{position:fixed;z-index:2200;display:flex;flex-direction:column;gap:3px;padding:6px 7px 5px;
    border-radius:9px;background:#fff;color:#1b1a19;border:1px solid #c9c5bb;
    box-shadow:0 10px 26px rgba(0,0,0,.28);font:13px/1.35 "Segoe UI",system-ui,sans-serif}
  #nc-badge-edit input{width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #b9b5aa;border-radius:6px;
    font:600 12.5px "Segoe UI",system-ui,sans-serif;background:#fff;color:#1b1a19}
  #nc-badge-edit input:focus{outline:2px solid #2f7d5a}
  #nc-badge-edit .nc-badge-acts{display:flex;gap:5px}
  #nc-badge-edit .nc-badge-acts button{flex:1;border:1px solid #b9b5aa;background:#f4f2ec;color:#1b1a19;
    border-radius:6px;padding:3px 6px;font:inherit;font-size:11px;cursor:pointer}
  #nc-badge-edit .nc-badge-acts button:hover{background:#e9e6dd}

  /* A name box over a tile: the words that are yours, not the scan's facts. */
  #nc-name-wrap{position:fixed;z-index:2100;display:flex;flex-direction:column;gap:3px;padding:7px 8px 6px;
    border-radius:9px;background:#fff;color:#1b1a19;border:1px solid #c9c5bb;box-shadow:0 10px 26px rgba(0,0,0,.28);
    font:13px/1.35 "Segoe UI",system-ui,sans-serif}
  #nc-name-wrap input{width:100%;box-sizing:border-box;padding:5px 7px;border:1px solid #b9b5aa;border-radius:6px;
    font:600 13.5px "Segoe UI",system-ui,sans-serif;background:#fff;color:#1b1a19}
  #nc-name-wrap input:focus{outline:2px solid #2f7d5a;outline-offset:0}
  .nc-name-hint{color:#6b6a66;font-size:11px}

  /* The status screen: the whole network, readable on a phone or a gadget. */
  #nc-status{position:fixed;inset:0;z-index:2000;display:flex;flex-direction:column;background:#fbfaf7;color:#1b1a19;
    font:14px/1.45 "Segoe UI",system-ui,sans-serif}
  #nc-status[hidden]{display:none}
  #nc-status header{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px;
    border-bottom:1px solid #e2ded4;background:#f4f2ec}
  #nc-status header b{font-size:16px}
  .nc-st-sum{color:#6b6a66;font-size:12.5px}
  .nc-st-tools{margin-left:auto;display:flex;gap:6px;align-items:center}
  .nc-st-tools .nc-st-view{max-width:104px}
  .nc-st-tools select,.nc-st-tools button{padding:5px 9px;border:1px solid #d0ccc1;border-radius:7px;
    background:#fff;color:inherit;font:inherit;font-size:12.5px;cursor:pointer}
  .nc-st-close{font-size:18px;line-height:1;padding:1px 9px 3px}
  .nc-st-q{min-width:180px;padding:5px 8px;border:1px solid #d0ccc1;border-radius:7px;
    background:#fff;color:inherit;font:inherit;font-size:12.5px}
  .nc-st-body{flex:1;overflow:auto;padding:8px 12px 28px;display:flex;flex-direction:column;gap:3px}
  .nc-st-row{display:grid;grid-template-columns:96px 118px 1fr auto;gap:10px;align-items:center;
    padding:8px 9px;border-radius:8px;cursor:pointer;border-bottom:1px solid #f0ede4}
  .nc-st-row:last-child{border-bottom:0}
  .nc-st-row:nth-child(even){background:#fbfaf6}
  .nc-st-row:hover{background:#f1eee7}
  .nc-st-row:focus-visible{outline:2px solid #2f7d5a;outline-offset:-2px}
  .nc-st-chip{display:inline-flex;align-items:center;gap:5px;font-weight:700;font-size:11px;
    letter-spacing:.4px;text-transform:uppercase}
  .nc-st-chip i{width:8px;height:8px;border-radius:50%;background:#9a9a9a;display:inline-block}
  .nc-st-row{font-size:13px}
  .nc-st-chip.st-up{color:#1d6b45}
  .nc-st-chip.st-up i{background:#2f8f5b}
  .nc-st-chip.st-down{color:#a83232}
  .nc-st-chip.st-down i{background:#c24545}
  .nc-st-chip.st-failing{color:#9a6a12}
  .nc-st-chip.st-failing i{background:#d29a2a}
  .nc-st-chip.st-maintenance{color:#8a6a1a}
  .nc-st-chip.st-maintenance i{background:#c9a13a}
  .nc-st-ip{font-family:ui-monospace,Consolas,monospace;font-size:13.5px;font-weight:600}
  .nc-st-name{font-weight:600;overflow:hidden;text-overflow:ellipsis}
  .nc-st-sub{display:block;font-weight:400;color:#6b6a66;font-size:12px}
  .nc-st-extra{color:#6b6a66;font-size:12px;text-align:right}
  @media (max-width:640px){
    .nc-st-row{grid-template-columns:auto 1fr;gap:3px 10px;padding:9px 6px;border-bottom:1px solid #eeeae0}
    .nc-st-extra{grid-column:1 / -1;text-align:left}
    .nc-st-name{font-weight:600}
    .nc-st-tools{width:100%;margin-left:0;justify-content:flex-start;flex-wrap:wrap}
    .nc-st-q{flex:1 1 100%}
  }

  .nc-port-modes{display:flex;gap:6px;margin:2px 0 4px}
  .nc-port-modes button{flex:1;border:1px solid var(--line,#d8d5cd);background:var(--panel-2,#f4f2ec);color:inherit;
    border-radius:8px;padding:6px 8px;cursor:pointer;font:inherit;font-size:12px}
  .nc-port-modes button:hover{background:#e9e6dd}
  .nc-port-modes button.on{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  .nc-port-hint{margin:0 0 6px;font-size:11px;color:var(--dim,#6d6a61)}
  .nc-port-note{margin:0 0 6px;font-size:11.5px;color:var(--dim,#6d6a61)}
  .nc-port-count{margin:0 0 6px;font-size:11.5px;font-weight:600;color:var(--ink,#1b1a19)}
  /* A small panel that follows the pointer over a device tile. */
  #nc-hover{position:fixed;z-index:2700;width:236px;background:#fff;color:#1b1a19;border:1px solid #c9c5b9;
    border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,.22);padding:8px 10px;
    font:12px/1.5 "Segoe UI",system-ui,sans-serif;pointer-events:auto}
  #nc-hover[hidden]{display:none}
  #nc-hover b{display:block;font-size:12.5px;margin-bottom:3px}
  #nc-hover .r{display:flex;justify-content:space-between;gap:10px;color:#6d6a61}
  #nc-hover .r span:last-child{color:#1b1a19;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:140px}
  #nc-hover .hint{display:block;margin-top:5px;font-size:10.5px;color:#9a988f}
  #nc-hover.pinned{pointer-events:auto}
  #nc-hover .h-head{display:flex;align-items:center;gap:6px;margin:0 0 3px}
  #nc-hover .h-head b{flex:1;margin:0}
  #nc-hover .h-btn{pointer-events:auto;width:18px;height:18px;padding:0;border:1px solid #c9c5b9;border-radius:6px;
    background:#f4f2ec;color:#6d6a61;font:11px/1 "Segoe UI",system-ui,sans-serif;cursor:pointer;flex:none}
  #nc-hover .h-btn:hover{background:#e9e6dd;color:#1b1a19}
  #nc-hover .h-btn.on{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  /* The ports of the card: a press opens the page or copies the address. */
  #nc-hover .h-ports{display:flex;flex-wrap:wrap;gap:3px;justify-content:flex-end;max-width:150px}
  #nc-hover .h-port{border:1px solid #d8d5cd;background:#f6f4ee;color:#1b1a19;border-radius:5px;
    padding:0 4px;font:10.5px/1.7 ui-monospace,Consolas,monospace;cursor:pointer}
  #nc-hover .h-port:hover{background:#e9e6dd;border-color:#c9c5b9}
  #nc-hover .h-port.copied{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  #nc-hover .h-none{font-size:11px;color:#9a988f}
  /* A hold on a port opens this small menu: open, copy or scan. */
  #nc-port-menu{position:fixed;z-index:2900;min-width:212px;background:#fff;color:#1b1a19;border:1px solid #c9c5b9;
    border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,.22);padding:4px;
    font:12.5px/1.5 "Segoe UI",system-ui,sans-serif}
  #nc-port-menu[hidden]{display:none}
  #nc-port-menu .pm-head{padding:4px 8px 3px;font:10.5px/1.4 ui-monospace,Consolas,monospace;color:#9a988f}
  #nc-port-menu button{display:flex;align-items:center;gap:7px;width:100%;padding:5px 8px;border:0;border-radius:7px;
    background:transparent;color:#1b1a19;font:inherit;text-align:left;cursor:pointer}
  #nc-port-menu button:hover{background:#f0ede4}
  #nc-port-menu button[disabled]{color:#b3b0a8;cursor:default;background:transparent}
  #nc-port-menu .pm-ico{width:14px;flex:none;text-align:center;color:#6d6a61}
  /* The board name on the map: this board is one section of the network. */
  #nc-section{position:absolute;left:50%;top:8px;transform:translateX(-50%);z-index:6;max-width:min(320px,40vw);margin:0;padding:4px 9px;
    border:1px solid #d8d5cd;border-radius:8px;background:rgba(255,255,255,.92);color:#4a483f;
    font:600 11.5px/1.5 "Segoe UI",system-ui,sans-serif;text-align:left;cursor:pointer;
    overflow:hidden;text-overflow:ellipsis;white-space:nowrap;backdrop-filter:blur(4px)}
  #nc-section:hover{background:#fff;color:#1b1a19;border-color:#c9c5b9}
  #nc-section[hidden]{display:none}
  /* A tile that the keyboard reached: one clear ring, in the same green. */
  .box.nc-kb{outline:3px solid #2f6f4f;outline-offset:4px}
  /* The import preview: the first rows, before any of them join. */
  .nc-imp-preview{margin:0 0 8px;border:1px solid #e4e1d8;border-radius:8px;background:#faf9f5;
    max-height:150px;overflow:auto;font:11px/1.5 ui-monospace,Consolas,monospace;color:#3c3a35}
  /* The import preview, as a card: the rows stay inside the window. */
  .nc-imp-box{margin:6px 0 0;border:1px solid #e4e1d8;border-radius:9px;overflow:hidden;background:#fff}
  .nc-imp-line{margin:0;padding:6px 9px;border-bottom:1px solid #e4e1d8;color:#6d6a61;background:#f6f4ee}
  .nc-imp-row{display:grid;grid-template-columns:66px minmax(52px,1fr) 72px 38px minmax(66px,1.1fr) 14px;gap:5px;padding:5px 9px;
    border-bottom:1px solid #f0ede4}
  .nc-imp-row:last-child{border-bottom:0}
  .nc-imp-row:nth-child(even){background:#fbfaf6}
  .nc-imp-row.nc-imp-head{background:#f6f4ee;border-bottom:1px solid #e4e1d8}
  @media (max-width:560px){
    /* A phone keeps every cell and swipes the card sideways. */
    .nc-imp-box{overflow-x:auto}
    .nc-imp-row,.nc-imp-line{min-width:390px}
  }
  .nc-imp-row .chg{color:#2f6f4f;white-space:normal;line-height:1.35}
  .nc-imp-row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-imp-row .warn{color:#a8661f;text-align:center;font-weight:700;cursor:help}
  .nc-imp-row.has-warn{background:#fdf6e8}
  .nc-imp-line .warn-count{color:#8a5a12;font-weight:600}
  .nc-imp-head{color:#8a8984}
  /* The host map: a dense grid of every device, as a monitor dashboard shows it. */
  #nc-hosts{position:fixed;left:16px;right:78px;top:56px;bottom:52px;z-index:1750;display:flex;flex-direction:column;
    background:#fff;color:#1b1a19;border:1px solid #c9c5b9;border-radius:12px;box-shadow:0 18px 48px rgba(0,0,0,.28);
    font:13px/1.45 "Segoe UI",system-ui,sans-serif;overflow:hidden}
  #nc-hosts[hidden]{display:none}
  #nc-hosts header{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px;
    border-bottom:1px solid #e4e1d8;background:#faf9f5}
  #nc-hosts header b{font-size:14px}
  #nc-host-count{color:#6d6a61;font-size:12px}
  .nc-host-by{display:flex;align-items:center;gap:6px;font-size:11.5px;color:#6d6a61}
  .nc-host-by select{padding:3px 6px;border:1px solid #d8d5cd;border-radius:6px;background:#fff;color:#1b1a19;font:inherit;font-size:11.5px}
  .nc-legend{display:flex;gap:9px;align-items:center;margin-left:auto;font-size:11px;color:#6d6a61}
  .nc-legend span{display:inline-flex;align-items:center;gap:4px}
  .nc-legend i{width:8px;height:8px;border-radius:50%;display:inline-block;background:#9a9a9a}
  .nc-legend i.st-down{background:#c24545}
  .nc-legend i.st-failing{background:#d29a2a}
  .nc-legend i.st-maintenance{background:#c9a13a}
  .nc-legend i.st-up{background:#2f8f5b}
  .nc-host-close{margin-left:2px;width:26px;height:26px;border:1px solid #d8d5cd;border-radius:7px;background:#fff;
    color:#6d6a61;font-size:15px;line-height:1;cursor:pointer}
  .nc-host-close:hover{background:#f0ede4;color:#1b1a19}
  #nc-host-body{flex:1;overflow:auto;padding:8px 14px 18px;background:#fff}
  .nc-host-group h3{display:flex;justify-content:space-between;gap:10px;margin:12px 0 6px;font-size:12px;color:#4a483f}
  .nc-host-group h3 span{font-weight:400;color:#8a8984}
  .nc-grid{display:grid;grid-template-columns:repeat(auto-fill,22px);gap:3px}
  .nc-cell{width:22px;height:20px;padding:0;border:0;background:#8fae9a;cursor:pointer;
    clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)}
  .nc-cell:hover{filter:brightness(1.18);transform:scale(1.12)}
  .nc-cell.st-down{background:#d05c5c}
  .nc-cell.st-failing{background:#dfb04f}
  .nc-cell.st-maintenance{background:#cdb36b}
  .nc-cell.st-up{background:#7fbf95}
  .nc-cell.off{background:#e2ded4}
  .nc-host-view{padding:3px 8px;border:1px solid #d8d5cd;border-radius:6px;background:#fff;color:#1b1a19;font:inherit;font-size:11.5px;cursor:pointer}
  .nc-host-view:hover{background:#f0ede4}
  .nc-grid.icons{grid-template-columns:repeat(auto-fill,30px);gap:4px}
  .nc-cell.icon{width:30px;height:27px;display:flex;align-items:center;justify-content:center}
  .nc-cell.icon img{width:76%;height:76%;object-fit:contain;background:#fff;border-radius:50%;padding:1px;box-shadow:0 0 0 1px rgba(0,0,0,.1)}
  #nc-host-tip{position:fixed;z-index:1900;max-width:260px;padding:7px 9px;border:1px solid #c9c5b9;border-radius:8px;
    background:#fff;color:#1b1a19;box-shadow:0 8px 24px rgba(0,0,0,.18);font:11.5px/1.4 "Segoe UI",system-ui,sans-serif;
    display:flex;flex-direction:column;gap:2px;pointer-events:none}
  #nc-host-tip[hidden]{display:none}
  #nc-host-tip b{font-size:12.5px}
  #nc-host-tip span{color:#6d6a61}
  #nc-host-tip .tip-portal{color:#2f6f4f}
  #nc-iconboard{position:fixed;left:16px;right:78px;top:56px;bottom:52px;z-index:1740;display:flex;flex-direction:column;
    background:#fff;color:#1b1a19;border:1px solid #c9c5b9;border-radius:12px;box-shadow:0 18px 48px rgba(0,0,0,.28);overflow:hidden;
    font:13px/1.45 "Segoe UI",system-ui,sans-serif}
  #nc-iconboard[hidden]{display:none}
  #nc-iconboard header{display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid #e4e1d8;background:#faf9f5}
  #nc-iconboard header b{font-size:14px}
  #nc-iconboard-count{color:#6d6a61;font-size:12px}
  #nc-iconboard-body{flex:1;overflow:auto;display:flex;align-items:center;justify-content:center;padding:16px;background:#fff}
  .nc-ib-stage{position:relative}
  .nc-ib-cell{position:absolute;display:flex;align-items:center;justify-content:center;padding:0;border:1px solid #d8d5cd;border-radius:6px;
    background:#f7f5ef;cursor:pointer;overflow:hidden}
  .nc-ib-cell img{width:70%;height:70%;object-fit:contain}
  .nc-ib-cell.st-down{background:#fdeaea;border-color:#d05c5c}
  .nc-ib-cell.st-failing{background:#fdf6e3;border-color:#dfb04f}
  .nc-ib-cell.st-maintenance{background:#fdf6e3;border-color:#cdb36b}
  .nc-ib-cell.st-up{background:#eef7f1;border-color:#7fbf95}
  .nc-ib-cell:hover{filter:brightness(1.05);box-shadow:0 2px 8px rgba(0,0,0,.15)}
  .nc-merge-box{margin-top:8px}
  .nc-merge-line{display:flex;align-items:center;gap:6px;padding:3px 0;font-size:11.5px;border-bottom:1px solid #f0ede4}
  .nc-merge-line b{flex:none;max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-merge-line span{color:#6d6a61;flex:none}
  .nc-merge-line i{font-style:normal;color:#2f6f4f;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  /* The merge table is a card of its own: a line, a radius, padding on every
     side and a quiet stripe, so the rows read as a table and not as text to
     the edge of the window. */
  .nc-mt{width:100%;border-collapse:separate;border-spacing:0;margin-top:8px;font-size:11px;
    border:1px solid #e4e1d8;border-radius:9px;overflow:hidden;background:#fff}
  .nc-mt th{background:#f6f4ee;color:#6d6a61;font-size:10px;text-transform:uppercase;letter-spacing:.4px;
    text-align:left;padding:7px 9px;border-bottom:1px solid #e4e1d8;font-weight:600}
  .nc-mt td{padding:7px 9px;border-bottom:1px solid #eee9df;vertical-align:top}
  .nc-mt tbody tr:nth-child(even) td{background:#fbfaf6}
  .nc-mt tbody tr:last-child td{border-bottom:0}
  .nc-mt .nc-mt-ico{width:24px}
  .nc-mt .nc-mt-match{width:44px}
  .nc-mt-ico img{width:20px;height:20px;object-fit:contain;display:block}
  .nc-mt-ico i{display:block;width:8px;height:8px;border-radius:50%;background:#d8d5cd;margin-top:6px}
  .nc-mt .mono{font-family:ui-monospace,Consolas,monospace;font-size:10.5px}
  .nc-mt-name b{display:block;font-weight:600;max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-mt-sub{display:block;font-style:normal;font-family:ui-monospace,Consolas,monospace;font-size:9.5px;color:#8a8984;
    max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-mt-fields{color:#2f6f4f}
  .nc-dns-out{margin-top:8px;border:1px solid #e4e1d8;border-radius:8px;overflow:hidden}
  .nc-dns-row{display:flex;gap:8px;align-items:center;padding:6px 9px;border-bottom:1px solid #eee9df;font-size:11.5px}
  .nc-dns-row:last-child{border-bottom:0}
  .nc-dns-out .nc-dns-row:nth-child(even),.nc-portal-list .nc-portal-row:nth-child(even),
  .nc-subnet-out .nc-sub-row:nth-child(even){background:#fbfaf6}
  .nc-dns-row b{flex:none;width:44px;font-size:10px;color:#6d6a61}
  .nc-dns-row span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-dns-row i{font-style:normal;color:#8a8984;font-size:10px}
  .nc-dns-who{display:flex;flex-direction:column;gap:2px;padding:6px 8px;border-top:1px solid #e4e1d8;font-size:11px;color:#6d6a61}
  .nc-dns-who b{color:#1b1a19;font-size:11px}
  /* Fill by: one view of the map, with its own key. */
  .nc-fillrow{display:flex;align-items:center;gap:6px;margin:0 0 9px;font-size:11.5px;color:#6d6a61}
  .nc-fillrow select{flex:1;min-width:0;font:inherit;padding:3px 5px;border:1px solid #d8d5cd;border-radius:6px;
    background:#fff;color:#1b1a19}
  .nc-fill-legend{display:flex;gap:4px;flex-wrap:wrap}
  .nc-fill-legend span{display:inline-flex;align-items:center;gap:3px;font-size:10px;color:#6d6a61}
  .nc-fill-legend i{width:9px;height:9px;border-radius:3px;border:1px solid rgba(0,0,0,.12)}
  /* Group and connect: one setting, or one run of links, for many tiles. */
  .nc-grow{display:flex;align-items:center;gap:6px;padding:4px 0;font-size:12px;border-bottom:1px solid #f0ede4}
  .nc-grow[hidden]{display:none}
  .nc-grow > span.k{flex:0 0 84px;color:#6d6a61}
  .nc-grow select,.nc-grow input[type=number]{font:inherit;font-size:11.5px;padding:3px 5px;border:1px solid #d8d5cd;
    border-radius:6px;background:#fff;color:#1b1a19;min-width:0}
  .nc-grow input[type=checkbox]{margin:0;flex:0 0 auto}
  .nc-grow .nc-grow-kids{display:flex;gap:5px;flex-wrap:wrap;min-width:0;align-items:center}
  .nc-glist{margin:4px 0 8px;font-size:11px;color:#6d6a61;line-height:1.5}
  .nc-gapply{margin-top:9px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .nc-gapply .main{background:#2f6f4f;border:1px solid #2f6f4f;color:#fff;border-radius:7px;padding:6px 12px;
    font:inherit;cursor:pointer}
  .nc-gapply .main:disabled{opacity:.55;cursor:default}
  /* Standard sizes: one press fixes a tile that a copy left at an odd size. */
  .nc-sizes{display:flex;flex-direction:column;gap:2px;margin:4px 0 6px}
  .nc-sizerow{display:flex;align-items:center;gap:7px;padding:5px 4px;border-bottom:1px solid #f0ede4;font-size:12px;cursor:pointer}
  .nc-sizerow input{margin:0}
  .nc-sizerow .lab{flex:0 0 74px;font-weight:600}
  .nc-sizerow .dim{color:#8a8984;font-family:ui-monospace,Consolas,monospace;font-size:10.5px}
  .nc-sizecustom{display:flex;gap:6px;align-items:center;margin:2px 0 6px;font-size:11.5px;color:#6d6a61}
  .nc-sizecustom input[type=number]{width:74px;font:inherit;padding:3px 5px;border:1px solid #d8d5cd;border-radius:6px}
  .nc-odd{color:#8a6a12}
  .nc-copyboards{display:flex;flex-direction:column;gap:4px;margin:6px 0}
  .nc-copyboard{display:flex;justify-content:space-between;align-items:center;gap:8px;text-align:left;
    font:inherit;padding:6px 9px;border:1px solid #d8d5cd;border-radius:8px;background:#fff;cursor:pointer}
  .nc-copyboard:hover{background:#f6f4ee}
  .nc-copyboard .dim{color:#8a8984;font-size:11px}
  /* A locked size shows a small padlock in the corner of the tile. */
  .box.size-locked::after{content:'🔒';position:absolute;left:4px;bottom:3px;font-size:10px;line-height:1;
    opacity:.72;pointer-events:none}
  /* A lookup inside the device card, and the probe report. */
  .nc-card-dns{margin:2px 0 0}
  .nc-card-dns:empty{display:none}
  .nc-card-dns .nc-dns-row{padding:3px 0;border-bottom:1px solid #eee9df}
  .nc-card-dns .nc-dns-row b{width:34px}
  .nc-probe-out{font-size:11.5px;color:#2f4a3a;background:#f6f4ee;border:1px solid #e4e1d8;border-radius:7px;
    padding:6px 8px;min-height:16px;white-space:pre-wrap;word-break:break-word;margin-top:6px}
  /* The six service checks of a device. */
  .nc-chk-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin:2px 0 6px}

  .nc-chk-ip{color:#6b756d;font-size:11.5px}
  .nc-chk-sum{margin-left:auto;font-size:11px;color:#2f4a3a;background:#eef4ef;border:1px solid #d6e3d9;border-radius:9px;padding:1px 7px}
  .nc-chk-all{border:1px solid #cfd8d1;background:#eef4ef;color:#1e2a24;border-radius:6px;font:inherit;font-size:11px;
    padding:0 9px;height:24px;min-height:0;line-height:22px;cursor:pointer;white-space:nowrap}
  .nc-chk-table{display:flex;flex-direction:column;margin:6px 0}
  .nc-chk-row{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;padding:5px 0;border-bottom:1px solid #eee9df}

  .nc-chk-what{flex:1;min-width:110px;color:#7b847d;font-size:10.5px}
  .nc-chk-in{flex:1 1 140px;min-width:100px;font:inherit;font-size:11px;border:1px solid #e4e1d8;border-radius:6px;
    background:#fff;padding:3px 6px;color:#1e2a24}
  .nc-chk-run{border:1px solid #cfd8d1;background:#f6f4ee;border-radius:6px;font:inherit;font-size:11px;
    padding:0 8px;height:20px;min-height:0;line-height:18px;cursor:pointer;white-space:nowrap}
  .nc-chk-res{flex:1 1 100%;font-size:10.5px;color:#7b847d;padding-left:80px;word-break:break-word}
  .nc-chk-res.ok{color:#2e7d4f}
  .nc-chk-res.bad{color:#b23b3b}
  /* The rack: a U grid, a mount with its state, and a patch gutter. */
  .nc-rack-head{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:2px 0 6px}
  .nc-rack-name{font:inherit;font-size:12px;font-weight:600;color:#1e2a24;border:1px solid #e4e1d8;
    border-radius:6px;background:#fff;padding:3px 6px;min-width:120px;max-width:190px}
  .nc-rack-head select{font:inherit;font-size:11px;border:1px solid #e4e1d8;border-radius:6px;background:#fff;padding:3px 4px}
  .nc-rack-u{width:46px;font:inherit;font-size:11px;border:1px solid #e4e1d8;border-radius:6px;background:#fff;padding:3px 4px}
  .nc-rack-w{font-size:10px;color:#7b847d}
  .nc-rack-scroll{max-height:430px;overflow:auto;border:1px solid #e4e1d8;border-radius:8px;background:#fbfaf6}
  .nc-rack-body{display:flex;align-items:stretch;min-width:300px}
  .nc-rack-facewrap{flex:1;min-width:0;padding:4px 4px 4px 26px}
  .nc-rack-face{position:relative}
  .nc-rack-line{position:absolute;left:0;right:0;border-top:1px solid #e6e1d6}
  .nc-rack-line.five{border-top-color:#c9c3b4}
  .nc-rack-unum{position:absolute;left:-22px;top:3px;width:18px;text-align:right;font-size:8.5px;color:#8a938b}
  .nc-rack-m{position:absolute;box-sizing:border-box;border:1px solid #9aa;border-radius:4px;padding:1px 4px;
    text-align:left;overflow:hidden;cursor:pointer;display:flex;flex-direction:column;align-items:flex-start;
    justify-content:flex-start;line-height:1.15;font:inherit;color:#1e2a24;min-height:8px}
  .nc-rack-m b{font-size:9.5px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;padding-right:10px}
  .nc-rack-head button{height:24px;min-height:0;padding:0 9px;font:inherit;font-size:11px;line-height:22px;border:1px solid #cfd8d1;
    border-radius:6px;background:#f6f4ee;color:#1e2a24;cursor:pointer;white-space:nowrap}
  .nc-rack-m .sub{font-size:8px;color:#4c564e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
  .nc-rack-m .dot{position:absolute;right:3px;top:3px;width:5px;height:5px;border-radius:50%}
  .nc-rack-patch{flex:0 0 28px;margin-right:2px}
  .nc-rack-form,.nc-rack-patchform{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:6px;margin:8px 0}
  .nc-rack-form .nc-type,.nc-rack-patchform .nc-type{display:flex;flex-direction:column;align-items:stretch;gap:2px;font-size:10px;color:#6b756d}
  .nc-rack-form select,.nc-rack-patchform select{font:inherit;font-size:11px;border:1px solid #e4e1d8;border-radius:6px;
    background:#fff;padding:3px 4px;color:#1e2a24;min-width:0}
  .nc-rack-patchform .nc-chk-in{min-width:0}
  .nc-rack-list{display:flex;flex-direction:column;gap:2px;max-height:150px;overflow:auto;margin:4px 0}
  .nc-rack-item{display:flex;align-items:center;gap:6px;font-size:11px;padding:3px 4px;border-bottom:1px solid #eee9df}
  .nc-rack-item b{min-width:72px;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-rack-item span{flex:1;color:#6b756d;font-size:10.5px;word-break:break-word}
  .nc-rack-item select{font:inherit;font-size:10.5px;border:1px solid #e4e1d8;border-radius:5px;background:#fff;padding:1px 2px}
  .nc-rack-x{border:0;background:transparent;color:#b23b3b;font-size:14px;line-height:1;cursor:pointer;padding:0 3px}
  .nc-rack-pick{font-size:10.5px;color:#4c564e;margin:4px 0}
  /* The window has a light body in the dark skin too, so its words are dark. */
  #nc-win-rack .nc-rack-head button,#nc-win-rack .nc-rack-m,#nc-win-rack .nc-rack-m b,
  #nc-win-rack .nc-rack-name,#nc-win-rack .nc-rack-u,#nc-win-rack .nc-rack-unum,
  #nc-win-rack .nc-rack-head button,#nc-win-rack .nc-rack-form select,#nc-win-rack .nc-rack-patchform select,
  #nc-win-rack .nc-rack-item b,#nc-win-rack .nc-rack-item select,#nc-win-rack .nc-chk-in{color:#1e2a24}
  #nc-win-rack .nc-rack-m .sub,#nc-win-rack .nc-rack-w,#nc-win-rack .nc-rack-item span,
  #nc-win-rack .nc-sub-note{color:#5b665e}
  /* The dark skin sets a light text fill on every input. These windows are
     light, so the fill is dark again. */
  #nc-win-rack input,#nc-win-rack select,#nc-win-checks input,#nc-win-checks select{
    -webkit-text-fill-color:#1e2a24;color:#1e2a24;background:#fff;border-color:#e4e1d8}
  #nc-win-checks .nc-chk-head b,#nc-win-checks .nc-chk-row b,#nc-win-checks .nc-chk-in,
  #nc-win-checks .nc-chk-run,#nc-win-checks .nc-chk-all{color:#1e2a24}
  #nc-win-checks .nc-chk-ip,#nc-win-checks .nc-chk-what,#nc-win-checks .nc-sub-note{color:#5b665e}
  #nc-win-checks .nc-chk-head b,#nc-win-checks .nc-chk-row b{color:#1e2a24 !important;-webkit-text-fill-color:#1e2a24 !important}
  #nc-win-checks .nc-chk-res.ok{color:#2e7d4f}
  #nc-win-checks .nc-chk-res.bad{color:#b23b3b}
  /* The dark skin paints words by text fill, which does not follow color. */
  #nc-win-checks,#nc-win-checks *,#nc-win-rack,#nc-win-rack *{-webkit-text-fill-color:currentColor}
  .nc-rack-pick:empty{display:none}
  /* Zones, services and traffic: light windows in the dark skin. */
  #nc-win-zone,#nc-win-services,#nc-win-traffic,#nc-win-zone *,#nc-win-services *,#nc-win-traffic *{
    -webkit-text-fill-color:currentColor}
  #nc-win-zone .nc-type span,#nc-win-services .nc-type span,#nc-win-traffic .nc-type span{color:#5b665e}
  #nc-win-zone input,#nc-win-traffic input,#nc-win-zone select,#nc-win-traffic select{
    -webkit-text-fill-color:#1e2a24;color:#1e2a24;background:#fff;border:1px solid #e4e1d8;border-radius:6px;padding:3px 6px;font:inherit;font-size:11px}
  #nc-win-zone .nc-chk-all,#nc-win-services .nc-chk-all,#nc-win-traffic .nc-chk-all{color:#1e2a24}
  .nc-risk-line{display:block;width:100%;text-align:left;border:0;background:transparent;font:inherit;
    font-size:10.5px;line-height:1.35;color:#f0a0a0;padding:0 0 2px;margin:0;cursor:pointer}
  .nc-risk-line:hover{text-decoration:underline}
  .nc-risk-line[hidden]{display:none}
  /* A live pip: one on each tile that answers, one in the panel, one in View. */
  .nc-pip{position:absolute;top:5px;left:5px;width:7px;height:7px;border-radius:50%;background:#46b06d;
    box-shadow:0 0 0 0 rgba(70,176,109,.6);z-index:3;pointer-events:none;
    animation:nc-live-beat 2.6s ease-out infinite}
  .nc-pip.ack{animation:nc-live-ack .55s ease-out 3, nc-live-beat 2.6s ease-out .55s infinite}
  @keyframes nc-live-beat{0%{box-shadow:0 0 0 0 rgba(70,176,109,.55)}70%{box-shadow:0 0 0 7px rgba(70,176,109,0)}100%{box-shadow:0 0 0 0 rgba(70,176,109,0)}}
  @keyframes nc-live-ack{0%{transform:scale(1)}45%{transform:scale(1.7)}100%{transform:scale(1)}}
  .nc-live-line{display:flex;align-items:center;gap:5px;width:100%;border:0;background:transparent;
    font:inherit;font-size:10.5px;line-height:1.35;color:#a9b3ab;text-align:left;padding:0 0 2px;margin:0;cursor:pointer}
  .nc-live-line[data-live="1"]{color:#9fd9b2}
  .nc-live-pip{width:7px;height:7px;border-radius:50%;background:#5b675f;flex:0 0 auto}
  .nc-live-line[data-live="1"] .nc-live-pip{background:#5fca8a;animation:nc-live-beat 2.4s ease-out infinite}
  #nc-dev .nc-pulse{display:flex;align-items:flex-start;gap:7px;margin:3px 0}
  #nc-dev .nc-pulse-pip{width:10px;height:10px;border-radius:50%;background:#8b948c;flex:0 0 auto;margin-top:3px}
  #nc-dev .nc-pulse-pip[data-tone="ok"]{background:#3aa267;animation:nc-live-beat 2.2s ease-out infinite}
  #nc-dev .nc-pulse-pip[data-tone="warn"]{background:#c9932f}
  #nc-dev .nc-pulse-pip[data-tone="bad"]{background:#c0504d}
  #nc-dev .nc-pulse-pip.beat{animation:nc-live-ack .6s ease-out infinite}
  .nc-pulse-main{min-width:0;flex:1 1 auto}
  .nc-pulse-line{margin:0;font-size:10.5px;color:var(--dim,#6d6a61)}
  .nc-pulse-rows{display:flex;flex-direction:column;gap:1px;margin-top:2px}
  .nc-pulse-row{display:flex;gap:5px;align-items:baseline;font-size:10.5px;color:var(--ink,#1b1a19)}
  .nc-pulse-row i{width:6px;height:6px;border-radius:50%;background:#9aa39c;flex:0 0 auto}
  .nc-pulse-row.ok i{background:#3aa267}
  .nc-pulse-row.bad i{background:#c0504d}
  .nc-pulse-row b{font-weight:600;min-width:38px}
  .nc-pulse-count{margin:2px 0 0;font-size:10px;color:#8f9a92}
  #nc-dev .nc-pulse-count{color:#6d6a61}
  #nc-dev .nc-pulse-off{margin:2px 0 0;font-size:10px;color:#a05a2c}
  #nc-win-pulseall,#nc-win-pulsehist{width:min(520px,calc(100vw - 28px));max-height:80vh}
  .nc-pulse-open{background:none;border:0;padding:0;text-align:left;cursor:pointer;text-decoration:underline dotted;text-underline-offset:2px}
  #nc-win-pulsehist .nc-pulse-count{color:#5b665e}
  #nc-win-pulsehist .nc-pulse-list{display:flex;flex-direction:column;gap:2px;margin-top:6px;max-height:320px;overflow:auto}
  #nc-win-pulsehist .nc-pulse-row{display:flex;gap:6px;align-items:baseline;font-size:11px;color:#1e2a24;padding:2px 0;border-bottom:1px solid #eeeae0}
  #nc-win-pulsehist .nc-pulse-row i{width:7px;height:7px;border-radius:50%;background:#9aa39c;flex:0 0 auto}
  #nc-win-pulsehist .nc-pulse-row.ok i{background:#3aa267}
  #nc-win-pulsehist .nc-pulse-row.warn i{background:#c9932f}
  #nc-win-pulsehist .nc-pulse-row.bad i{background:#c0504d}
  #nc-win-pulsehist .nc-pulse-row b{min-width:110px;font-weight:600}
  #nc-win-pulsehist .nc-pulse-row span{color:#5b665e}
  #nc-win-pulseall .nc-pulse-count{color:#5b665e}
  #nc-win-pulseall .nc-pulse-list{display:flex;flex-direction:column;gap:2px;margin-top:6px;max-height:300px;overflow:auto}
  #nc-win-pulseall .nc-pulse-row{display:flex;gap:6px;align-items:baseline;font-size:11px;color:#1e2a24;padding:2px 0;border-bottom:1px solid #eeeae0}
  #nc-win-pulseall .nc-pulse-row i{width:7px;height:7px;border-radius:50%;background:#9aa39c;flex:0 0 auto}
  #nc-win-pulseall .nc-pulse-row.ok i{background:#3aa267}
  #nc-win-pulseall .nc-pulse-row.warn i{background:#c9932f}
  #nc-win-pulseall .nc-pulse-row.bad i{background:#c0504d}
  #nc-win-pulseall .nc-pulse-row b{min-width:110px;font-weight:600}
  #nc-win-pulseall .nc-pulse-row span{color:#5b665e}
  .nc-view-pip{width:7px;height:7px;border-radius:50%;background:#b9b3a6;flex:0 0 auto;align-self:center}
  .nc-view-pip.vc-up{background:#46b06d;animation:nc-live-beat 2.4s ease-out infinite}
  .nc-view-pip.vc-failing{background:#c9932f}
  .nc-view-pip.vc-down{background:#c0504d}
  .nc-view-pip.vc-maint{background:#b8862f}
  .nc-view-pip.vc-zone{background:#9aa39c}
  @media (prefers-reduced-motion: reduce){.nc-pip,.nc-pip.ack,.nc-live-pip,.nc-pulse-pip,.nc-view-pip{animation:none !important}}
  /* The overall map: a card for each board, and one line in the panel. */
  .nc-maps-line{display:block;width:100%;text-align:left;border:0;background:transparent;font:inherit;
    font-size:10.5px;line-height:1.35;padding:2px 0 3px;margin:0;color:#5b665e;cursor:pointer}
  .nc-maps-line[hidden]{display:none}
  .nc-maps-line[data-tone="bad"]{color:#9b3b38}
  .nc-maps-line[data-tone="warn"]{color:#8a6a12}
  .box[data-bcard="1"] .nc-bcard{position:absolute;inset:0;display:flex;flex-direction:column;gap:4px;
    padding:9px 10px 8px;pointer-events:none;border-radius:8px;overflow:hidden}
  .nc-bcard .nc-btop{display:flex;align-items:center;gap:6px;min-height:14px;font-size:10.5px;
    color:#3f4a43;border-bottom:1px solid #e9e5da;padding-bottom:3px}
  .nc-bcard .nc-btop b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1 1 auto;min-width:0}
  .nc-bcard .nc-btime{margin-left:auto;color:#8a938b;font-size:9.5px;white-space:nowrap;overflow:hidden}
  .nc-btone{width:8px;height:8px;border-radius:50%;flex:0 0 auto;background:#4f9d6b}
  .nc-btone[data-tone="bad"]{background:#c0504d}
  .nc-btone[data-tone="warn"]{background:#c9932f}
  .nc-bmini{display:block;width:100%;flex:1 1 auto;min-height:28px}
  .nc-bempty{margin:auto;font-size:10px;color:#8a938b;text-align:center}
  .nc-bfoot{display:flex;align-items:baseline;gap:6px;justify-content:space-between;font-size:9.5px;line-height:1.3}
  .nc-bwarn{color:#5b665e;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .nc-bwarn[data-tone="bad"]{color:#9b3b38}
  .nc-bwarn[data-tone="warn"]{color:#8a6a12}
  .nc-bhint{color:#9aa39c;flex:0 0 auto}
  .nc-brow{display:flex;gap:6px;align-items:baseline;font-size:10.5px;padding:1px 0;color:#b9c3bb}
  .nc-brow i{width:6px;height:6px;border-radius:50%;background:#9aa39c;flex:0 0 auto}
  .nc-brow[data-tone="bad"] i{background:#e08580}
  .nc-brow[data-tone="warn"] i{background:#d8b25e}
  #nc-win-layout{width:min(680px,calc(100vw - 28px));max-height:84vh}
  #nc-win-layout .nc-win-body{background:#fbfaf6;color:#1e2a24}
  #nc-win-layout .nc-more,#nc-win-layout .nc-sub-note{color:#5b665e}
  .nc-lay-flow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:6px 0 8px}
  .nc-lay-step{display:flex;flex-direction:column;gap:2px;border:1px solid #e4e1d8;border-radius:8px;background:#fff;padding:6px 8px}
  .nc-lay-step b{font-size:11px;color:#1e2a24}
  .nc-lay-step span{font-size:10px;line-height:1.35;color:#5b665e}
  .nc-lay-master{margin:3px 0 6px;font-size:11px;color:#2f6f4f;font-weight:600}
  .nc-lay-tag{display:inline-block;margin-left:5px;padding:0 4px;border-radius:4px;background:#e7efe9;
    color:#2f6f4f;font-size:8.5px;font-style:normal;font-weight:700;letter-spacing:.04em;text-transform:uppercase;vertical-align:1px}
  .nc-lay-tag[data-tag="primary"]{background:#e8eef4;color:#33566f}
  .nc-lay-tag[data-tag="layout"]{background:#efeee8;color:#6b6a60}
  .nc-lay-row[data-tone="bad"] .nc-lay-tag{background:#f8e3e2;color:#8f3a37}
  .nc-lay-tag[data-tag="room"]{background:#eef4ef;color:#3f6b52}
  .nc-lay-tag[data-tag="rack"]{background:#f1eee5;color:#6d5a33}
  .nc-lay-clearact{color:#8f3a37}
  .nc-lay-roles{display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin:2px 0 6px;font-size:10.5px}
  .nc-lay-rolecap{color:#5b665e;font-weight:600}
  .nc-lay-role{border:1px solid #d6d2c6;background:#fff;color:#3f4a43;border-radius:6px;
    padding:3px 8px;font:inherit;font-size:10.5px;cursor:pointer}
  .nc-lay-role.on{background:#e7efe9;border-color:#8db59d;color:#235d40;font-weight:600}
  .nc-lay-role:disabled{opacity:.55;cursor:default}
  .nc-lay-rolelock{color:#8a8984;font-size:10px;margin-left:2px}
  .nc-lay-filter{display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin:8px 0 4px}
  .nc-lay-filtercap{color:#3f4a43;font-size:10px;font-weight:700;letter-spacing:.04em;
    text-transform:uppercase;margin-right:3px}
  .nc-lay-filter-btn{border:1px solid #d6d2c6;background:#fff;color:#3f4a43;border-radius:999px;
    padding:2px 8px;font:inherit;font-size:10px;cursor:pointer}
  .nc-lay-filter-btn.on{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  .nc-lay-count{margin-left:auto;color:#8a8984;font-size:10px}
  .nc-lay-hidden{color:#8f3a37;font-size:10px}
  /* The filter is a view: a hidden card is still on the map. */
  body.nc-lf-trouble .box[data-bcard="1"][data-nctone="ok"]{display:none!important}
  body.nc-lf-gaps .box[data-bcard="1"][data-ncgaps="0"]{display:none!important}
  .nc-lib-restore{background:#2f6f4f!important;border-color:#2f6f4f!important;color:#fff!important}
  .nc-lay-acts{display:flex;flex-wrap:wrap;gap:5px;margin:4px 0 8px}
  .nc-lay-acts button{font:inherit;font-size:11px;padding:4px 8px;border-radius:6px;cursor:pointer}
  #nc-win-layout .nc-chk-all{background:#2f6f4f;border:1px solid #2f6f4f;color:#fff}
  #nc-win-layout .nc-tr-show{background:#f4f2ec;border:1px solid #c9c5b9;color:#1e2a24}
  #nc-win-layout h5{color:#3f4a43;margin:7px 0 3px}
  .nc-lay-list{display:flex;flex-direction:column;border:1px solid #e4e1d8;border-radius:8px;background:#fff;max-height:190px;overflow:auto}
  .nc-lay-row{display:grid;grid-template-columns:10px minmax(70px,1fr) minmax(0,2fr) auto;gap:7px;align-items:center;
    padding:5px 8px;border-bottom:1px solid #f0ede4;font-size:10.5px}
  .nc-lay-row:last-child{border-bottom:0}
  .nc-lay-dot{width:7px;height:7px;border-radius:50%;background:#4f9d6b}
  .nc-lay-row[data-tone="bad"] .nc-lay-dot{background:#c0504d}
  .nc-lay-row[data-tone="warn"] .nc-lay-dot{background:#c9932f}
  .nc-lay-name{font-weight:600;color:#1e2a24;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-lay-sum{color:#5b665e;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-lay-open{font:inherit;font-size:10px;padding:2px 7px;border:1px solid #c9c5b9;border-radius:5px;
    background:#f7f5ef;color:#1e2a24;cursor:pointer}
  .nc-lay-open:disabled{color:#8a938b;border-style:dashed;cursor:default}
  .nc-lay-probs{display:flex;flex-direction:column;gap:2px}
  .nc-lay-prob{display:flex;gap:6px;align-items:baseline;font-size:10.5px;padding:3px 6px;border-radius:5px;background:#fdf6e8}
  .nc-lay-prob[data-tone="bad"]{background:#fdeaea}
  .nc-lay-prob[data-tone="info"]{background:#f4f3ee}
  .nc-lay-prob[data-tone="info"] i{background:#9aa39c}
  .nc-lay-prob i{width:6px;height:6px;border-radius:50%;background:#c9932f;flex:0 0 auto}
  .nc-lay-prob[data-tone="bad"] i{background:#c0504d}
  .nc-lay-prob b{min-width:80px;color:#1e2a24}
  .nc-lay-prob span{color:#5b665e}
  .nc-lay-clear{margin:2px 0;font-size:10.5px;color:#5b665e}
  .nc-probe-state{display:block;width:100%;text-align:left;border:0;background:transparent;font:inherit;
    font-size:10.5px;line-height:1.35;color:#a9b3ab;padding:0 0 2px;margin:0;cursor:pointer}
  .nc-probe-state[data-s="up"]{color:#7fd39a}
  .nc-probe-state[data-s="down"]{color:#f0a0a0}
  .nc-digest[data-risk="1"]{color:#f0a0a0}
  /* The library and discovery windows: light, with dark fields. */
  #nc-win-library,#nc-win-discover,#nc-win-view,#nc-win-pulseall,#nc-win-pulsehist,#nc-win-layout{-webkit-text-fill-color:currentColor}
  /* These windows have a light body, also on the black board skin. */
  #nc-win-library .nc-win-body,#nc-win-discover .nc-win-body,#nc-win-view .nc-win-body,#nc-win-pulseall .nc-win-body,#nc-win-pulsehist .nc-win-body,#nc-win-layout .nc-win-body{background:#fbfaf6;color:#1e2a24}
  #nc-win-library{width:min(560px,calc(100vw - 28px))}
  #nc-win-view{width:min(640px,calc(100vw - 28px));max-height:82vh}
  #nc-win-view .nc-win-body h5{color:#3f4a43}
  .nc-view-shot{display:flex;align-items:center;justify-content:center;min-height:90px;max-height:360px;overflow:hidden;
    background:#1b1a19;border:1px solid #d8d5cd;border-radius:8px;padding:4px}
  .nc-view-img{display:block;max-width:100%;max-height:410px;height:auto;border-radius:4px}
  .nc-view-cap{margin:3px 0 0;font-size:10px;color:#6b756d}
  .nc-view-wait{margin:0;padding:24px 10px;color:#cfd6d0;font-size:11px;text-align:center}
  .nc-view-acts{margin:5px 0 3px}
  .nc-view-legend{display:flex;flex-wrap:wrap;gap:8px;font-size:10.5px;color:#3f4a43;margin:2px 0 4px}
  .nc-view-count{display:inline-flex;align-items:center;gap:4px}
  .nc-view-count i{width:9px;height:9px;border-radius:50%;display:inline-block}
  .nc-view-count.vc-up i{background:#4f9d6b}
  .nc-view-count.vc-failing i{background:#c9932f}
  .nc-view-count.vc-down i{background:#c0504d}
  .nc-view-count.vc-maint i{background:#b8862f}
  .nc-view-disp{display:flex;flex-direction:column;gap:3px}
  .nc-view-disp label{display:flex;align-items:center;gap:6px;font-size:11px;color:#5b665e}
  .nc-view-disp select{flex:0 1 150px}
  .nc-view-facts{margin:2px 0 0;font-size:10px;color:#6b756d}
  .nc-view-list{display:flex;flex-direction:column;max-height:190px;overflow:auto;border:1px solid #e4e1d8;
    border-radius:7px;background:#fff}
  .nc-view-row{display:flex;align-items:baseline;gap:6px;padding:3px 7px;border-bottom:1px solid #eee9df;font-size:10.5px;color:#1e2a24}
  .nc-view-row:last-child{border-bottom:0}
  .nc-view-row b{font-size:11px;flex:0 1 auto;min-width:80px}
  .nc-view-row .n{flex:0 1 auto;color:#3f4a43}
  .nc-view-row em{flex:1 1 120px;font-style:normal;color:#6b756d;text-align:right}
  #nc-win-library input,#nc-win-library textarea,#nc-win-library select,
  #nc-win-discover input,#nc-win-view select{-webkit-text-fill-color:#1e2a24;color:#1e2a24;background:#fff;border:1px solid #e4e1d8;
    border-radius:6px;padding:3px 6px;font:inherit;font-size:11px;flex:0 0 auto}
  #nc-win-library .nc-lib-field input{height:26px}
  #nc-win-library .nc-lib-field textarea{height:110px}
  #nc-win-library .nc-lib-field > span,#nc-win-library .nc-lib-cap,#nc-win-library .nc-sub-note,
  #nc-win-library .nc-more,#nc-win-discover .nc-sub-note,#nc-win-discover .nc-more,
  #nc-win-discover .nc-disc-meta,#nc-win-library .nc-lib-meta{color:#5b665e}
  #nc-win-library .nc-chk-all,#nc-win-discover .nc-chk-all,#nc-win-view .nc-chk-all,#nc-win-pulseall .nc-chk-all{background:#2f6f4f;border:1px solid #2f6f4f;
    border-radius:6px;color:#fff;font:inherit;font-size:11px;padding:4px 8px;cursor:pointer}
  #nc-win-library .nc-chk-all[disabled]{background:#e9e6dd;border-color:#d8d5cd;color:#8a938b;cursor:default}
  #nc-win-library .nc-tr-show,#nc-win-discover .nc-tr-show,#nc-win-view .nc-tr-show,#nc-win-pulseall .nc-tr-show{background:#f4f2ec;border:1px solid #c9c5b9;
    border-radius:6px;color:#1e2a24;font:inherit;font-size:11px;padding:4px 8px;cursor:pointer}
  #nc-win-library .nc-tr-show:disabled{color:#a8a49a}
  #nc-win-library .nc-lib-row{color:#1e2a24}
  .nc-lib-head{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin:2px 0 4px}
  .nc-lib-search{flex:1 1 130px;min-width:90px}
  .nc-lib-due{font-size:10px;color:#8a6a12;margin-left:auto}
  .nc-lib-list{max-height:148px;overflow:auto;border:1px solid #e4e1d8;border-radius:7px;background:#fbfaf6;margin:4px 0}
  .nc-lib-row{display:flex;flex-direction:column;gap:1px;width:100%;text-align:left;border:0;
    border-bottom:1px solid #eee9df;background:transparent;padding:4px 7px;cursor:pointer;font:inherit}
  .nc-lib-row.on{background:#eef4ef}
  .nc-lib-title{font-size:11.5px;font-weight:600;color:#1e2a24}
  .nc-lib-meta{font-size:10px;color:#6b756d}
  .nc-lib-editor{display:flex;flex-direction:column;gap:4px;margin-top:6px}
  .nc-lib-field{display:flex;flex-direction:column;gap:2px;font-size:10px;color:#5b665e}
  .nc-lib-body{font:inherit;font-size:11px;color:#1e2a24;background:#fff;border:1px solid #e4e1d8;
    border-radius:6px;padding:5px 6px;resize:vertical;min-height:92px}
  .nc-lib-every{width:74px}
  .nc-lib-acts{display:flex;gap:5px;flex-wrap:wrap;margin:2px 0}
  .nc-lib-del{color:#b23b3b}
  .nc-lib-block{display:flex;flex-direction:column;gap:2px;margin-top:2px}
  .nc-lib-cap{font-size:10px;color:#5b665e}
  .nc-lib-links{display:flex;flex-wrap:wrap;gap:3px}
  .nc-lib-link{border:1px solid #cfd8d1;background:#f6f4ee;border-radius:5px;font:inherit;font-size:10px;
    padding:1px 5px;cursor:pointer;color:#1e2a24}
  .nc-lib-link.off{color:#8a938b;border-style:dashed}
  .nc-lib-none{font-size:10px;color:#8a938b}
  .nc-lib-revs{display:flex;gap:4px;align-items:center;flex-wrap:wrap}
  .nc-lib-rev{flex:1 1 150px;min-width:110px;font-size:10px}
  .nc-diff{max-height:150px;overflow:auto;background:#fbfaf6;border:1px solid #e4e1d8;border-radius:6px;
    font:10px/1.45 ui-monospace,Menlo,monospace;padding:3px 0;margin-top:3px}
  .nc-diff div{white-space:pre-wrap;word-break:break-word;padding:0 6px}
  .nc-diff-add{background:#e7f6ec;color:#1f5c3a}
  .nc-diff-del{background:#fdeaea;color:#8f2f2f}
  .nc-diff-same{color:#5b665e}
  .nc-disc-head{display:flex;gap:4px;flex-wrap:wrap;align-items:center;margin:4px 0}
  .nc-disc-head input{flex:1 1 140px}
  .nc-disc-list{display:flex;flex-direction:column;margin-top:4px;max-height:280px;overflow:auto}
  .nc-disc-row{display:flex;align-items:center;gap:5px;flex-wrap:wrap;padding:4px 2px;border-bottom:1px solid #eee9df}
  .nc-disc-ip{font-weight:600;font-size:11px;color:#1e2a24;min-width:96px}
  .nc-disc-meta{flex:1 1 120px;font-size:10px;color:#5b665e;word-break:break-word}
  .nc-svc-head{font-size:12px;color:#1e2a24;margin:2px 0 6px;display:block}
  .nc-svc-list{display:flex;flex-direction:column;gap:2px;max-height:230px;overflow:auto;border:1px solid #e4e1d8;border-radius:7px;
    background:#fbfaf6;padding:4px 6px;margin:4px 0}
  .nc-svc-row{display:flex;align-items:center;gap:6px;font-size:11px;color:#1e2a24;padding:2px 0}
  .nc-svc-row input{width:auto}
  .nc-tr{display:flex;flex-direction:column;margin:6px 0;max-height:240px;overflow:auto}
  .nc-tr-head,.nc-tr-row{display:grid;grid-template-columns:1fr 88px;gap:6px;align-items:center;padding:3px 2px;
    border-bottom:1px solid #eee9df;font-size:11px;color:#1e2a24}
  .nc-tr-head{font-size:10px;color:#5b665e;border-bottom-color:#d8d3c6}
  .nc-tr-who{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-tr-val{color:#2e7d4f;font-variant-numeric:tabular-nums;text-align:right}
  .nc-tr-show{border:1px solid #cfd8d1;background:#f6f4ee;border-radius:5px;font:inherit;font-size:10px;
    padding:0 6px;height:18px;line-height:16px;cursor:pointer;color:#1e2a24}
  .nc-tr-off{font-size:10px;color:#8a938b}
  @media (max-width:640px){
    #nc-iconboard{left:8px;right:8px;top:52px;bottom:64px}
    .nc-mt{font-size:10px}
    .nc-mt th,.nc-mt td{padding:3px 4px}
    .nc-mt .nc-mt-ico{width:20px}
    .nc-mt .nc-mt-match{width:34px}
    .nc-mt-name b,.nc-mt-sub{max-width:76px}
  }
  @media (max-width:640px){
    #nc-hosts{left:8px;right:8px;top:52px;bottom:64px}
    .nc-legend{display:none}
  }
  /* A group line in the status screen. */
  .nc-st-group{display:flex;justify-content:space-between;gap:10px;padding:6px 14px;background:#f1efe8;
    border-top:1px solid #e6e2d7;border-bottom:1px solid #e6e2d7;font-size:11.5px;color:#6d6a61}
  .nc-st-group b{font-weight:600;color:#1b1a19}
  /* The open windows, for a bug report. */
  .nc-wins{font:10.5px/1.4 ui-monospace,Consolas,monospace;color:#8a8984;margin:8px 0 0;word-break:break-all}
  /* The id of a dialog, in small type. It is here to make a report exact. */
  .nc-dbg{font:9.5px/1 ui-monospace,Consolas,monospace;color:#a9a79f;letter-spacing:.3px;margin-left:6px;user-select:none}

  #nc-win-import input[type=file]{max-width:100%;font-size:11.5px;color:#6d6a61}
  #nc-win-import input[type=file]::file-selector-button{margin-right:7px;padding:4px 9px;border:1px solid #c9c5b9;
    border-radius:7px;background:#f4f2ec;color:#1b1a19;cursor:pointer;font:inherit;font-size:11.5px}
  #nc-win-import input[type=file]::file-selector-button:hover{background:#e9e6dd}

  /* The subnet calculator and the ping history strip. */
  .nc-subnet-in{width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid #d8d5cd;border-radius:8px;
    font:13px/1.4 ui-monospace,Consolas,monospace;background:#fff;color:#1b1a19}
  .nc-subnet-out{margin-top:8px;border:1px solid #e4e1d8;border-radius:8px;overflow:hidden}
  .nc-sub-row{display:flex;justify-content:space-between;gap:10px;padding:5px 9px;border-bottom:1px solid #eee9df;font-size:12px}
  .nc-sub-row:last-child{border-bottom:0}
  .nc-sub-row b{font-family:ui-monospace,Consolas,monospace;font-weight:600}
  .nc-sub-note{font-size:11px;color:#8a8984;margin:6px 0 0;min-height:14px}
  .nc-type{display:flex;align-items:center;gap:8px;font-size:11px;color:#8a8984;margin:8px 0 4px}
  .nc-type select{font:12px/1.4 inherit;padding:4px 6px;border:1px solid #d8d5cd;border-radius:6px;background:#fff;color:#1b1a19}
  .nc-portal-list{margin:8px 0 0;border:1px solid #e4e1d8;border-radius:8px;overflow:hidden}
  .nc-portal-row{display:flex;gap:8px;align-items:center;padding:6px 9px;border-bottom:1px solid #eee9df;font-size:11.5px;
    border-bottom-color:#f0ede4}
  .nc-portal-row:last-child{border-bottom:0}
  .nc-portal-row b{flex:none;max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-portal-row span{flex:1;color:#2f6f4f;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-portal-row i{font-style:normal;color:#8a8984;font-size:10px;text-transform:uppercase}
  .nc-pings{display:flex;gap:1px;height:14px;margin:3px 0 4px}
  .nc-pings i{flex:1;min-width:1px;border-radius:1px;background:#d8d5cd}
  .nc-pings i.ok{background:#2f8f5b}
  .nc-pings i.bad{background:#c24545}
  .nc-paste{width:100%;box-sizing:border-box;min-height:64px;padding:6px 8px;border:1px solid var(--line,#d8d5cd);
    border-radius:7px;background:var(--panel-2,#faf9f6);color:inherit;font:12px/1.4 ui-monospace,Consolas,monospace}
  /* The history: counts, a list of changes and a small table. It takes the
     panel colours, so the black board needs no rule of its own. */
  .nc-hist-counts{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 4px}
  .nc-hist-counts span{display:flex;flex-direction:column;gap:1px;min-width:58px;padding:4px 8px;
    border:1px solid var(--line,#e4e1d8);border-radius:8px;background:var(--panel-2,#faf9f6);font-size:10px;
    color:var(--dim,#8a8984);text-transform:uppercase;letter-spacing:.03em}
  .nc-hist-counts b{font-size:14px;font-weight:600;color:inherit;text-transform:none;letter-spacing:0}
  .nc-hist-table{width:100%;border-collapse:collapse;margin:6px 0 0;font-size:11.5px}
  .nc-hist-table th{text-align:left;font-weight:600;font-size:10px;color:var(--dim,#8a8984);
    text-transform:uppercase;letter-spacing:.03em;padding:3px 6px;border-bottom:1px solid var(--line,#e4e1d8)}
  .nc-hist-table td{padding:3px 6px;border-bottom:1px solid var(--line,#f0ede4);vertical-align:top}
  .nc-hist-table td.n{color:var(--dim,#8a8984);white-space:nowrap}
  .nc-hist-table tr:last-child td{border-bottom:0}
  .nc-hist-wrap{max-height:210px;overflow:auto;border:1px solid var(--line,#e4e1d8);border-radius:8px;margin:8px 0 0}
  .nc-hist-list{font-size:11.5px;margin:4px 0 0;line-height:1.6}
  .nc-hist-list i{font-style:normal;color:var(--dim,#8a8984)}
  /* A button with a mark and its word. A destructive press says what it does,
     so no one has to hover to find out. */
  button.nc-word{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;cursor:pointer;
    border:1px solid var(--line,#d8d5cd);border-radius:7px;background:var(--panel-2,#f4f2ec);
    color:inherit;font:inherit;font-size:12px}
  button.nc-word:hover{background:var(--panel,#e9e6dd)}
  button.nc-word.danger{color:#a33a32;border-color:#d9b8b3}
  body[data-surface="black"] button.nc-word.danger{color:#f0a49c;border-color:#5a3a38}
  button.nc-word svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.7;
    stroke-linecap:round;stroke-linejoin:round}
  /* The closed ports of a device, from the record: a hollow square and the day. */
  .nc-closed{display:flex;flex-wrap:wrap;align-items:center;gap:3px;margin:3px 0 0}
  .nc-closed .k{font-size:10px;text-transform:uppercase;letter-spacing:.03em;color:var(--dim,#8a8984);margin-right:2px}
  .nc-closed-p{display:inline-grid;place-items:center;min-width:26px;height:18px;padding:0 3px;
    border:1px dashed #c3bfb3;border-radius:4px;font-size:10.5px;color:#8a8984}
  .nc-closed-p:hover{border-style:solid;color:inherit}
  .nc-closed-clear{margin-left:4px;border:0;background:none;color:#8a8984;font:inherit;font-size:10.5px;
    text-decoration:underline;cursor:pointer;padding:0}
  body[data-surface="black"] .nc-closed-p{border-color:#4a5058;color:#aaa69c}
  body[data-surface="black"] .nc-closed-clear{color:#aaa69c}

  .nc-rte:empty{display:none}
  #nc-rte-slot #inline-rte{position:static;left:auto;top:auto;transform:none;display:flex;flex-wrap:wrap;
    align-items:center;gap:4px;width:auto;padding:6px 7px;margin:0 0 10px;border:1px solid var(--line,#e4e1d8);
    border-radius:9px;background:var(--panel-2,#f7f5f0);box-shadow:none}
  #nc-rte-slot #inline-rte[hidden]{display:none}
  #nc-rte-slot .rte-inks{flex:1 1 100%;flex-wrap:nowrap;overflow-x:auto;gap:3px;padding-bottom:2px}
  #nc-rte-slot .rte-inks::-webkit-scrollbar{height:4px}
  #nc-rte-slot .rte-btn{width:26px;height:26px}
  #nc-rte-slot .rte-ink{width:18px;height:18px}

  /* A picker: one long list, with a search box. It takes the same dark skin
     as the other NetCraft cards, so it reads as part of the map. */
  #nc-pick{position:fixed;right:16px;bottom:64px;width:320px;max-height:64vh;display:flex;flex-direction:column;
    z-index:1900;background:var(--panel,#fff);color:var(--ink,#1b1a19);border:1px solid var(--line,#d8d5cd);
    border-radius:12px;box-shadow:0 18px 48px rgba(0,0,0,.28);font:13px/1.45 "Segoe UI",system-ui,sans-serif}
  #nc-pick[hidden]{display:none}
  #nc-pick header{display:flex;align-items:center;gap:8px;padding:9px 12px;border-bottom:1px solid var(--line,#e4e1d8)}
  #nc-pick header b{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #nc-pick header .x{margin-left:auto;border:0;background:none;cursor:pointer;color:inherit;font-size:18px;line-height:1;padding:0 4px}
  #nc-pick .body{padding:10px 12px 12px;display:flex;flex-direction:column;gap:8px;min-height:0}
  #nc-pick input{width:100%;box-sizing:border-box;padding:5px 7px;border:1px solid var(--line,#d8d5cd);
    border-radius:6px;background:var(--panel-2,#faf9f6);color:inherit;font:inherit}
  .nc-pick-list{display:flex;flex-direction:column;gap:2px;max-height:46vh;overflow:auto}
  .nc-pick-list button{text-align:left;padding:5px 8px;border:0;border-radius:6px;background:none;color:inherit;
    font:inherit;cursor:pointer}
  .nc-pick-list button:hover{background:var(--panel-2,#f2f0ea)}

  /* The device dialog: every fact, and the look of the object. */
  #nc-dev{position:fixed;right:16px;bottom:64px;width:352px;max-height:calc(100vh - 150px);
    display:flex;flex-direction:column;overflow:hidden;
    z-index:1800;background:var(--panel,#fff);color:var(--ink,#1b1a19);border:1px solid var(--line,#d8d5cd);
    border-radius:12px;box-shadow:0 18px 48px rgba(0,0,0,.28);font:13px/1.45 "Segoe UI",system-ui,sans-serif}
  #nc-dev[hidden]{display:none}
  @media (max-width:640px){
    /* A narrow screen: the card takes the width it has, not a fixed 352 px. */
    #nc-dev{left:8px;right:8px;width:auto;bottom:8px;max-height:calc(100vh - 120px)}
  }
  #nc-dev header{display:flex;align-items:center;gap:8px;padding:9px 12px;border-bottom:1px solid var(--line,#e4e1d8);flex-wrap:wrap}
  #nc-dev .nc-dev-meta{flex:1 1 100%;font-size:11px;color:#6d6a61;padding-left:14px;margin-top:-3px}
  #nc-dev header b{font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #nc-dev .x{margin-left:auto;border:0;background:none;cursor:pointer;color:inherit;font-size:18px;line-height:1;padding:0 4px}
  #nc-dev .body{padding:10px 12px 4px;overflow:auto;min-height:0;flex:1 1 auto}
  #nc-dev .part[hidden]{display:none}
  /* The card is long: a strip of tabs keeps one part in view at a time. */
  #nc-dev .tabs{display:flex;gap:2px;padding:0 8px;border-bottom:1px solid var(--line,#e4e1d8);
    background:var(--panel-2,#f2f0ea);flex:0 0 auto}
  #nc-dev .tabs button{border:0;background:none;color:var(--dim,#7a7974);font:inherit;font-size:11.5px;
    padding:7px 10px;cursor:pointer;border-bottom:2px solid transparent}
  #nc-dev .tabs button:hover{color:var(--ink,#1b1a19)}
  #nc-dev .tabs button.on{color:var(--ink,#1b1a19);border-bottom-color:#2f6f4f;font-weight:600}
  #nc-dev .part > h5:first-child{margin-top:4px}
  /* Scan one device: what to try, then start. */
  #nc-scanask{position:fixed;z-index:2500;left:50%;top:50%;transform:translate(-50%,-50%);width:min(430px,92vw);
    background:#fff;color:#1b1a19;border:1px solid #c9c5b9;border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.28);
    padding:12px 14px;font:13px/1.45 "Segoe UI",system-ui,sans-serif}
  #nc-scanask[hidden]{display:none}
  #nc-scanres{position:fixed;right:16px;bottom:56px;z-index:2400;width:min(286px,92vw);background:#fff;color:#1b1a19;
    border:1px solid #c9c5b9;border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.28);padding:10px 12px;
    font:12px/1.45 "Segoe UI",system-ui,sans-serif}
  #nc-scanres[hidden]{display:none}
  #nc-scanres header{display:flex;align-items:center;gap:8px}
  #nc-scanres header b{flex:1;font-size:13px}
  #nc-scanres .r{display:flex;justify-content:space-between;gap:10px;padding:2px 0;color:#6d6a61}
  #nc-scanres .r span:last-child{color:#1b1a19;text-align:right;font-variant-numeric:tabular-nums}
  #nc-scanres .foot{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
  #nc-scanres .foot button{border:1px solid #c9c5b9;background:#f4f2ec;border-radius:7px;padding:4px 9px;cursor:pointer;font:inherit;font-size:12px}
  #nc-scanres .foot button.main{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  .nc-no-plates .box-badge.is-plate{display:none}
  #nc-blib{position:fixed;z-index:2600;left:50%;top:50%;transform:translate(-50%,-50%);width:min(430px,94vw);
    background:#fff;color:#1b1a19;border:1px solid #c9c5b9;border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.28);
    font:13px/1.45 "Segoe UI",system-ui,sans-serif}
  #nc-blib[hidden]{display:none}
  #nc-blib header{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #e4e1d8}
  #nc-blib header b{font-size:13px}
  #nc-blib header .x{margin-left:auto;border:0;background:none;font-size:18px;cursor:pointer}
  #nc-blib .nc-lrow2{display:flex;align-items:center;gap:8px;padding:6px 12px;flex-wrap:wrap}
  #nc-blib .nc-lrow2 > span:first-child{width:56px;color:#6d6a61;font-size:12px}
  #nc-blib .nc-lrow2[hidden]{display:none}
  #nc-blib .foot{display:flex;gap:6px;padding:10px 12px 12px}
  #nc-blib .foot button{border:1px solid #c9c5b9;background:#f4f2ec;border-radius:7px;padding:5px 10px;cursor:pointer;font:inherit;font-size:12px}
  #nc-blib .foot button.main{background:#2f6f4f;border-color:#2f6f4f;color:#fff}

  /* One skin for every NetCraft window: the light card of the scan boxes.
     The rules above take their colours from these names. */
  .nc-win, #nc-dev, #nc-pick{--panel:#fff;--ink:#1b1a19;--line:#dcd8cd;--panel-2:#f6f4ee;--dim:#6d6a61;
    background:#fff;color:#1b1a19;border:1px solid #c9c5b9;border-radius:12px;
    box-shadow:0 18px 50px rgba(0,0,0,.24)}
  .nc-win header, #nc-dev header, #nc-pick header{background:#fbfaf7;border-bottom:1px solid #e4e1d8}
  .nc-win header b, #nc-dev header b, #nc-pick header b{font-size:13.5px;letter-spacing:.2px}
  /* The black board: the same cards, in the dark. A window keeps its shape
     and its contrast: a light body and a dark one are the same card. */
  body[data-surface="black"] .nc-win,
  body[data-surface="black"] #nc-dev,
  body[data-surface="black"] #nc-pick,
  body[data-surface="black"] #nc-status,
  body[data-surface="black"] #nc-fan,
  body[data-surface="black"] #nc-hosts,
  body[data-surface="black"] #nc-iconboard,
  body[data-surface="black"] #nc-scanres,
  body[data-surface="black"] #nc-panel{
    --panel:#20242b;--ink:#e8e4da;--line:#3a4049;--panel-2:#272c34;--dim:#aaa69c;
    background:#20242b;color:#e8e4da;border-color:#3a4049}
  body[data-surface="black"] .nc-win header,
  body[data-surface="black"] #nc-dev header,
  body[data-surface="black"] #nc-pick header,
  body[data-surface="black"] #nc-hosts header,
  body[data-surface="black"] #nc-iconboard header,
  body[data-surface="black"] #nc-panel header{background:#252a33;border-bottom-color:#3a4049}
  body[data-surface="black"] .nc-win .nc-win-body,
  body[data-surface="black"] #nc-dev .body,
  body[data-surface="black"] #nc-panel .nc-panel-body{background:transparent}
  body[data-surface="black"] .nc-win input:not([type=checkbox]):not([type=range]),
  body[data-surface="black"] .nc-win select,
  body[data-surface="black"] .nc-win textarea,
  body[data-surface="black"] #nc-dev input:not([type=checkbox]),
  body[data-surface="black"] #nc-dev select,
  body[data-surface="black"] #nc-dev textarea{background:#2a2f38;color:#e8e4da;border-color:#3f4650}
  body[data-surface="black"] .nc-win button:not(.nc-ico):not(.nc-speed-chip),
  body[data-surface="black"] #nc-dev button:not(.nc-ico):not(.nc-speed-chip){color:inherit}
  body[data-surface="black"] .nc-imp-box,
  body[data-surface="black"] .nc-merge-box,
  body[data-surface="black"] .nc-portal-list,
  body[data-surface="black"] .nc-subnet-out,
  body[data-surface="black"] .nc-dns-out,
  body[data-surface="black"] .nc-size-line{background:#262b33;border-color:#3a4049;color:#e8e4da}
  body[data-surface="black"] .nc-size-line:hover{background:#2e343e}
  body[data-surface="black"] .nc-imp-line,
  body[data-surface="black"] .nc-imp-row.nc-imp-head{background:#2b313a;border-bottom-color:#3a4049}
  body[data-surface="black"] .nc-imp-row,
  body[data-surface="black"] .nc-dns-row,
  body[data-surface="black"] .nc-portal-row,
  body[data-surface="black"] .nc-sub-row,
  body[data-surface="black"] .nc-st-row{border-bottom-color:#333941}
  body[data-surface="black"] .nc-imp-row:nth-child(even),
  body[data-surface="black"] .nc-dns-out .nc-dns-row:nth-child(even),
  body[data-surface="black"] .nc-portal-list .nc-portal-row:nth-child(even),
  body[data-surface="black"] .nc-subnet-out .nc-sub-row:nth-child(even),
  body[data-surface="black"] .nc-st-row:nth-child(even){background:#272d36}
  body[data-surface="black"] .nc-imp-row.has-warn,
  body[data-surface="black"] .nc-imp-row.has-warn:nth-child(even){background:#38301f}
  body[data-surface="black"] .nc-st-row:hover{background:#2c323c}
  body[data-surface="black"] .nc-speed-chip{background:#2a2f38;border-color:#3f4650;color:#e8e4da}
  body[data-surface="black"] .nc-speed-chip.on{background:#2f8f5b;border-color:#2f8f5b;color:#fff}
  body[data-surface="black"] .nc-filelabel{background:#2a2f38;border-color:#3f4650;color:#e8e4da}
  body[data-surface="black"] .nc-filelabel:hover{background:#333a45}
  /* The fan, the host tip and the scan modes keep their contrast in the dark. */
  body[data-surface="black"] #nc-fan{background:rgba(14,16,20,.985);color:#e8e4da}
  body[data-surface="black"] .nc-fan-sub{color:#aaa69c}
  body[data-surface="black"] .nc-fan-card{background:#262b33;border-color:#3a4049;color:#e8e4da}
  body[data-surface="black"] .nc-fan-card span{color:#b8b4aa}
  body[data-surface="black"] .nc-fan-label{background:#262b33;border-color:#3a4049;color:#e8e4da}
  body[data-surface="black"] .nc-fan-label span{color:#b8b4aa}
  body[data-surface="black"] .nc-fan-label.on{background:#2b3a33;border-color:#2f8f5b}
  body[data-surface="black"] .nc-fan-bar{color:#c9c5ba}
  body[data-surface="black"] #nc-host-tip{background:#262b33;border-color:#3a4049;color:#e8e4da}
  body[data-surface="black"] .nc-pick-list button:hover{background:#2b313a}
  body[data-surface="black"] .nc-scan-mode,
  body[data-surface="black"] .nc-port-modes button{background:#2a2f38;border-color:#3f4650;color:#e8e4da}
  body[data-surface="black"] .nc-scan-mode.on{background:#2f8f5b;border-color:#2f8f5b;color:#fff}
  body[data-surface="black"] .nc-more,
  body[data-surface="black"] .nc-scan-sub,
  body[data-surface="black"] .nc-scan-note,
  body[data-surface="black"] .nc-sub-note,
  body[data-surface="black"] .hint{color:#aaa69c}
  /* The touch tip is a dark label on a light board. On the black board it
     turns over: a light label on a dark board, the same contrast. */
  body[data-surface="black"] .nc-tip{background:#e8e4da;color:#1b1a19;box-shadow:0 6px 18px rgba(0,0,0,.5)}
  body[data-surface="black"] #nc-panel .nc-row button:not(.nc-ico){border-color:#3f4650}
  /* A picker row: a name, a state and one quiet line of facts. The full record
     is in the hover text, so the list stays calm. */
  .nc-pick-list button{display:flex;flex-direction:column;gap:1px;padding:6px 8px}
  .nc-pick-main{display:flex;align-items:baseline;gap:6px}
  .nc-pick-name{font-weight:600;font-size:12.5px}
  .nc-pick-state{font-size:9.5px;letter-spacing:.5px;text-transform:uppercase;font-weight:700;color:#6d6a61}
  .nc-pick-state.st-up{color:#1d6b45}
  .nc-pick-state.st-down{color:#a83232}
  .nc-pick-state.st-failing{color:#9a6a12}
  .nc-pick-state.st-maintenance{color:#8a6a1a}
  .nc-pick-sub{font-size:11px;color:#6d6a61;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
  .nc-scan-head{display:flex;align-items:baseline;gap:8px}
  .nc-scan-head b{font-size:14px}
  .nc-scan-head span{color:#6d6a61;font-size:12px}
  .nc-scan-x{margin-left:auto;border:0;background:none;font-size:18px;cursor:pointer;color:#6d6a61}
  .nc-scan-sub{margin:3px 0 0;color:#6d6a61;font-size:11.5px}
  .nc-scan-note{margin:6px 0 8px;color:#6d6a61;font-size:11.5px}
  .nc-scan-modes{display:flex;gap:6px;flex-wrap:wrap}
  .nc-scan-mode{border:1px solid #c9c5b9;background:#f4f2ec;border-radius:7px;padding:5px 10px;cursor:pointer;font:inherit;font-size:12px}
  .nc-scan-mode.on{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  .nc-scan-row{display:flex;align-items:center;gap:6px;margin-top:8px;font-size:12px}
  .nc-scan-row input{width:84px;padding:4px 6px;border:1px solid #c9c5b9;border-radius:6px;font:inherit}
  .nc-scan-foot{display:flex;align-items:center;gap:8px;margin-top:12px}
  .nc-scan-count{margin-right:auto;color:#6d6a61;font-size:12px}
  .nc-scan-foot button{border:1px solid #c9c5b9;background:#f4f2ec;border-radius:7px;padding:6px 12px;cursor:pointer;font:inherit}
  .nc-scan-foot button.main{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  /* The moves in a properties window, above the facts. */
  .nc-props-acts{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0 9px}
  .nc-props-acts button{border:1px solid #c9c5b9;background:#f4f2ec;border-radius:6px;padding:4px 9px;
    cursor:pointer;font:inherit;font-size:11.5px;color:#1b1a19}
  .nc-props-acts button:hover{background:#e9e6dd}
  .nc-props-acts button.main{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  /* The same moves at the top of the device card. */
  .nc-card-quick{display:flex;flex-wrap:wrap;gap:5px;padding:0 12px 8px}
  .nc-card-quick button{border:1px solid var(--line,#d8d5cd);background:var(--panel-2,#f4f2ec);color:inherit;border-radius:6px;
    padding:4px 9px;cursor:pointer;font:inherit;font-size:11.5px}
  .nc-card-quick button:hover{background:#e9e6dd}
  /* Fan out: one device in the middle, every wire to the outside. */
  #nc-fan{position:fixed;inset:0;z-index:2600;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;
    background:rgba(251,250,247,.985);color:#1b1a19;font:13px/1.45 "Segoe UI",system-ui,sans-serif}
  #nc-fan[hidden]{display:none}
  .nc-fan-head{display:flex;align-items:center;gap:10px;font-size:14px}
  .nc-fan-sub{color:#6d6a61;font-size:12px}
  .nc-fan-x{margin-left:8px;border:0;background:none;color:inherit;font-size:20px;cursor:pointer}
  .nc-fan-stage{position:relative}
  .nc-fan-svg{position:absolute;inset:0;overflow:visible}
  .nc-fan-wire{fill:none;stroke:#b08b57;stroke-width:2.4;stroke-linecap:round}
  .nc-fan-wire.on{stroke:#2f6f4f;stroke-width:3.4}
  .nc-fan-hit{fill:none;stroke:transparent;stroke-width:16;cursor:pointer;pointer-events:stroke}
  .nc-fan-card{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;
    border:2px solid #2f6f4f;border-radius:12px;background:#eef7f0;text-align:center;padding:6px}
  .nc-fan-card b{font-size:14px}
  .nc-fan-card span{font-size:11px;color:#5c6a62}
  .nc-fan-ports{font-size:10.5px !important}
  .nc-fan-labels{position:absolute;inset:0;pointer-events:none}
  .nc-fan-label{position:absolute;transform:translate(-50%,-50%);pointer-events:auto;display:flex;flex-direction:column;align-items:center;gap:1px;
    border:1px solid #c9c5b9;border-radius:8px;background:#fff;color:#1b1a19;padding:4px 8px;cursor:pointer;font:inherit}
  .nc-fan-label b{font-size:11.5px}
  .nc-fan-label span{font-size:10px;color:#6d6a61}
  .nc-fan-label.on{border-color:#2f6f4f;background:#eef7f0}
  .nc-fan-bar{display:flex;align-items:center;gap:8px;font-size:12px;color:#4a4a46}
  .nc-fan-bar button{border:1px solid #c9c5b9;background:#f4f2ec;color:inherit;border-radius:7px;padding:6px 12px;cursor:pointer;font:inherit}
  .nc-fan-bar button.main{background:#2f6f4f;border-color:#2f6f4f;color:#fff}
  /* While a line waits for the object it must pass through. */
  body.nc-picking #stage{cursor: crosshair}
  body.nc-picking #stage *{cursor: crosshair !important}
  #nc-dev .nc-note{margin:0 0 8px;font-size:11.5px;color:var(--dim,#7a7974)}
  #nc-dev label.f{display:block;margin:8px 0 3px;font-size:10.5px;color:var(--dim,#7a7974);letter-spacing:.4px;text-transform:uppercase}
  #nc-dev input[type=text],#nc-dev input[type=number],#nc-dev select{width:100%;box-sizing:border-box;padding:5px 7px;
    border:1px solid var(--line,#d8d5cd);border-radius:6px;background:var(--panel-2,#faf9f6);color:inherit;font:inherit}
  #nc-dev .row{display:flex;gap:8px}
  #nc-dev .row>div{flex:1;min-width:0}
  #nc-dev .col.wide{flex:1;min-width:0}
  #nc-dev .f.grow{flex:1;min-width:0}
  #nc-dev .nc-pick{margin-top:8px;align-self:flex-start;background:var(--panel-2,#f2f0ea);color:inherit;
    border:1px solid var(--line,#d8d5cd);border-radius:6px;padding:5px 9px;cursor:pointer;font:inherit;font-size:11.5px}
  #nc-dev .nc-pick.sm{margin:0;padding:3px 7px;font-size:11px}
  .nc-badges{display:flex;flex-direction:column;gap:6px;margin-top:6px}
  .nc-lib{margin-top:10px;border-top:1px solid #d9d5c9;padding-top:8px}
  .nc-lrow{display:flex;align-items:center;gap:8px;margin:4px 0}
  .nc-lpic{position:relative;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;flex:0 0 26px;
    background:#eef0ea;border:1.5px solid #7d8a80;overflow:hidden}
  .nc-lpic img{width:70%;height:70%;object-fit:contain}
  .nc-lpic b{font-size:11px;color:#2f3a35}
  .nc-lpic.s-circle{border-radius:50%}
  .nc-lpic.s-rounded{border-radius:8px}
  .nc-lpic.s-diamond{transform:rotate(45deg);border-radius:3px}
  .nc-lpic.s-diamond img{transform:rotate(-45deg)}
  .nc-lpic.s-none{border:0;background:none}
  .nc-lname{flex:1;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-brow.focus{outline:2px solid #2f7d5a;outline-offset:2px;border-radius:8px}
  .nc-brow{border:1px solid var(--line,#e4e1d8);border-radius:8px;padding:6px;background:var(--panel-2,#faf9f6)}
  .nc-brow .l1,.nc-brow .l2,.nc-brow .l3{display:flex;gap:5px;align-items:center}
  .nc-brow .l1,.nc-brow .l2{margin-bottom:5px}
  .nc-brow .l3 select{flex:1}
  .nc-brow .nc-pick.sm{flex:0 0 auto}
  .nc-brow select,.nc-brow input{flex:1;min-width:0;padding:3px 5px;border:1px solid var(--line,#d8d5cd);border-radius:5px;
    background:#fff;color:#1b1a19;font:inherit;font-size:11px}
  .nc-brow input[type=number]{flex:0 0 52px}
  .nc-brow input.nc-bwords{flex:1 1 110px;min-width:80px}
  .nc-brow input.nc-ink{flex:0 0 30px;height:24px;padding:0;border:1px solid var(--line,#d8d5cd);
    border-radius:5px;background:none;cursor:pointer}
  .nc-del{flex:0 0 auto;width:22px;height:22px;line-height:1;padding:0;border:1px solid var(--line,#d8d5cd);
    border-radius:5px;background:var(--panel,#fff);color:inherit;cursor:pointer;font:inherit}
  #nc-dev .col{display:flex;align-items:center;gap:6px;font-size:11.5px}
  #nc-dev input[type=color]{width:38px;height:28px;padding:0;border:1px solid var(--line,#d8d5cd);border-radius:6px;background:none}
  #nc-dev .hint{color:var(--dim,#8a8984);font-size:11px;margin:6px 0 0;display:block}
  #nc-dev h5{margin:13px 0 5px;font-size:10px;letter-spacing:.7px;text-transform:uppercase;color:var(--dim,#7a7974);
    border-bottom:1px solid var(--line,#e4e1d8);padding-bottom:3px}
  #nc-dev .state{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--dim,#7a7974);margin-top:2px}
  #nc-dev .dot{width:8px;height:8px;border-radius:50%;background:#9a9a9a;flex:0 0 auto}
  #nc-dev .facts{margin:6px 0 0}
  #nc-dev .facts div{display:flex;justify-content:space-between;gap:10px;font-size:11.5px;line-height:1.55}
  #nc-dev .facts span:first-child{color:var(--dim,#7a7974);flex:0 0 auto}
  #nc-dev .facts span:last-child{text-align:right;word-break:break-all}
  #nc-dev .acts{display:flex;gap:8px;margin-top:0;flex:0 0 auto;padding:9px 12px;
    background:var(--panel,#fff);border-top:1px solid var(--line,#e4e1d8)}
  #nc-dev .acts button{background:var(--panel-2,#f2f0ea);color:inherit;border:1px solid var(--line,#d8d5cd);border-radius:7px;padding:6px 12px;cursor:pointer;font:inherit}
  #nc-dev .acts button.main{background:#2f6f4f;border-color:#2f6f4f;color:#fff}

  /* Scrollbars: a second way to move the board, for when a drag will not take. */
  #nc-bar-x,#nc-bar-y{position:absolute;z-index:60;background:rgba(20,20,20,.06);border-radius:6px}
  #nc-bar-x{left:2px;right:14px;bottom:2px;height:10px}
  #nc-bar-y{top:2px;bottom:14px;right:2px;width:10px}
  #nc-bar-x .nc-thumb,#nc-bar-y .nc-thumb{position:absolute;background:rgba(40,40,40,.4);border-radius:5px}
  #nc-bar-x .nc-thumb{left:0;top:2px;height:6px;width:48px;cursor:grab}
  #nc-bar-y .nc-thumb{top:0;left:2px;width:6px;height:48px;cursor:grab}
  #nc-bar-x:hover,#nc-bar-y:hover{background:rgba(20,20,20,.11)}
  body[data-surface="black"] #nc-bar-x,body[data-surface="black"] #nc-bar-y{background:rgba(255,255,255,.08)}
  body[data-surface="black"] #nc-bar-x .nc-thumb,body[data-surface="black"] #nc-bar-y .nc-thumb{background:rgba(255,255,255,.38)}
  /* Room for the vertical bar: the pen sliders move left a little. */
  #stage .fc-edge-sliders{right:20px}
  #stage .fc-edge-sliders.collapsed{right:12px}

  /* The path through the layers, over the top left of the map. */
  #nc-path{position:fixed;top:150px;left:270px;z-index:1650;display:flex;align-items:center;gap:5px;
    max-width:calc(100vw - 320px);padding:4px 8px;border:1px solid #ddd8cc;border-radius:8px;
    background:rgba(255,255,255,.94);box-shadow:0 3px 10px rgba(0,0,0,.08);
    font:11px/1.3 "Segoe UI",system-ui,sans-serif;color:#3f4a43;overflow:hidden}
  #nc-path button{border:0;background:none;padding:1px 3px;border-radius:4px;color:#2f6f4f;
    font:inherit;font-weight:600;cursor:pointer;white-space:nowrap}
  #nc-path button:hover{background:#eef3ef}
  #nc-path .nc-path-here{font-weight:700;color:#1e2a24;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #nc-path .nc-path-sep{color:#b0aa9e}
  #nc-path .nc-path-off{color:#8a8984;white-space:nowrap}
  body[data-surface="black"] #nc-path{background:#252a27;border-color:#3a413c;color:#d8d5cd}
  body[data-surface="black"] #nc-path button{color:#9fd0b0}
  body[data-surface="black"] #nc-path .nc-path-here{color:#fff}
  body.net-lean #nc-path{left:12px;max-width:calc(100vw - 430px)}
  body.nc-present #nc-path{top:10px;left:10px;max-width:calc(100vw - 220px)}
  @media (max-width:640px){#nc-path{left:8px;right:8px;max-width:none}}

  /* Presentation mode: the master and its cards, with no tools in the way. */
  body.nc-present header.topbar,
  body.nc-present #vs-ribbon-shell,
  body.nc-present nav.tabbar,
  body.nc-present footer.statusbar,
  body.nc-present #fc-stencil-dock,
  body.nc-present #fc-edge-sliders,
  body.nc-present .sheet-group,
  body.nc-present #nc-section,
  body.nc-present #nc-panel,
  body.nc-present .nc-win,
  body.nc-present #nc-bar-x,
  body.nc-present #nc-bar-y,
  body.nc-present #vs-ruler-corner,
  body.nc-present #vs-ruler-h,
  body.nc-present #vs-ruler-v{display:none!important}
  body.nc-present #stage{height:100dvh!important}
  #nc-present-exit{position:fixed;top:10px;right:12px;z-index:4000;border:1px solid #c9c5b9;background:#fff;
    color:#1e2a24;border-radius:8px;padding:6px 10px;font:600 12px "Segoe UI",system-ui,sans-serif;
    box-shadow:0 6px 18px rgba(0,0,0,.18);cursor:pointer}
  #nc-present-exit[hidden]{display:none}

  /* Lean view: the map and the menu. Sheets, pens and their side panes go. */
  body.net-lean #fc-stencil-dock,
  body.net-lean #fc-edge-sliders,
  body.net-lean .sheet-group{display:none !important}
  body.net-lean .vs-tab[data-tab="insert"],
  body.net-lean .vs-tab[data-tab="design"],
  body.net-lean .vs-tab[data-tab="process"],
  body.net-lean .vs-tab[data-tab="mindmap"],
  body.net-lean .vs-tab[data-tab="review"]{display:none !important}

  /* The flow from the server to the log, and the digest above it. */
  .nc-flowwrap{margin:2px 0 8px}
  .nc-digest{margin:0 0 5px;font-size:11px;color:var(--dim,#6b6a66);word-break:break-word}
  .nc-flow{position:relative;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:3px;
    padding:5px 6px 9px;border:1px solid var(--line,#e2ded4);border-radius:8px;background:#f6f4ee;overflow:hidden}
  .nc-flow-s{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:8.5px;font-weight:700;
    letter-spacing:.3px;text-transform:uppercase;color:#8a8984}
  .nc-flow-s i{width:6px;height:6px;border-radius:50%;background:#c4c0b6;transition:background .2s}
  .nc-flow-s.go{color:#2f6f4f}
  .nc-flow-s.go i{background:#2f6f4f;animation:nc-pop .8s ease-out}
  .nc-flow-dot{position:absolute;left:0;bottom:2px;width:5px;height:5px;border-radius:50%;background:#2f6f4f;opacity:0}
  .nc-flow-dot.run{animation:nc-run 1.25s ease-in-out}
  @keyframes nc-run{0%{left:2%;opacity:0}12%{opacity:1}88%{opacity:1}100%{left:97%;opacity:0}}
  @keyframes nc-pop{0%{transform:scale(1)}40%{transform:scale(2.1)}100%{transform:scale(1)}}
  @media (prefers-reduced-motion: reduce){.nc-flow-dot.run,.nc-flow-s.go i{animation:none}}
  /* Debug: the newest lines, then the whole log in a scroll. */
  #nc-win-debug{width:min(560px,calc(100vw - 32px))}
  .nc-debug-new{display:flex;flex-direction:column;gap:3px;margin:2px 0 10px}
  .nc-debug-line{display:grid;grid-template-columns:62px 46px minmax(0,1fr);gap:7px;white-space:normal;
    font:11px/1.4 ui-monospace,Consolas,monospace;padding:2px 5px;border-radius:4px;background:#f7f5ef;word-break:break-word}
  .nc-debug-line .t{color:#8a8984;white-space:nowrap}
  .nc-debug-line b{font-weight:700;color:#6b6a66}
  .nc-debug-line.k-err{background:#fdeaea}
  .nc-debug-line.k-warn{background:#fdf6e3}
  .nc-debug-line.k-out b{color:#2f6f4f}
  .nc-debug-filter{width:100%;box-sizing:border-box;padding:5px 7px;margin:2px 0 5px;
    border:1px solid var(--line,#d8d5cd);border-radius:7px;background:#fff;color:inherit;font:inherit}
  .nc-debug-all{max-height:230px;overflow:auto;border:1px solid var(--line,#e2ded4);border-radius:8px;
    padding:4px;background:#fbfaf7}
  /* Path: one row per hop. */
  .nc-path-out{display:flex;flex-direction:column;gap:5px;margin:8px 0}
  .nc-path-step{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:6px;align-items:center;
    padding:5px 7px;border:1px solid var(--line,#e2ded4);border-radius:8px;background:#f7f5ef;font-size:12px}
  .nc-path-step b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-path-step b:last-child{text-align:right}
  .nc-path-mid{font-size:10.5px;color:#6b6a66;text-align:center;padding:0 4px}
  /* Capture: the pairs that can become a need. */
  .nc-capneeds{display:flex;flex-direction:column;gap:4px;margin:4px 0}
  .nc-capneed{display:flex;align-items:center;gap:6px;justify-content:space-between;
    padding:3px 6px;border:1px solid var(--line,#e2ded4);border-radius:7px;background:#f7f5ef;font-size:11.5px}
  .nc-capneed span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nc-capneed button{flex:none}
  body[data-surface="black"] .nc-flow,
  body[data-surface="black"] .nc-debug-all,
  body[data-surface="black"] .nc-debug-line,
  body[data-surface="black"] .nc-path-step,
  body[data-surface="black"] .nc-capneed{background:#2a2f38;border-color:#3f4650;color:#e8e4da}
  body[data-surface="black"] .nc-debug-line .t,
  body[data-surface="black"] .nc-flow-s{color:#a9a69c}
  body[data-surface="black"] .nc-debug-line b{color:#c9c5ba}
  body[data-surface="black"] .nc-debug-filter{background:#2a2f38;border-color:#3f4650;color:#e8e4da}
  `;

  // Where PluginsCraft answers. In the /craft/ layout the API sits beside this
  // app, so the likely places are tried in turn. A server of its own is set once
  // with ?api=https://host/craft/pluginscraft/ and kept in this browser.
  const API_KEY = 'netcraft.api';

  function apiBase() {
    try {
      const q = new URLSearchParams(location.search).get('api');
      if (q !== null) {
        if (q.trim()) localStorage.setItem(API_KEY, q.trim());
        else localStorage.removeItem(API_KEY);
      }
      return localStorage.getItem(API_KEY) || '';
    } catch { return ''; }
  }

  const API_BASE = apiBase();
  const apiUrls = () => {
    const bases = API_BASE ? [API_BASE] : ['../../pluginscraft/', '../pluginscraft/', './pluginscraft/'];
    return bases.map((p) => new URL(`${p.endsWith('/') ? p : `${p}/`}server/api.php`, location.href).href);
  };

  const token = () => {
    try {
      const a = JSON.parse(localStorage.getItem('craft-account') || 'null');
      return (a && a.token) || '';
    } catch { return ''; }
  };

  async function callApi(body) {
    let last = null;
    for (const url of apiUrls()) {
      try {
        const r = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-craft-token': token() },
          body: JSON.stringify(body),
          cache: 'no-store',
        });
        if (r.status === 404) { last = new Error('not found'); continue; }
        const j = await r.json().catch(() => ({ error: `PluginsCraft did not answer (HTTP ${r.status})` }));
        if (!r.ok) throw Object.assign(new Error(j.error || `HTTP ${r.status}`), { login: !!j.login });
        return j;
      } catch (e) {
        if (e.login) throw e;
        last = e;
      }
    }
    throw last || new Error('PluginsCraft not found');
  }

  // ------------------------------------------------------- the app, once ready
  function start(CraftBoard) {
    document.head.append(el('style', {}, css));
    document.title = `NetCraft v${BUILD} — Network Map`;
    applyLean();
    document.body.classList.toggle('nc-no-plates', !platesOn);

    let data = null;        // the last scan result
    let sample = false;     // sample data in use
    let importUi = null;    // the parts of the import window the ribbon reaches
    let timer = 0;
    let busy = false;

    // ---------------------------------------------------------------- the log
    // Every step a fault needs to see: the answer from the server, the sort,
    // the write to the record, the map, and the links a person makes. The panel
    // shows one line and a moving dot; the Debug window shows the newest 15
    // lines in full, then a digest and a scroll of all of them.
    const LOG_KEY = 'netcraft.log';
    const LOG_MAX = 400;
    let logLines = [];
    let debugToConsole = false;
    let logSaveAt = 0;
    let debugWin = null;
    try {
      const saved = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
      if (Array.isArray(saved)) logLines = saved.filter((l) => l && stamp(l.at) && l.text).slice(-LOG_MAX);
      debugToConsole = localStorage.getItem('netcraft.logConsole') === '1';
    } catch { /* private mode */ }
    function log(kind, text) {
      const line = { at: Date.now(), kind: String(kind || 'info'), text: String(text || '') };
      logLines.push(line);
      if (logLines.length > LOG_MAX) logLines.splice(0, logLines.length - LOG_MAX);
      if (debugToConsole) { try { console.debug(`[netcraft ${line.kind}] ${line.text}`); } catch { /* old browser */ } }
      if (Date.now() - logSaveAt > 1500) {
        logSaveAt = Date.now();
        try { localStorage.setItem(LOG_KEY, JSON.stringify(logLines.slice(-160))); } catch { /* full */ }
      }
      pulseFlow(line.kind);
      if (debugWin && !debugWin.hidden) drawDebugSoon();
    }
    // A pulse travels from the scan to the log, so a poll is something a person
    // can see happen, not only a number that changes.
    function pulseFlow(kind) {
      const stage = kind === 'in' ? 'scan' : (kind === 'sort' || kind === 'record' || kind === 'map') ? kind : 'log';
      for (const chip of document.querySelectorAll(`.nc-flow-s[data-stage="${stage}"]`)) {
        chip.classList.remove('go');
        void chip.offsetWidth;
        chip.classList.add('go');
        setTimeout(() => chip.classList.remove('go'), 900);
      }
      for (const dot of document.querySelectorAll('.nc-flow .nc-flow-dot')) {
        dot.classList.remove('run');
        void dot.offsetWidth;
        dot.classList.add('run');
      }
    }
    function makeFlow(big = false) {
      const box = el('div', { class: `nc-flow${big ? ' big' : ''}`, role: 'img',
        'aria-label': 'Data flow: the scan, the sort, the record, the map and the log' },
      ...[['scan', 'Scan'], ['sort', 'Sort'], ['record', 'Record'], ['map', 'Map'], ['log', 'Log']]
        .map(([k, label]) => el('span', { class: `nc-flow-s ${k}`, 'data-stage': k }, el('i', {}), label)),
      el('span', { class: 'nc-flow-dot', 'aria-hidden': 'true' }));
      return box;
    }
    const logTime = (ms) => new Date(Number(ms) || Date.now())
      .toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

    // The panel digest: the last hour in one line. It follows the record, so a
    // quiet hour says so instead of showing an old number.
    const digestLine = el('p', { class: 'nc-digest' }, 'Last hour: no poll yet. The record starts with the first scan.');
    // The probe is a small local tool. One line says whether it is ready, so a
    // check or a sweep that does nothing has a named cause.
    // A need whose port is closed on the serving tile gets its own red line,
    // above the probe state. It shows at once, not only at the next poll.
    const riskLine = el('button', { type: 'button', class: 'nc-risk-line', hidden: 'hidden',
      title: 'Open Path for the whole chain', onclick: () => openPath() }, '');
    const probeLine = el('button', { type: 'button', class: 'nc-probe-state', 'data-s': 'off',
      title: 'Probe state. Press to open the Probe window.', onclick: () => openWindow('probe') },
    'Probe: not checked. Press for the address.');
    // The pulse: a live ack on the map and in the card. The switch and the log
    // are kept in this browser, so a reload keeps both. The log holds the last
    // 100 pulses: one device at one time, with its tone and its rows.
    const PULSE_ON_KEY = 'netcraft.pulseOn';
    let pulseOn = true;
    try { pulseOn = localStorage.getItem(PULSE_ON_KEY) !== '0'; } catch { /* blocked */ }
    let pulseLog = { items: [] };
    let pulseToggleBtn = null;
    let pulseAllBtn = null;
    let pulseCountEl = null;
    let pulseAllWin = null;
    let pulseAllBusy = false;
    let pulseAllStop = false;
    let pulseAllRowEls = new Map();
    let pulseAllRun = { ok: 0, warn: 0, bad: 0, total: 0 };
    let pulseAllRunBtn = null;
    let pulseAllStopBtn = null;
    let pulseAllCountEl = null;
    let pulseAllRunLine = null;
    let pulseHistWin = null;
    let pulseHistFilter = 'all';
    let syncCardPulse = null;
    let lastPipSig = '';
    // One live line: how many devices answered in the last scan, and when the
    // newest answer came. The pip beats while something answers.
    const liveLine = el('button', { type: 'button', class: 'nc-live-line', 'data-live': '0',
      title: 'Open the status list', onclick: () => openStatus() },
    el('i', { class: 'nc-live-pip' }), el('span', {}, 'Live: no device yet'));
    setTimeout(() => { checkProbeLine().catch(() => {}); }, 1600);
    async function drawDigest() {
      let polls = 0;
      let changes = 0;
      try {
        const since = Date.now() - 3600000;
        for (const r of await records.polls(80)) {
          if (Date.parse(r.at) >= since) { polls += 1; changes += Number(r.changes) || 0; }
        }
      } catch { /* the SQL engine is not here yet */ }
      digestLine.textContent = polls
        ? `Last hour: ${polls} poll${polls === 1 ? '' : 's'} · ${changes} change${changes === 1 ? '' : 's'}`
        : 'Last hour: no poll yet. A scan adds one line for each read.';
      return { polls, changes };
    }

    // The live line follows the last scan, not the paint. A slow tick keeps the
    // age true while the page sits open.
    function drawLive() {
      if (!pulseOn) return;
      // The scan is the best list. With no server, the tiles keep the last
      // record, so the line still says what answered.
      let list = data && data.devices && Object.keys(data.devices).length ? Object.values(data.devices) : [];
      if (!list.length) {
        try {
          list = (CraftBoard.run('items') || [])
            .filter((it) => it && it.type === 'box' && it.device)
            .map((it) => deviceFor(it)).filter(Boolean);
        } catch { /* not ready */ }
      }
      const s = liveSummary(list, Date.now());
      const span = liveLine.querySelector('span');
      if (!span) return;
      span.textContent = s.total
        ? `Live: ${s.up} of ${s.total} answered${s.last ? ` · last ${s.lastWords}` : ''}`
        : 'Live: no device yet';
      liveLine.dataset.live = s.up ? '1' : '0';
    }
    setTimeout(drawLive, 800);
    setInterval(drawLive, 5000);

    const dot = el('span', { id: 'nc-dot' });
    const state = el('div', { class: 'nc-state' }, 'Starting…');
    // The states at a glance, as a monitor dashboard shows them. A press opens
    // the status list at that state; the count follows every poll.
    const countBtns = {};
    const countsRow = el('div', { class: 'nc-counts', role: 'group', 'aria-label': 'Device states' });
    for (const [st, label] of [['down', 'Down'], ['failing', 'Failing'], ['maintenance', 'Maint'], ['up', 'Up']]) {
      const b = el('button', {
        type: 'button', class: `nc-count st-${st}`, title: `Show the ${label.toLowerCase()} devices`,
        onclick: () => {
          stFilter = st;
          stFilterSel.value = st;
          drawStatus();
          openStatus();
        },
      }, el('i', {}), el('b', {}, '0'), el('span', {}, label));
      countBtns[st] = b;
      countsRow.append(b);
    }
    function updateCounts() {
      const n = { down: 0, failing: 0, maintenance: 0, up: 0 };
      for (const r of statusRows()) {
        const st = r.it && r.it.maint ? 'maintenance' : stateWord(r.d);
        n[st] = (n[st] || 0) + 1;
      }
      for (const st of Object.keys(countBtns)) {
        const num = countBtns[st].querySelector('b');
        if (num && num.textContent !== String(n[st])) num.textContent = String(n[st]);
      }
      drawLive();
    }
    // The rest of the start() is still to run, and the board helpers come later
    // in it: count after this script, not in the middle of it.
    setTimeout(updateCounts, 0);
    // A small tag with the id of a dialog, so a report can name the window.
    const dbg = (id) => el('span', { class: 'nc-dbg', title: 'The id of this window, for debugging' }, id);

    // A small confirm card of NetCraft. The app keeps its own confirm private,
    // so this one is local and takes the same light look.
    function ncConfirm(message, okLabel = 'Delete') {
      return new Promise((resolve) => {
        const dlg = el('dialog', { class: 'confirm' });
        const cancel = el('button', { type: 'button', class: 'btn ghost' }, 'Cancel');
        const ok = el('button', { type: 'button', class: 'btn' }, okLabel);
        dlg.append(el('p', {}, message), el('menu', {}, cancel, ok));
        document.body.append(dlg);
        const finish = (v) => { dlg.close(); dlg.remove(); resolve(v); };
        cancel.addEventListener('click', () => finish(false));
        ok.addEventListener('click', () => finish(true));
        dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); finish(false); });
        dlg.showModal();
        ok.focus();
      });
    }
    const scanBtn = iconBtn('scan', 'Scan now', () => scanNow(), { main: true });
    const stopBtn = iconBtn('stop', 'Stop the scan', () => scanStop());
    stopBtn.disabled = true;
    const placeBtn = iconBtn('place', 'Add missing devices', () => place());
    const statusBtn = iconBtn('status', 'Status…', () => openStatus());
    const hostBtn = iconBtn('hosts', 'Host map…', () => openHosts());
    const histBtn = iconBtn('history', 'History…', () => openHistory());
    const pathBtn = iconBtn('path', 'Path…', () => openPath());
    const debugBtn = iconBtn('debug', 'Debug…', () => openDebug());
    const refreshBtn = iconBtn('refresh', 'Refresh the scan', () => refresh(true));
    const sampleBtn = iconBtn('sample', 'Use sample data', () => useSample());
    const forgetBtn = iconBtn('forget', 'Forget the device links', () => forget());
    const platesBtn = iconBtn('plates', platesOn ? 'Plates: on' : 'Plates: off', () => setPlates(!platesOn));
    platesBtn.setAttribute('aria-pressed', String(platesOn));

    // What to scan: one or more address pairs, and the ports to try. An address
    // row is "from" and "to", the way Angry IP Scanner asks: an empty "to" is
    // one address. Kept in this browser for the next visit.
    const SCAN_KEY = 'netcraft.scan';
    const PORT_MAX = 4096;

    // The usual ports, the same list the service marks know: web, mail, files,
    // remote, database and print. Common is the fast choice.
    const COMMON_PORTS = '21 22 23 25 53 80 110 123 139 143 161 389 443 445 554 587 631 636 993 995 1433 2049 3306 3389 5432 5900 6379 8000 8080 8443 9100 9200 11211 27017';

    // The short lists most people need. A scan of all 65,535 ports on a /24 runs
    // for hours, so the whole range is not one of them.
    const PORT_SETS = [
      ['Major', '20 21 22 23 25 53 67 68 69 80 110 111 123 135 137 138 139 143 161 162 389 443 445 465 514 587 636 993 995 1080 1433 1521 1723 2049 3306 3389 5060 5432 5900 6379 8000 8080 8443 8888 9100 9200 11211 27017'],
      ['Web', '80 443 8000 8008 8080 8081 8088 8090 8181 8443 8888 9443 10443'],
      ['Remote', '22 23 3389 5800 5900 5901 5938 5985 5986'],
      ['Files', '21 22 111 139 445 873 2049 3260'],
      ['Print & AV', '515 554 631 8000 8554 9100'],
      ['Database', '1433 1521 3306 5432 6379 9200 11211 27017 27018'],
      ['Extended', '1024 1080 1099 1194 1433 1521 1723 1883 2049 2082 2083 2086 2087 2095 2096 2181 2222 2375 2376 3000 3128 3260 3306 3389 3690 4000 4369 4443 4505 4506 5000 5060 5061 5222 5353 5432 5555 5601 5631 5666 5672 5683 5900 5984 6000 6379 6443 6667 7000 7071 7080 7443 7474 8000 8008 8009 8080 8081 8086 8088 8090 8123 8161 8200 8333 8443 8500 8554 8880 8888 9000 9001 9042 9090 9092 9100 9200 9300 9418 9443 9999 10000 10250 11211 15672 16992 16993 27017 27018 28017 32400 49152 51820'],
      ['All 1-1024', '1-1024'],
    ];

    const scanPref = (() => {
      const blank = { rows: [{ from: '', to: '' }], sets: [], text: '', groups: [] };
      try {
        const raw = JSON.parse(localStorage.getItem(SCAN_KEY) || 'null') || {};
        const rows = Array.isArray(raw.rows) && raw.rows.length
          ? raw.rows
          : [{ from: String(raw.ranges || ''), to: '' }];
        return {
          rows: rows.slice(0, 16).map((r) => ({
            from: String((r && r.from) || '').slice(0, 60),
            to: String((r && r.to) || '').slice(0, 60),
          })),
          sets: Array.isArray(raw.sets) ? raw.sets.map(String).slice(0, 24) : [],
          text: String(raw.text || raw.ports || '').slice(0, 4000),
          mode: ['common', 'specific', 'all'].includes(raw.mode) ? raw.mode : '',
          groups: Array.isArray(raw.groups)
            ? raw.groups.slice(0, 12)
              .map((g) => ({ name: String((g && g.name) || '').slice(0, 24), ports: String((g && g.ports) || '').slice(0, 2000) }))
              .filter((g) => g.name)
            : [],
        };
      } catch { return blank; }
    })();

    const saveScan = () => {
      try { localStorage.setItem(SCAN_KEY, JSON.stringify(scanPref)); } catch { /* blocked */ }
    };
    const listOf = (text) => String(text || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

    // A port entry is one number, or a pair such as 8000-8100.
    const expandPorts = (text, out) => {
      for (const tok of listOf(text)) {
        const m = /^(\d{1,5})\s*-\s*(\d{1,5})$/.exec(tok) || /^(\d{1,5})$/.exec(tok);
        if (!m) continue;
        const a = Number(m[1]);
        const b = m[2] ? Number(m[2]) : a;
        for (let p = Math.min(a, b); p <= Math.max(a, b) && out.size < PORT_MAX; p += 1) {
          if (p > 0 && p <= 65535) out.add(p);
        }
      }
      return out;
    };

    const setText = (name) => {
      const known = PORT_SETS.find(([k]) => k === name);
      if (known) return known[1];
      const group = scanPref.groups.find((g) => g.name === name);
      return group ? group.ports : '';
    };

    const scanPorts = () => {
      const out = new Set();
      for (const name of scanPref.sets) expandPorts(setText(name), out);
      expandPorts(scanPref.text, out);
      return [...out].sort((x, y) => x - y);
    };

    // Every address row as one entry: "10.0.0.5-10.0.0.20", a single address,
    // or a network the server understands, "192.168.43.0/24".
    const scanRanges = () => scanPref.rows
      .map((r) => {
        const a = String(r.from || '').trim();
        const b = String(r.to || '').trim();
        if (!a) return '';
        if (!b || b === a) return a;
        return `${a}-${b}`;
      })
      .filter(Boolean)
      .slice(0, 16);

    const scanRows = el('div', {});
    const scanChips = el('div', { class: 'nc-chips' });
    // Three clear ways to say which ports: the usual ones, your own list, or
    // every well-known port. The named sets below are the finer choice.
    const portModes = el('div', { class: 'nc-port-modes' });
    const portHint = el('p', { class: 'nc-port-hint' });
    const COMMON_COUNT = COMMON_PORTS.split(' ').length;
    const modeNow = () => {
      if (scanPref.sets.length) return 'specific';
      if (scanPref.mode === 'specific') return 'specific';
      const t = String(scanPref.text || '').trim();
      if (t === COMMON_PORTS) return 'common';
      if (/^1\s*-\s*1024$/.test(t)) return 'all';
      return 'specific';
    };

    const drawPortModes = () => {
      const now = modeNow();
      portModes.replaceChildren(...[
        ['common', 'Common', `The ${COMMON_COUNT} usual ports: web, mail, files, remote, database, print.`],
        ['specific', 'Specific', 'Your own ports: one, a list, or a range such as 8000-8100.'],
        ['all', 'All', 'Every well-known port, 1 to 1024. A scan takes longer.'],
      ].map(([id, label, tip]) => el('button', {
        type: 'button', class: now === id ? 'on' : '', title: tip, 'data-mode': id,
        onclick: () => setPortMode(id),
      }, label)));
      portHint.textContent = now === 'common'
        ? `${COMMON_COUNT} usual ports. Fast, and the scan finds most devices.`
        : now === 'all'
          ? '1 to 1024. Slower; the cap is 4096 ports for one scan.'
          : 'Type the ports you want, then press Scan now.';
    };

    const setPortMode = (id) => {
      scanPref.sets = [];
      scanPref.mode = id;
      if (id === 'common') scanPref.text = COMMON_PORTS;
      else if (id === 'all') scanPref.text = '1-1024';
      if (id !== 'specific') portsIn.value = scanPref.text;
      saveScan();
      drawChips();
      drawPortModes();
      if (id === 'specific') {
        portsIn.focus();
        portsIn.select();
        portsIn.scrollLeft = 0;
      }
    };
    const groupName = el('input', { type: 'text', placeholder: 'Group name', 'aria-label': 'Group name' });
    const portsIn = el('input', { type: 'text', placeholder: '22, 80, 443, 8000-8100', value: scanPref.text, 'aria-label': 'Scan ports' });
    const portCount = el('p', { class: 'nc-port-count' });

    const updateCount = () => {
      const n = scanPorts().length;
      portCount.textContent = n
        ? `${n} port${n === 1 ? '' : 's'} to try${n >= PORT_MAX ? ` (the cap is ${PORT_MAX})` : ''}.`
        : '';
    };

    const drawRows = () => {
      scanRows.replaceChildren(...scanPref.rows.map((row, i) => {
        const from = el('input', { type: 'text', placeholder: '192.168.43.1', value: row.from, 'aria-label': `Address ${i + 1} from` });
        const to = el('input', { type: 'text', placeholder: '192.168.43.254', value: row.to, 'aria-label': `Address ${i + 1} to` });
        from.addEventListener('change', () => { row.from = from.value.slice(0, 60); saveScan(); });
        to.addEventListener('change', () => { row.to = to.value.slice(0, 60); saveScan(); });
        const del = el('button', {
          type: 'button',
          title: 'Remove this range',
          onclick: () => {
            scanPref.rows = scanPref.rows.filter((r) => r !== row);
            if (!scanPref.rows.length) scanPref.rows = [{ from: '', to: '' }];
            saveScan();
            drawRows();
          },
        }, '×');
        return el('div', { class: 'nc-arow' }, from, el('span', {}, 'to'), to, del);
      }));
    };

    const toggleSet = (name) => {
      scanPref.sets = scanPref.sets.includes(name)
        ? scanPref.sets.filter((n) => n !== name)
        : [...scanPref.sets, name];
      saveScan();
      drawChips();
    };

    const drawChips = () => {
      const chips = [];
      for (const [name] of PORT_SETS) {
        const on = scanPref.sets.includes(name);
        chips.push(el('button', {
          type: 'button',
          class: on ? 'on' : '',
          title: on ? 'Remove this set' : 'Add this set',
          onclick: () => toggleSet(name),
        }, name));
      }
      for (const g of scanPref.groups) {
        const on = scanPref.sets.includes(g.name);
        chips.push(el('span', { class: 'grp' },
          el('button', {
            type: 'button',
            class: on ? 'on' : '',
            title: on ? 'Remove this group' : 'Add this group',
            onclick: () => toggleSet(g.name),
          }, g.name),
          el('button', {
            type: 'button',
            class: 'x',
            title: `Delete the group ${g.name}`,
            onclick: () => {
              scanPref.groups = scanPref.groups.filter((x) => x !== g);
              scanPref.sets = scanPref.sets.filter((n) => n !== g.name);
              saveScan();
              drawChips();
            },
          }, '×')));
      }
      scanChips.replaceChildren(...chips);
      updateCount();
    };

    portsIn.addEventListener('change', () => {
      scanPref.text = portsIn.value.slice(0, 4000);
      scanPref.mode = '';
      saveScan();
      updateCount();
      drawPortModes();
    });

    // A group is the list in the box, kept under a name of your own.
    const saveGroupBtn = el('button', {
      type: 'button',
      onclick: () => {
        const name = groupName.value.trim().slice(0, 24);
        const ports = scanPref.text.trim() || scanPorts().join(' ');
        if (!name) return say('Give the group a name first.', true);
        if (!ports) return say('Type some ports in the box, then save the group.', true);
        scanPref.groups = [...scanPref.groups.filter((g) => g.name !== name), { name, ports }].slice(0, 12);
        if (!scanPref.sets.includes(name)) scanPref.sets.push(name);
        groupName.value = '';
        saveScan();
        drawChips();
        say(`Saved the port group ${name}.`);
      },
    }, 'Save group');
    markify(saveGroupBtn, 'save', 'Save the group');

    const scanBox = el('details', { class: 'nc-scan' },
      el('summary', {}, 'Scan range and ports'),
      el('p', { class: 'nc-more' }, 'One row is one range: fill "from" and "to". Leave "to" empty for a single address. Add as many rows as you need. Empty means the server decides.'),
      scanRows,
      el('div', { class: 'nc-row' },
        markify(el('button', {
          type: 'button',
          onclick: () => {
            if (scanPref.rows.length >= 16) return;
            scanPref.rows.push({ from: '', to: '' });
            saveScan();
            drawRows();
          },
        }, '+ Add range'), 'plus', 'Add a range')),
      el('p', { class: 'nc-port-note' }, 'Ports: Common is the fast choice, Specific takes your own list, All tries every well-known port. The sets below add more.'),
      portModes,
      portHint,
      scanChips,
      portsIn,
      portCount,
      el('div', { class: 'nc-row' }, groupName, saveGroupBtn));

    drawRows();
    drawChips();
    drawPortModes();

    // ------------------------------- the default look of a new object
    // The same three badges come back on every scan: the title, the icon inside
    // and the icon outside. Change the spot, the shape, the size or the title
    // colour here, then press Save defaults. Old tiles keep their own look.
    const normInk = (v) => cleanInk(v) || '#202629';
    const defaultRows = readDefaults().badges;
    const defWrap = el('div', { class: 'nc-badges' });

    const defaultRow = (b, i) => {
      const kindSel = el('select', {}, ...BADGE_KIND_LIST.map(([id, label]) => el('option', { value: id, selected: b.kind === id }, label)));
      const shapeSel = el('select', {}, ...BADGE_SHAPE_LIST.map(([id, label]) => el('option', { value: id, selected: (b.shape || 'circle') === id }, label)));
      const atParts = String(b.at || 'outside-top-right').split('-');
      const sideNow = atParts.slice(1).join('-');
      const ringNow = BADGE_RINGS.some(([id]) => id === atParts[0]) ? atParts[0] : 'outside';
      const ringSel = el('select', {}, ...BADGE_RINGS.map(([id, label]) => el('option', { value: id, selected: ringNow === id }, label)));
      const sideSel = el('select', {}, ...BADGE_SIDES.map(([id, label]) => el('option', { value: id, selected: sideNow === id }, label)));
      const now = Math.max(BADGE_MIN, Math.round(Number(b.size) || 27));
      const sizeNow = now <= 18 ? 'xs' : now <= 24 ? 's' : now <= 30 ? 'sm' : now <= 36 ? 'm' : now <= 44 ? 'ml' : 'l';
      const sizeBtn = sml(BADGE_SIZES.map(([id, label]) => [id, label]), sizeNow,
        (id) => { b.size = (BADGE_SIZES.find(([x]) => x === id) || [0, 0, 27])[2]; drawDefaults(); }, 'Badge size');
      kindSel.addEventListener('change', () => {
        b.kind = kindSel.value;
        if (b.kind === 'type' && !b.src) b.src = 'type:*';
        if (b.kind === 'text' && (!b.shape || b.shape === 'circle')) b.shape = 'rounded';
        drawDefaults();
      });
      shapeSel.addEventListener('change', () => { b.shape = shapeSel.value; });
      ringSel.addEventListener('change', () => { b.at = `${ringSel.value}-${sideSel.value}`; });
      sideSel.addEventListener('change', () => { b.at = `${ringSel.value}-${sideSel.value}`; });
      const inkIn = el('input', { type: 'color', class: 'nc-ink', value: normInk(b.ink), title: 'Title text colour' });
      inkIn.addEventListener('input', () => { b.ink = inkIn.value; });
      const del = el('button', { class: 'nc-del', title: 'Remove this default', onclick: () => {
        defaultRows.splice(i, 1);
        drawDefaults();
      } }, '×');
      return el('div', { class: 'nc-brow' },
        el('div', { class: 'l1' }, kindSel, shapeSel, del),
        el('div', { class: 'l2' }, ringSel, sideSel, sizeBtn),
        ...(b.kind === 'text'
          ? [el('div', { class: 'l3' }, inkIn, el('span', { class: 'hint' }, 'Title text colour.'))]
          : []));
    };

    const addDefault = el('button', { class: 'nc-pick', onclick: () => {
      if (defaultRows.length >= 6) return;
      defaultRows.push({ kind: 'type', src: 'type:*', shape: 'circle', at: 'outside-bottom-right', size: 27, tone: '' });
      drawDefaults();
    } }, 'Add a badge');
    markify(addDefault, 'plus', 'Add a badge');

    const saveDefBtn = el('button', { class: 'nc-pick', onclick: () => {
      saveDefaults({ badges: defaultRows });
      say('Saved the default badges. The next new tile takes them.');
    }     }, 'Save defaults');
    markify(saveDefBtn, 'save', 'Save the defaults');

    const resetDefBtn = el('button', { class: 'nc-pick', onclick: () => {
      defaultRows.splice(0, defaultRows.length, ...DEFAULT_BADGES());
      saveDefaults({ badges: defaultRows });
      drawDefaults();
      say('The three default badges are back.');
    }     }, 'Use the 3 defaults');
    markify(resetDefBtn, 'refresh', 'Use the three defaults');

    const drawDefaults = () => {
      defWrap.replaceChildren(...defaultRows.map((b, i) => defaultRow(b, i)), addDefault);
    };
    drawDefaults();

    const defaultsBox = el('details', { class: 'nc-disp' },
      el('summary', {}, 'Defaults for new objects'),
      el('p', { class: 'nc-more' }, 'The badges a new tile gets, in order: the title first, the icon inside second, the icon outside third. Set the spot, the shape, the size and the title colour here, then press Save defaults.'),
      defWrap,
      el('div', { class: 'nc-row' }, saveDefBtn, resetDefBtn),
      el('div', { class: 'nc-row' },
        el('span', { class: 'hint' }, 'Fit margin'),
        el('button', { class: 'nc-pick', onclick: () => setFitMargin(5) }, '5%'),
        el('button', { class: 'nc-pick', onclick: () => setFitMargin(0) }, '0%')));

    const factsBox = el('div', { class: 'nc-facts' });
    const unplacedBox = el('div', { class: 'nc-unplaced', hidden: true });
    const dispSlot = el('div', { class: 'nc-disp-slot' });
    // The panel is a launcher now: a state line and the buttons. The scan, the
    // defaults, the import and the properties of one object each get a window.
    const fillSel = el('select', { 'aria-label': 'Colour the tiles by' },
      ...FILL_MODES.map(([k, label]) => el('option', { value: k, selected: fillBy() === k }, label)));
    const fillLegend = el('span', { class: 'nc-fill-legend' });
    const drawFillLegend = () => {
      const mode = fillBy();
      const swat = (c) => el('i', { style: { background: c } });
      const rows = mode === 'state'
        ? [['Up', SKIN.up.fill], ['Down', SKIN.down.fill], ['Maint', SKIN.maint.fill], ['?', SKIN.stale.fill]]
        : mode === 'ports'
          ? [['0', PORTS_LOW], ['1-2', mix(PORTS_LOW, PORTS_HIGH, 0.34)],
            ['3-4', mix(PORTS_LOW, PORTS_HIGH, 0.67)], ['5+', PORTS_HIGH]]
          : [['0', '#e7f6ec'], ['25', mix('#e7f6ec', '#fdeaea', 0.25)],
            ['50', mix('#e7f6ec', '#fdeaea', 0.5)], ['100', '#fdeaea']];
      fillLegend.replaceChildren(...rows.map(([t, c]) => el('span', {}, swat(c), t)));
    };
    drawFillLegend();
    // One way to change the look, used by the panel and by the View window.
    function setFillMode(mode) {
      saveFillBy(mode);
      fillSel.value = mode;
      drawFillLegend();
      paint({ quiet: true }).catch(() => {});
      const words = { state: 'the state', ports: 'the open ports', score: 'the fault score' };
      say(mode === 'state' ? 'Tiles take the state colour again.'
        : `Tiles coloured by ${words[mode] || mode}. A colour you set on one tile stays.`);
      refreshViewSoon();
    }
    fillSel.addEventListener('change', () => setFillMode(fillSel.value));
    const winBtn = (key, label, icon) => {
      const b = iconBtn(icon || key, label, () => toggleWindow(key));
      b.dataset.win = key;
      return b;
    };
    // A panel button shows its icon and its word. A person does not have to
    // hover a mark to learn what it does.
    const lp = (b, text) => {
      if (!b) return b;
      b.classList.add('nc-pillbtn');
      if (!b.querySelector('.nc-pill-t')) b.append(el('span', { class: 'nc-pill-t' }, text || ''));
      return b;
    };
    const cableBtn = iconBtn('pin', 'Pin — a point a line can pass through or end on', () => addPin());
    // Two doors in the panel. View reads the map, the record and the display;
    // Edit writes. A tool belongs to the door of what it changes.
    const MODE_KEY = 'netcraft.panelMode';
    const MODE_NOTE = {
      view: 'Look at the map, the record and the display. Nothing here changes the board.',
      edit: 'Change the board, the devices and the pages. Every change has an undo.',
    };
    let panelMode = 'view';
    let viewWin = null;
    try { panelMode = localStorage.getItem(MODE_KEY) === 'edit' ? 'edit' : 'view'; } catch { /* blocked */ }
    function setPanelMode(mode) {
      panelMode = mode === 'edit' ? 'edit' : 'view';
      try { localStorage.setItem(MODE_KEY, panelMode); } catch { /* blocked */ }
      for (const b of panel.querySelectorAll('.nc-mode')) {
        const on = b.dataset.mode === panelMode;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
      }
      for (const boxEl of panel.querySelectorAll('.nc-mode-body')) boxEl.hidden = boxEl.dataset.mode !== panelMode;
      const note = panel.querySelector('.nc-mode-note');
      if (note) note.textContent = MODE_NOTE[panelMode];
      const body = panel.querySelector('#nc-body');
      if (body) body.scrollTop = 0;
    }
    // The open windows, named by their id: a short line for a bug report.
    const winsLine = el('p', { id: 'nc-wins', class: 'nc-wins', hidden: true });
    pulseToggleBtn = lp(iconBtn('live', 'Pulse on or off', () => setPulseOn(!pulseOn)),
      pulseOn ? 'Pulse: on' : 'Pulse: off');
    pulseToggleBtn.setAttribute('aria-pressed', String(pulseOn));
    pulseAllBtn = lp(iconBtn('live', 'Pulse every device', () => openPulseAll()), 'Pulse all');
    pulseAllBtn.disabled = !pulseOn;
    pulseCountEl = el('button', { type: 'button', class: 'nc-pulse-count nc-pulse-open',
      title: 'Open the pulse history', onclick: () => openPulseHistory() }, 'No pulse yet.');
    // The overall map in one line: how many boards, and how many need a look.
    const mapsLine = el('button', { type: 'button', class: 'nc-maps-line', hidden: 'hidden',
      title: 'Open the overall map', onclick: () => openLayout() }, '');
    const panel = el('aside', { id: 'nc-panel' },
      el('header', {}, el('b', {}, 'NetCraft'),
        el('span', { class: 'nc-ver', title: 'The build of netcraft.js that this page loaded' }, `v${BUILD}`), dot,
        el('button', { id: 'nc-min', title: 'Hide or show', onclick: () => { panel.dataset.min = panel.dataset.min === '1' ? '0' : '1'; } }, '–')),
      el('div', { id: 'nc-body' },
        state,
        countsRow,
        el('div', { class: 'nc-flowwrap' }, digestLine, riskLine, probeLine, liveLine, makeFlow()),
        el('div', { class: 'nc-modes', role: 'tablist', 'aria-label': 'View or edit' },
          el('button', { type: 'button', class: 'nc-mode on', 'data-mode': 'view', role: 'tab', 'aria-selected': 'true',
            onclick: () => setPanelMode('view') }, 'View'),
          el('button', { type: 'button', class: 'nc-mode', 'data-mode': 'edit', role: 'tab', 'aria-selected': 'false',
            onclick: () => setPanelMode('edit') }, 'Edit')),
        el('p', { class: 'nc-mode-note' }, MODE_NOTE.view),
        el('div', { class: 'nc-mode-body', 'data-mode': 'view' },
          el('div', { class: 'nc-row' },
            lp(iconBtn('view', 'View… — a still picture, the status, where the marks sit, and the display choices', () => openView()), 'View…'),
            lp(statusBtn, 'Status…'), lp(hostBtn, 'Hosts…'), lp(histBtn, 'History…')),
          el('div', { class: 'nc-row' },
            lp(pathBtn, 'Path…'),
            lp(iconBtn('traffic', 'Traffic… — read Prometheus', () => openTraffic()), 'Traffic…'),
            lp(debugBtn, 'Debug…'), lp(winBtn('probe', 'Probe…', 'probe'), 'Probe…'),
            lp(iconBtn('zone', 'Overall map — every board as one card', () => openLayout()), 'Maps…')),
          el('div', { class: 'nc-row' },
            lp(winBtn('subnet', 'Subnet…', 'subnet'), 'Subnet…'),
            lp(winBtn('dns', 'DNS…', 'dns'), 'DNS…'),
            (() => { const b = lp(iconBtn('merge', 'Merge table…', () => { drawMerge(); toggleWindow('merge'); }), 'Merge…'); b.dataset.win = 'merge'; return b; })(),
            lp(iconBtn('icons', 'Icon board…', () => openIconBoard()), 'Icons…'),
            lp(platesBtn, 'Plates')),
          el('div', { class: 'nc-row' }, pulseToggleBtn, pulseAllBtn),
          pulseCountEl,
          mapsLine,
          el('div', { class: 'nc-fillrow' }, el('span', {}, 'Fill by'), fillSel, fillLegend)),
        el('div', { class: 'nc-mode-body', 'data-mode': 'edit', hidden: 'hidden' },
          el('div', { class: 'nc-row' }, lp(scanBtn, 'Scan now'), lp(stopBtn, 'Stop'),
            lp(winBtn('scan', 'Scan setup…', 'setup'), 'Scan setup…'), lp(placeBtn, 'Add missing')),
          el('div', { class: 'nc-row' }, lp(refreshBtn, 'Refresh'), lp(winBtn('import', 'Import…', 'import'), 'Import…'),
            lp(winBtn('portals', 'Portals…', 'portals'), 'Portals…'), lp(sampleBtn, 'Sample'), lp(forgetBtn, 'Forget links')),
          el('div', { class: 'nc-row' }, lp(iconBtn('props', 'Properties…', () => openProps()), 'Properties…'),
            lp(iconBtn('group', 'Group…', () => openGroup()), 'Group…'),
            lp(iconBtn('connect', 'Connect…', () => openConnect()), 'Connect…'),
            lp(iconBtn('size', 'Size…', () => openSize()), 'Size…')),
          el('div', { class: 'nc-row' },
            lp(iconBtn('zone', 'Zone…', () => openZone()), 'Zone…'),
            lp(iconBtn('plates', 'Services…', () => openServices()), 'Services…'),
            lp(cableBtn, 'Pin'),
            lp(iconBtn('check', 'Checks…', () => openChecksForSelection()), 'Checks…')),
          el('div', { class: 'nc-row' },
            lp(iconBtn('rack', 'Rack…', () => openRack()), 'Rack…'),
            lp(iconBtn('library', 'Library…', () => openLibrary()), 'Library…'),
            lp(iconBtn('discover', 'Discover…', () => openDiscover()), 'Discover…'),
            lp(winBtn('defaults', 'Defaults…', 'defaults'), 'Defaults…'))),
        unplacedBox,
        el('p', { class: 'nc-hint' }, 'A tile is a device object, not a picture. Move, label and link it as you like; undo keeps every change you make. Click a tile to select it, shift-click to add more, then Group… or Connect… works on all of them. Click a tile, then click its words to write: a device tile takes a name, a plain box takes the words. Click a badge to write on it. Press a tile twice, off the words, for its device card.'), winsLine));
    document.body.append(panel);
    setPanelMode(panelMode);
    // The digest follows the record, not the paint: one read at the start, and
    // one after each write.
    setTimeout(() => { drawDigest().catch(() => {}); drawRisk(); }, 700);

    // The name of the board, on the map: a board is one section of the
    // network, so the section title sits at the edge of the map. A press
    // renames it with the app's own dialog.
    const sectionPlate = el('button', {
      type: 'button', id: 'nc-section', hidden: true,
      title: 'This board is one section of the network. Press to rename it.',
      onclick: async () => {
        const current = sectionName();
        if (typeof window.askText !== 'function') return;
        const next = await window.askText('Section name', current, {
          hint: 'It shows on the map and on the board tab.',
        });
        if (next === null || !next.trim()) return;
        try { CraftBoard.run('board.rename', { name: next.trim() }); } catch { /* not ready */ }
        drawSection();
      },
    });
    (document.getElementById('stage') || document.body).append(sectionPlate);

    function sectionName() {
      try { return String(CraftBoard.run('info').board.name || ''); } catch { return ''; }
    }
    function drawSection() {
      const name = sectionName();
      let pct = '';
      try {
        const sc = Number(CraftBoard.run('view').scale) || 1;
        const p = sc * 100;
        pct = `${p < 10 ? p.toFixed(1) : Math.round(p)}%`;
      } catch { /* not ready */ }
      const text = name ? `Section · ${name}${pct ? ` · ${pct}` : ''}` : '';
      if (sectionPlate.hidden !== !text) sectionPlate.hidden = !text;
      if (sectionPlate.textContent !== text) sectionPlate.textContent = text;
    }
    drawSection();

    // The text tools belong with the properties, not over the map: bold,
    // italic, underline, alignment and ink sit under the state line, and show
    // only while words are being written.
    {
      const rte = document.querySelector('#inline-rte');
      const body = panel.querySelector('#nc-body');
      if (rte && body) {
        const slot = el('div', { id: 'nc-rte-slot', class: 'nc-rte' });
        body.insertBefore(slot, body.firstChild ? body.firstChild.nextSibling : null);
        slot.append(rte);
      }
    }

    // ------------------------------------------------------------ the windows
    // Each job gets a window of its own: the scan, the defaults for new objects,
    // the import, and the properties of the selected object. A person sets up
    // one thing at a time, and the map stays in view.
    const winEls = new Map();
    let winZ = 1800;

    // One line with the id of every NetCraft window that is open now.
    function drawWinsLine() {
      const ids = [];
      for (const box of winEls.values()) if (!box.hidden) ids.push(box.id);
      for (const id of ['nc-dev', 'nc-pick', 'nc-status', 'nc-fan', 'nc-scanask', 'nc-scanres', 'nc-blib']) {
        const n = document.getElementById(id);
        if (n && !n.hidden) ids.push(id);
      }
      const text = ids.length ? `Windows: ${ids.join(' · ')}` : '';
      if (winsLine.hidden !== !ids.length) winsLine.hidden = !ids.length;
      if (winsLine.textContent !== text) winsLine.textContent = text;
    }
    let winsQueued = false;
    const drawWinsSoon = () => {
      if (winsQueued) return;
      winsQueued = true;
      requestAnimationFrame(() => { winsQueued = false; drawWinsLine(); });
    };
    try {
      new MutationObserver(drawWinsSoon)
        .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    } catch { /* older browser */ }

    function makeWindow(key, title, body) {
      const box = el('aside', { class: 'nc-win', id: `nc-win-${key}`, hidden: true, 'aria-label': title },
        el('header', {},
          el('b', {}, title),
          el('span', { class: 'nc-win-sp' }),
          dbg(`nc-win-${key}`),
          el('button', { class: 'x', title: 'Close', onclick: () => closeWindow(key) }, '×')),
        el('div', { class: 'nc-win-body' }, body));
      box.addEventListener('pointerdown', () => {
        winZ += 1;
        box.style.zIndex = String(winZ);
      });
      document.body.append(box);
      winEls.set(key, box);
      return box;
    }

    // Each window is its own process. More than one can be open; each new one
    // steps down a little so its header stays in reach. Properties keeps its
    // own spot at the top left.
    function openWindow(key) {
      const box = winEls.get(key);
      if (!box) return;
      if (key !== 'properties') {
        const other = [...winEls.entries()].filter(([k, w]) => k !== key && k !== 'properties' && !w.hidden).length;
        box.style.left = `${16 + other * 26}px`;
        box.style.bottom = `${52 + other * 26}px`;
      }
      box.hidden = false;
      winZ += 1;
      box.style.zIndex = String(winZ);
      const btn = panel.querySelector(`[data-win="${key}"]`);
      if (btn) btn.setAttribute('aria-pressed', 'true');
    }

    function closeWindow(key) {
      const box = winEls.get(key);
      if (!box) return;
      box.hidden = true;
      const btn = panel.querySelector(`[data-win="${key}"]`);
      if (btn) btn.setAttribute('aria-pressed', 'false');
    }

    function toggleWindow(key) {
      const box = winEls.get(key);
      if (!box) return;
      if (box.hidden) openWindow(key); else closeWindow(key);
    }

    // Take what a details box holds, without its own summary line.
    function moveInto(win, from) {
      const body = win.querySelector('.nc-win-body');
      for (const kid of [...from.children]) {
        if (kid.tagName === 'SUMMARY') continue;
        body.append(kid);
      }
    }

    const scanWin = makeWindow('scan', 'Scan setup', el('div', { class: 'nc-win-lead' }));
    scanWin.querySelector('.nc-win-lead').append(
      el('p', { class: 'nc-more' }, 'One row is one range. Leave "to" empty for a single address. Empty means the server decides.'));
    {
      const from = scanBox;
      const body = scanWin.querySelector('.nc-win-body');
      for (const kid of [...from.children]) {
        if (kid.tagName === 'SUMMARY' || kid.classList.contains('nc-more')) continue;
        body.append(kid);
      }
    }

    const defaultsWin = makeWindow('defaults', 'Defaults for new objects', el('div', {}));
    moveInto(defaultsWin, defaultsBox);
    defaultsWin.querySelector('.nc-win-body').append(
      el('h5', {}, 'What a new tile shows'), dispSlot);

    const importWin = makeWindow('import', 'Import from another scanner', el('div', {}));
    moveInto(importWin, importPanel());

    // A subnet calculator, the same tool NETworkManager has. It is all local
    // arithmetic: an address and a prefix in, the range and the mask out.
    const subnetWin = makeWindow('subnet', 'Subnet calculator', el('div', {}));
    {
      const subnetIn = el('input', { type: 'text', class: 'nc-subnet-in', spellcheck: 'false',
        'aria-label': 'Address and prefix', placeholder: '192.168.43.10/24' });
      const subnetOut = el('div', { class: 'nc-subnet-out' });
      const subnetNote = el('p', { class: 'nc-sub-note' });
      const subnetCopy = el('button', { onclick: () => {
        const v = subnetCopy.dataset.cidr;
        if (!v) return;
        copyText(v);
        say(`Copied ${v}.`);
      } }, 'Copy the range');
      markify(subnetCopy, 'copy', 'Copy the range');
      const fmtIp = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
      const drawSubnet = () => {
        const raw = subnetIn.value.trim();
        const m = /^(\d{1,3}(?:\.\d{1,3}){3})(?:\s*\/\s*(\d{1,2}))?$/.exec(raw);
        if (!m) {
          subnetOut.replaceChildren();
          subnetNote.textContent = 'Type four numbers, then / and the prefix, such as 192.168.43.10/24.';
          delete subnetCopy.dataset.cidr;
          return;
        }
        const parts = m[1].split('.').map(Number);
        const p = m[2] === undefined ? 24 : Number(m[2]);
        if (parts.some((n) => n > 255) || p > 32) {
          subnetOut.replaceChildren();
          subnetNote.textContent = 'Each part of the address is 0 to 255, and the prefix is 0 to 32.';
          delete subnetCopy.dataset.cidr;
          return;
        }
        const val = ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
        const mask = p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0;
        const net = (val & mask) >>> 0;
        const wild = (~mask) >>> 0;
        const bcast = (net | wild) >>> 0;
        const size = 2 ** (32 - p);
        const first = p >= 31 ? net : net + 1;
        const last = p >= 31 ? bcast : bcast - 1;
        const hosts = p >= 31 ? size : Math.max(0, size - 2);
        subnetOut.replaceChildren(
          el('div', { class: 'nc-sub-row' }, el('span', {}, 'Network'), el('b', {}, `${fmtIp(net)}/${p}`)),
          el('div', { class: 'nc-sub-row' }, el('span', {}, 'First host'), el('b', {}, fmtIp(first))),
          el('div', { class: 'nc-sub-row' }, el('span', {}, 'Last host'), el('b', {}, fmtIp(last))),
          el('div', { class: 'nc-sub-row' }, el('span', {}, 'Broadcast'), el('b', {}, fmtIp(bcast))),
          el('div', { class: 'nc-sub-row' }, el('span', {}, 'Hosts'), el('b', {}, hosts.toLocaleString())),
          el('div', { class: 'nc-sub-row' }, el('span', {}, 'Netmask'), el('b', {}, fmtIp(mask))),
          el('div', { class: 'nc-sub-row' }, el('span', {}, 'Wildcard'), el('b', {}, fmtIp(wild))));
        subnetNote.textContent = p === 32 ? 'One address: no network and no broadcast.'
          : p === 31 ? 'Two addresses: both are hosts.' : '';
        subnetCopy.dataset.cidr = `${fmtIp(net)}/${p}`;
      };
      subnetIn.addEventListener('input', drawSubnet);
      subnetWin.querySelector('.nc-win-body').append(
        el('p', { class: 'nc-more' }, 'Type an address with a prefix. The window shows the network, the hosts, the broadcast and the mask.'),
        subnetIn, subnetOut, subnetNote, el('div', { class: 'nc-row' }, subnetCopy));
      const range = String((data && data.range) || '');
      const found = /(\d{1,3}(?:\.\d{1,3}){3})\s*\/\s*(\d{1,2})/.exec(range);
      subnetIn.value = found ? `${found[1]}/${found[2]}` : '192.168.1.0/24';
      drawSubnet();
    }

    // Portals: a Dashy export, a Dashy import and an Nginx Proxy Manager
    // import. The portals make the device pages more accurate.
    const portalsWin = makeWindow('portals', 'Portals', el('div', {}));
    {
      const report = el('p', { class: 'nc-more' }, 'No portal yet.');
      const list = el('div', { class: 'nc-portal-list' });
      const area = el('textarea', { class: 'nc-paste', rows: '4', spellcheck: 'false',
        placeholder: 'Paste a Dashy config or an Nginx Proxy Manager export' });
      const kind = el('select', { 'aria-label': 'What the text is' },
        el('option', { value: 'dashy' }, 'Dashy config'),
        el('option', { value: 'nginx' }, 'Nginx Proxy Manager'));
      const portalFile = el('input', { type: 'file', accept: '.yml,.yaml,.json,.csv,.txt,text/plain', 'aria-label': 'Choose a file' });
      portalFile.style.display = 'none';
      const drawList = () => {
        const map = readPortals();
        const rows = Object.entries(map).filter(([k]) => k.startsWith('ip:'));
        list.replaceChildren(...(rows.length
          ? rows.slice(0, 10).map(([k, v]) => el('div', { class: 'nc-portal-row' },
            el('b', {}, v.title || k.slice(3)), el('span', {}, v.url), el('i', {}, v.source || '')))
          : [el('p', { class: 'nc-more' }, 'No portal yet.')]));
      };
      const run = (text, source) => {
        const items = source === 'nginx' ? parseNpm(text) : parseDashy(text);
        if (!items.length) {
          report.textContent = source === 'nginx'
            ? 'No proxy host found. Use the API JSON, or a CSV with domain and host.'
            : 'No item with a url found.';
          return;
        }
        const { hit, miss } = applyPortals(items, source);
        report.textContent = `${items.length} item${items.length === 1 ? '' : 's'} read · ${hit} matched · ${miss} not matched.`;
        drawList();
        paint();
      };
      const readFile = () => {
        const f = portalFile.files && portalFile.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          area.value = String(reader.result || '').slice(0, 400000);
          run(area.value, kind.value);
        };
        reader.onerror = () => { report.textContent = 'Could not read that file.'; };
        reader.readAsText(f);
      };
      portalFile.addEventListener('change', readFile);
      portalsWin.querySelector('.nc-win-body').append(
        el('p', { class: 'nc-more' }, 'A portal is the page a device serves. Dashy and Nginx Proxy Manager know the real name, such as https://app.example.com. NetCraft uses it in place of an address and a port.'),
        el('div', { class: 'nc-row' }, el('button', { onclick: () => {
          const n = dashyExport();
          report.textContent = n
            ? `Exported ${n} item${n === 1 ? '' : 's'} to dashy-conf.yml.`
            : 'No device has a portal or a web port yet.';
        } }, 'Export Dashy')),
        el('label', { class: 'nc-type' }, el('span', {}, 'Format'), kind),
        area,
        el('div', { class: 'nc-row' },
          markify(el('button', { onclick: () => run(area.value, kind.value) }, 'Read the text'),
            'import', 'Read the text'),
          el('label', { class: 'nc-filelabel', title: 'Choose a file' }, iconSvg('open'), el('span', {}, 'Choose a file'), portalFile)),
        el('div', { class: 'nc-row' }, (() => {
          let armed = false;
          const b = el('button', { onclick: () => {
            if (!armed) {
              armed = true;
              b.textContent = 'Press again to clear';
              setTimeout(() => { armed = false; b.textContent = 'Clear portals'; }, 3000);
              return;
            }
            savePortals({});
            drawList();
            report.textContent = 'The portals are gone.';
            armed = false;
            b.textContent = 'Clear portals';
          } }, 'Clear portals');
          return b;
        })()),
        report,
        list);
      drawList();
    }

    // The merge table: one row for each row of the last import, with the icon
    // of the tile on the left, the device it joined and what changed.
    const mergeWin = makeWindow('merge', 'Merge table', el('div', {}));
    {
      const count = el('p', { class: 'nc-more nc-mt-count' }, 'No import yet.');
      const table = el('table', { class: 'nc-mt' });
      mergeWin.querySelector('.nc-win-body').append(
        el('p', { class: 'nc-more' }, 'Each row of the last import, the device it joined, and what changed. The icon on the left is the tile icon.'),
        count, table);
    }

    // The merge table draws from the stored rows, so a reload keeps it.
    function drawMerge() {
      const m = readMerge();
      const rows = m.rows || [];
      const count = mergeWin.querySelector('.nc-mt-count');
      const table = mergeWin.querySelector('.nc-mt');
      count.textContent = rows.length
        ? `${rows.length} row${rows.length === 1 ? '' : 's'} · ${new Date(m.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`
        : 'No import yet.';
      table.replaceChildren(
        el('thead', {}, el('tr', {},
          el('th', { class: 'nc-mt-ico' }, ''),
          el('th', {}, 'Name'),
          el('th', {}, 'IP'),
          el('th', { class: 'nc-mt-match' }, 'Match'),
          el('th', {}, 'Merged'))),
        el('tbody', {}, ...rows.map((r) => {
          const src = iconUrl(r.icon);
          return el('tr', {},
            el('td', { class: 'nc-mt-ico' }, src ? el('img', { src, alt: '' }) : el('i', {})),
            el('td', { class: 'nc-mt-name' }, el('b', {}, r.name || '—'),
              r.mac ? el('i', { class: 'nc-mt-sub' }, r.mac) : null),
            el('td', { class: 'mono' }, r.ip || '—'),
            el('td', { class: 'nc-mt-match' }, r.match || '—'),
            el('td', { class: 'nc-mt-fields' }, (r.fields || []).map(fieldWord).join(', ') || 'No change'));
        })));
    }

    // A DNS lookup from the browser, with DNS over HTTPS. No server of your
    // own is needed: the page asks a public resolver. RDAP gives the owner of
    // a public address, also over HTTPS. One helper serves the window and the
    // device card.
    async function dohResolve(name, type) {
      const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`,
        { headers: { accept: 'application/dns-json' } });
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      return Array.isArray(j.Answer) ? j.Answer : [];
    }
    // A private address has no public PTR record. Asking a public resolver for
    // one would only send the LAN address out and come back empty.
    const privateV4 = (ip) => {
      const p = String(ip).split('.').map(Number);
      if (p.length !== 4 || p.some((n) => !Number.isFinite(n))) return false;
      return p[0] === 10 || p[0] === 127 || (p[0] === 192 && p[1] === 168)
        || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 169 && p[1] === 254);
    };
    const dnsRow = (type, value, ttl) => el('div', { class: 'nc-dns-row' },
      el('b', {}, type), el('span', { class: 'mono' }, value), el('i', {}, ttl));
    const dnsCache = new Map();

    const dnsWin = makeWindow('dns', 'DNS lookup', el('div', {}));
    {
      const input = el('input', { type: 'text', class: 'nc-subnet-in', spellcheck: 'false', placeholder: 'example.com or 192.168.43.9' });
      const typeSel = el('select', { 'aria-label': 'Record type' },
        ...['A', 'AAAA', 'PTR', 'MX', 'TXT', 'CNAME', 'NS'].map((t) => el('option', { value: t }, t)));
      const out = el('div', { class: 'nc-dns-out' });
      const note = el('p', { class: 'nc-sub-note' });
      const isPublicIp = (ip) => {
        const p = ip.split('.').map(Number);
        if (p.length !== 4 || p.some((n) => !Number.isFinite(n) || n > 255)) return false;
        if (p[0] === 0 || p[0] === 10 || p[0] === 127) return false;
        if (p[0] === 192 && p[1] === 168) return false;
        if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return false;
        if (p[0] === 169 && p[1] === 254) return false;
        return true;
      };
      const run = async () => {
        const raw = input.value.trim();
        if (!raw) return;
        const ip = /^\d{1,3}(\.\d{1,3}){3}$/.test(raw);
        let name = raw;
        let type = typeSel.value;
        if (ip) {
          name = `${raw.split('.').reverse().join('.')}.in-addr.arpa`;
          type = 'PTR';
          typeSel.value = 'PTR';
        }
        note.textContent = 'Looking up…';
        out.replaceChildren();
        try {
          const ans = await dohResolve(name, type);
          if (!ans.length) {
            note.textContent = `No ${type} answer for ${raw}.`;
          } else {
            note.textContent = `${ans.length} answer${ans.length === 1 ? '' : 's'} · ${type}`;
            out.replaceChildren(...ans.map((a) => dnsRow(type, String(a.data).replace(/\.$/, ''), `${a.TTL}s`)));
          }
        } catch {
          note.textContent = 'The lookup failed. This page needs a network connection.';
          return;
        }
        if (ip && isPublicIp(raw)) {
          try {
            const r = await fetch(`https://rdap.org/ip/${raw}`, { headers: { accept: 'application/rdap+json' } });
            if (!r.ok) return;
            const j = await r.json();
            const bits = [j.name || j.handle, j.country,
              j.startAddress && j.endAddress ? `${j.startAddress} – ${j.endAddress}` : ''].filter(Boolean);
            if (bits.length) out.append(el('div', { class: 'nc-dns-who' },
              el('b', {}, 'Who owns it'), el('span', {}, bits.join(' · '))));
          } catch { /* no public record */ }
        }
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
      dnsWin.querySelector('.nc-win-body').append(
        el('p', { class: 'nc-more' }, 'A lookup from this page, with DNS over HTTPS. It needs no server of your own. Type a name, or an address for a PTR lookup.'),
        input,
        el('div', { class: 'nc-row' }, typeSel, el('button', { onclick: run }, 'Look up')),
        note, out);
    }

    // ------------------------------------------ one setting for many tiles
    // Shift-click adds a tile to the selection. The selected tiles keep the
    // order they were picked, so a chain follows the order a person made.
    function selectedDevices() {
      let ids = [];
      try { ids = CraftBoard.run('info').selected || []; } catch { /* not ready */ }
      const byId = new Map(itemsOnBoard().map((x) => [x.id, x]));
      const out = [];
      for (const id of ids) {
        const it = byId.get(id);
        if (it && it.type === 'box' && it.device) out.push(it);
      }
      return out;
    }

    // The selection is the board's, not this window's. This line lets a window
    // know that the selection moved while it was open.
    function selectionSig() {
      try { return (CraftBoard.run('info').selected || []).join(','); } catch { return ''; }
    }
    let groupSig = '';

    const groupWin = makeWindow('group', 'Selected devices', el('div', {}));

    // A setting that is true for many tiles: a body shape, the state colour or
    // a colour of your own, maintenance, or one port table. Each row has a box:
    // only a ticked row reaches the tiles.
    function openGroup() {
      const list = selectedDevices();
      groupSig = selectionSig();
      const body = groupWin.querySelector('.nc-win-body');
      const nameOfTile = (it) => {
        const d = deviceFor(it);
        return it.title || (d && d.ip) || 'Device';
      };
      if (list.length < 2) {
        body.replaceChildren(
          el('p', { class: 'nc-more' }, 'Shift-click two or more device tiles, then press Group… again. A setting you tick applies to every selected tile.'),
          el('p', { class: 'nc-glist' }, list.length ? `Selected: ${nameOfTile(list[0])}.` : 'No device tile is selected.'));
        openWindow('group');
        return;
      }
      const shapeUse = el('input', { type: 'checkbox', 'aria-label': 'Set the body shape' });
      const shapeSel = el('select', { 'aria-label': 'Body shape' }, ...BODY_SHAPES.map(([id, label]) => el('option', { value: id }, label)));
      const maintUse = el('input', { type: 'checkbox', 'aria-label': 'Set maintenance' });
      const maintSel = el('select', { 'aria-label': 'Maintenance' },
        el('option', { value: 'leave' }, 'Leave as it is'),
        el('option', { value: 'on' }, 'On: no polling, amber'),
        el('option', { value: 'off' }, 'Off'));
      const lookUse = el('input', { type: 'checkbox', 'aria-label': 'Set the colour' });
      const followSel = el('select', { 'aria-label': 'Colour' },
        el('option', { value: 'state' }, 'Follow the state colour'),
        el('option', { value: 'mine' }, 'My own colours'));
      const fillIn = el('input', { type: 'color', value: '#e7f6ec', title: 'Fill' });
      const strokeIn = el('input', { type: 'color', value: '#2e7d4f', title: 'Line' });
      const ownRow = el('div', { class: 'nc-grow' }, el('span', { class: 'k' }, ''),
        el('div', { class: 'nc-grow-kids' }, fillIn, strokeIn));
      ownRow.hidden = true;
      followSel.addEventListener('change', () => { ownRow.hidden = followSel.value === 'state'; });
      const portUse = el('input', { type: 'checkbox', 'aria-label': 'Set the port table' });
      const rowsIn = el('input', { type: 'number', min: '1', max: '12', step: '1', value: '2', 'aria-label': 'Port rows' });
      const flowSel = el('select', { 'aria-label': 'How the port table runs' },
        el('option', { value: 'h' }, 'Across'), el('option', { value: 'v' }, 'Down'));
      const report = el('p', { class: 'nc-sub-note' });
      const apply = chip(markify(el('button', { class: 'main' }, `Apply to ${list.length} tiles`),
        'group', 'Apply to the selected tiles'), list.length);
      apply.addEventListener('click', () => {
        // Read the selection again: a person can shift-click while this window
        // is open, and the tiles in front of them are the tiles they mean.
        const now = selectedDevices();
        if (now.length < 2) { report.textContent = 'Select two or more device tiles first.'; return; }
        groupSig = selectionSig();
        const follow = followSel.value === 'state';
        const rows = Math.max(1, Math.min(12, Math.round(Number(rowsIn.value) || 2)));
        let changed = 0;
        for (const it of now) {
          const d = deviceFor(it);
          if (!d) continue;
          const patch = { id: it.id };
          // A shape a person picks stays: the poll must not put the role shape
          // back over it.
          if (shapeUse.checked) { patch.shape = shapeSel.value; patch.shapePicked = true; }
          if (maintUse.checked) patch.maint = maintSel.value === 'on';
          if (lookUse.checked) {
            if (follow) {
              const maint = maintUse.checked ? maintSel.value === 'on' : Boolean(it.maint);
              const skin = SKIN[maint ? 'maint' : stateOf(d)] || SKIN.stale;
              patch.fill = skin.fill;
              patch.stroke = skin.stroke;
              patch.tint = false;
            } else {
              patch.fill = fillIn.value;
              patch.stroke = strokeIn.value;
              patch.tint = true;
            }
          }
          if (portUse.checked) {
            patch.portRows = rows;
            patch.portFlow = flowSel.value;
            patch.portGrid = gridFrom(portsTotal(it, d), rows, flowSel.value);
          }
          if (Object.keys(patch).length === 1) continue;
          try { CraftBoard.run('update', patch); changed += 1; } catch { /* gone */ }
        }
        if (!changed) { report.textContent = 'Tick at least one setting first.'; return; }
        paint({ quiet: true }).catch(() => {});
        scheduleRefreshUi();
        report.textContent = `${changed} tile${changed === 1 ? '' : 's'} changed. Undo takes back one tile at a time.`;
        say(`${changed} tile${changed === 1 ? '' : 's'} changed. Undo takes back one tile at a time.`);
      });
      body.replaceChildren(
        el('p', { class: 'nc-more' }, `${list.length} device tiles selected. Tick a setting, then press Apply.`),
        el('p', { class: 'nc-glist' }, list.slice(0, 10).map(nameOfTile).join(' · ') + (list.length > 10 ? ' …' : '')),
        el('div', { class: 'nc-grow' }, shapeUse, el('span', { class: 'k' }, 'Body'),
          el('div', { class: 'nc-grow-kids' }, shapeSel)),
        el('div', { class: 'nc-grow' }, maintUse, el('span', { class: 'k' }, 'Maintenance'),
          el('div', { class: 'nc-grow-kids' }, maintSel)),
        el('div', { class: 'nc-grow' }, lookUse, el('span', { class: 'k' }, 'Colour'),
          el('div', { class: 'nc-grow-kids' }, followSel)),
        ownRow,
        el('div', { class: 'nc-grow' }, portUse, el('span', { class: 'k' }, 'Port table'),
          el('div', { class: 'nc-grow-kids' }, rowsIn, el('span', { class: 'hint' }, 'rows'), flowSel)),
        el('div', { class: 'nc-gapply' }, apply),
        report);
      openWindow('group');
    }

    // ---------------------------------------------------------- join the tiles
    const connectWin = makeWindow('connect', 'Connect tiles', el('div', {}));
    let connectSig = '';

    // Three orders: the order the tiles were picked, a reading order across the
    // map, or one down each column. A row of tiles 40 px apart counts as one
    // band, so a chain does not zigzag on a small difference in height.
    function orderTiles(list, mode) {
      const copy = list.slice();
      if (mode === 'across') {
        copy.sort((a, b) => (Math.round(Number(a.y || 0) / 40) - Math.round(Number(b.y || 0) / 40))
          || (Number(a.x || 0) - Number(b.x || 0)));
      } else if (mode === 'down') {
        copy.sort((a, b) => (Math.round(Number(a.x || 0) / 40) - Math.round(Number(b.x || 0) / 40))
          || (Number(a.y || 0) - Number(b.y || 0)));
      }
      return copy;
    }

    // The pairs a kind of run makes: a chain, a star from the first tile, or
    // every pair once.
    function linkPairs(list, kind) {
      const out = [];
      if (kind === 'star') {
        for (let i = 1; i < list.length; i += 1) out.push([list[0], list[i]]);
      } else if (kind === 'all') {
        for (let i = 0; i < list.length; i += 1) {
          for (let j = i + 1; j < list.length; j += 1) out.push([list[i], list[j]]);
        }
      } else {
        for (let i = 1; i < list.length; i += 1) out.push([list[i - 1], list[i]]);
      }
      return out;
    }

    function openConnect() {
      const list = selectedDevices();
      connectSig = selectionSig();
      const body = connectWin.querySelector('.nc-win-body');
      if (list.length < 2) {
        body.replaceChildren(
          el('p', { class: 'nc-more' }, 'Shift-click two or more device tiles, then press Connect… again. The links join them in the order you pick, across the map, or down it.'),
          el('p', { class: 'nc-glist' }, list.length ? 'One tile is selected.' : 'No device tile is selected.'));
        openWindow('connect');
        return;
      }
      const orderSel = el('select', { 'aria-label': 'Order of the tiles' },
        el('option', { value: 'pick' }, 'In the order you picked'),
        el('option', { value: 'across' }, 'Across: left to right, then down'),
        el('option', { value: 'down' }, 'Down: top to bottom, then across'));
      const kindSel = el('select', { 'aria-label': 'Kind of run' },
        el('option', { value: 'chain' }, 'Chain: each to the next'),
        el('option', { value: 'star' }, 'Star: the first to each other'),
        el('option', { value: 'all' }, 'All pairs: every tile to every tile'));
      const dirSel = el('select', { 'aria-label': 'Arrow direction' },
        el('option', { value: 'down' }, 'Down: the next tile takes the arrow'),
        el('option', { value: 'up' }, 'Up: the first tile takes the arrow'),
        el('option', { value: 'both' }, 'Both ends'));
      // A cable joins two peers. A need says the head is needed by the tail, and
      // takes the port and a short reason. It draws as a dashed line.
      const needSel = el('select', { 'aria-label': 'Kind of link' },
        el('option', { value: 'cable' }, 'Cable: the two tiles are peers'),
        el('option', { value: 'needs' }, 'Needs: the head is needed by the tail'));
      const portIn = el('input', { type: 'number', min: '1', max: '65535', placeholder: '3306',
        'aria-label': 'The port the tail needs' });
      const whyIn = el('input', { type: 'text', maxlength: '120', placeholder: 'web app database',
        'aria-label': 'Why the tail needs the head' });
      const portRow = el('div', { class: 'nc-grow', hidden: true }, el('span', { class: 'k' }, 'Port'), portIn);
      const whyRow = el('div', { class: 'nc-grow', hidden: true }, el('span', { class: 'k' }, 'Why'), whyIn);
      const preview = el('p', { class: 'nc-sub-note' });
      const report = el('p', { class: 'nc-sub-note' });
      // A pair is connected when an arrow joins it, in either direction: one
      // arrow is enough, and Both ends makes the one arrow face both ways. A
      // cable and a need are two different links, so they can sit together.
      const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
      const linkKey = (from, to, need) => `${pairKey(from, to)}|${need ? 'need' : 'cable'}`;
      const existing = () => new Set(itemsOnBoard()
        .filter((a) => a.type === 'arrow' && a.from && a.to)
        .map((a) => linkKey(a.from, a.to, a.dep)));
      // The plan is made from the selection now, not from a copy taken when the
      // window opened: a shift-click can change the set.
      const plan = () => {
        const now = selectedDevices();
        const pairs = linkPairs(orderTiles(now, orderSel.value), kindSel.value);
        const have = existing();
        const need = needSel.value === 'needs';
        let fresh = 0;
        for (const [a, b] of pairs) {
          const from = dirSel.value === 'up' ? b.id : a.id;
          const to = dirSel.value === 'up' ? a.id : b.id;
          if (!have.has(linkKey(from, to, need))) fresh += 1;
        }
        return { list: now, pairs, fresh, need };
      };
      const tooMany = (p) => kindSel.value === 'all' && p.pairs.length > 60;
      const go = markify(el('button', { class: 'main' }, 'Connect'), 'connect', 'Connect the selected tiles');
      const draw = () => {
        const p = plan();
        portRow.hidden = !p.need;
        whyRow.hidden = !p.need;
        if (p.list.length < 2) {
          preview.textContent = 'Shift-click two or more device tiles.';
          go.textContent = 'Connect';
          go.disabled = true;
          return;
        }
        if (tooMany(p)) {
          preview.textContent = `All pairs on ${p.list.length} tiles is ${p.pairs.length} links. Pick Chain or Star.`;
          go.textContent = 'Too many links';
          go.disabled = true;
          return;
        }
        preview.textContent = `${p.list.length} tiles · ${p.pairs.length} ${p.need ? 'need' : 'link'}${p.pairs.length === 1 ? '' : 's'} in the plan`
          + (p.fresh < p.pairs.length ? ` · ${p.pairs.length - p.fresh} already there` : '')
          + (p.need ? ' · the arrow points at the tile that is needed' : '');
        go.textContent = p.fresh > 1 ? `Connect ${p.fresh} ${p.need ? 'needs' : 'links'}`
          : p.fresh === 1 ? (p.need ? 'Connect 1 need' : 'Connect 1 link') : 'Nothing new to connect';
        go.disabled = !p.fresh;
      };
      for (const s of [orderSel, kindSel, dirSel, needSel]) s.addEventListener('change', () => {
        // A need has one direction, so Both ends goes back to Down.
        if (needSel.value === 'needs' && dirSel.value === 'both') dirSel.value = 'down';
        draw();
      });
      go.addEventListener('click', () => {
        const snap = plan();
        if (snap.list.length < 2 || tooMany(snap)) return;
        connectSig = selectionSig();
        const have = existing();
        const pairs = snap.pairs;
        const need = snap.need;
        const port = Math.round(Number(portIn.value));
        const why = whyIn.value.trim().slice(0, 120);
        let n = 0;
        for (const [a, b] of pairs) {
          const from = dirSel.value === 'up' ? b.id : a.id;
          const to = dirSel.value === 'up' ? a.id : b.id;
          if (have.has(linkKey(from, to, need))) continue;
          try {
            CraftBoard.run('connect', { from, to, line: 'orthogonal',
              ...(dirSel.value === 'both' ? { ends: 'both' } : {}),
              ...(need ? { dep: true, color: '#8a5a2b',
                label: `needs ${port > 0 && port < 65536 ? port : 'a service'}`,
                ...(port > 0 && port < 65536 ? { port } : {}),
                ...(why ? { why } : {}), source: 'said' } : {}) });
            have.add(linkKey(from, to, need));
            n += 1;
          } catch { /* gone */ }
        }
        draw();
        if (!n) return;
        paint({ quiet: true }).catch(() => {});
        scheduleRefreshUi();
        report.textContent = `${n} ${need ? 'need' : 'link'}${n === 1 ? '' : 's'} added. Undo takes back one at a time.`;
        if (need) log('out', `Needs: ${n} added${port > 0 ? ` on port ${port}` : ''}${why ? ` · ${why}` : ''}`);
        say(`${n} ${need ? 'need' : 'link'}${n === 1 ? '' : 's'} added between the selected tiles.`);
      });
      body.replaceChildren(
        el('p', { class: 'nc-more' }, 'Join the selected device tiles with links. The order and the arrow head are yours to choose.'),
        el('div', { class: 'nc-grow' }, el('span', { class: 'k' }, 'Order'), orderSel),
        el('div', { class: 'nc-grow' }, el('span', { class: 'k' }, 'Links'), kindSel),
        el('div', { class: 'nc-grow' }, el('span', { class: 'k' }, 'Arrow'), dirSel),
        el('div', { class: 'nc-grow' }, el('span', { class: 'k' }, 'Kind'), needSel),
        portRow,
        whyRow,
        preview,
        el('div', { class: 'nc-gapply' }, go),
        report);
      draw();
      openWindow('connect');
    }

    // ------------------------------------------------------------ a standard size
    // A copy can land at an odd size: a hand-resized tile, a picture in a box, a
    // board made before the sizes were fixed. This window puts one object, or a
    // whole selection, back on a standard size. Three of the sizes are the same
    // numbers the panel uses, so such a tile keeps in step with the default.
    function selectedSizable() {
      let ids = [];
      try { ids = CraftBoard.run('info').selected || []; } catch { /* not ready */ }
      const byId = new Map(itemsOnBoard().map((x) => [x.id, x]));
      return ids.map((id) => byId.get(id))
        .filter((x) => x && ['box', 'note', 'image'].includes(x.type));
    }
    let sizeSig = '';
    // The line a press leaves in the window. A new selection clears it.
    let sizeNote = '';
    const sizeWin = makeWindow('size', 'Size', el('div', {}));

    // A board keeps a default size of its own: a map of tiles and a rack of
    // tiles want different heights. The choice is a setting, kept per board id
    // in this browser, so no paste and no undo touches it.
    const BOARD_SIZE_KEY = 'netcraft.boardSize';
    const boardSizeMap = () => {
      try { return JSON.parse(localStorage.getItem(BOARD_SIZE_KEY) || '{}') || {}; } catch { return {}; }
    };
    const boardKey = () => {
      try { return String(CraftBoard.run('info').board.id || ''); } catch { return ''; }
    };

    // The pulse log lives with the board, so two boards do not mix their
    // answers. A full or blocked storage drops the save, not the pulse.
    const pulsesKey = () => `netcraft.pulses.${boardKey() || 'board'}`;
    function loadPulses() {
      try {
        const raw = JSON.parse(localStorage.getItem(pulsesKey()) || 'null');
        pulseLog = { items: (Array.isArray(raw && raw.items) ? raw.items : [])
          .map(cleanPulse).filter(Boolean).slice(0, MAX_PULSES) };
      } catch { pulseLog = { items: [] }; }
    }
    function savePulses() {
      try { localStorage.setItem(pulsesKey(), JSON.stringify(pulseLog)); } catch { /* full or blocked */ }
    }
    function pulseCountLine() {
      const c = pulseCounts(pulseLog);
      return c.total ? `${c.total} of ${MAX_PULSES} kept · ${c.ok} ok · ${c.warn} warn · ${c.bad} bad` : 'No pulse yet.';
    }
    const whenWords = (at) => new Date(at).toLocaleString([],
      { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    function drawPulseLine() {
      if (pulseCountEl) pulseCountEl.textContent = pulseCountLine();
    }
    function recordPulse(entry) {
      pulseLog = addPulse(pulseLog, entry);
      savePulses();
      drawPulseLine();
    }
    function setPulseOn(on) {
      pulseOn = Boolean(on);
      try { localStorage.setItem(PULSE_ON_KEY, pulseOn ? '1' : '0'); } catch { /* blocked */ }
      if (pulseToggleBtn) {
        const t = pulseToggleBtn.querySelector('.nc-pill-t');
        if (t) t.textContent = pulseOn ? 'Pulse: on' : 'Pulse: off';
        pulseToggleBtn.setAttribute('aria-pressed', String(pulseOn));
      }
      liveLine.hidden = !pulseOn;
      if (pulseAllBtn) pulseAllBtn.disabled = !pulseOn;
      if (syncCardPulse) syncCardPulse();
      markTiles();
      drawPulseLine();
      if (pulseAllWin && !pulseAllWin.hidden) refreshPulseAll();
      say(pulseOn ? 'The pulse is on. A green pip beats on each device that answers.'
        : 'The pulse is off. The stored pulses stay.');
    }
    loadPulses();
    drawPulseLine();
    liveLine.hidden = !pulseOn;
    const boardSizeOf = (id) => {
      const s = boardSizeMap()[id];
      return SIZE_H[s] ? s : display.size;
    };
    const writeBoardSize = (id, size) => {
      if (!id || !SIZE_H[size]) return;
      try {
        const m = boardSizeMap();
        m[id] = size;
        localStorage.setItem(BOARD_SIZE_KEY, JSON.stringify(m));
      } catch { /* blocked */ }
    };
    // The other settings of a board, kept per board id: the speed words on a
    // tile, and room for the next setting. A board file carries them.
    const BOARD_CFG_KEY = 'netcraft.boardSettings';
    const boardCfgMap = () => {
      try { return JSON.parse(localStorage.getItem(BOARD_CFG_KEY) || '{}') || {}; } catch { return {}; }
    };
    const boardCfg = () => boardCfgMap()[boardKey()] || {};
    const writeBoardCfg = (patch) => {
      const id = boardKey();
      if (!id) return {};
      const all = boardCfgMap();
      const next = { ...(all[id] || {}), ...patch };
      for (const [k, v] of Object.entries(next)) {
        if (v === undefined || v === null || v === '') delete next[k];
      }
      all[id] = next;
      try { localStorage.setItem(BOARD_CFG_KEY, JSON.stringify(all)); } catch { /* blocked */ }
      return next;
    };
    // The panel default follows the board in front of the person.
    function followBoardSize() {
      const want = boardSizeOf(boardKey());
      if (SIZE_H[want] && display.size !== want) {
        display.size = want;
        setDisplay();
      }
      return want;
    }

    // A size that is not one of the standard ones. A copy that landed at an odd
    // size is easy to find, and one press puts all of them back.
    const standardAt = (it) => SIZE_STEPS.some(([, , w, h]) => w === Math.round(Number(it.w) || 0)
      && h === Math.round(Number(it.h) || 0));

    // How many lines the words of a tile take at its width, so its height can
    // follow them. A canvas measures the same font the tile draws.
    const wrapLines = (text, width, fontPx) => {
      const cv = document.createElement('canvas').getContext('2d');
      cv.font = `${fontPx}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      const maxW = Math.max(30, width - 20);
      let lines = 0;
      for (const para of String(text || '').split('\n')) {
        if (!para.trim()) { lines += 1; continue; }
        let line = '';
        for (const word of para.split(/\s+/)) {
          const next = line ? `${line} ${word}` : word;
          if (!line || cv.measureText(next).width <= maxW) { line = next; continue; }
          lines += 1;
          line = word;
        }
        lines += 1;
      }
      return Math.max(1, lines);
    };
    const fitHeight = (it) => {
      const words = String(it.label || it.title || '');
      // A picture has no words to fit, so it keeps the height it has.
      if (!words.trim()) return Math.round(Number(it.h) || 156);
      const px = Number(it.fontSize) || SIZE_FONT[display.size] || 11;
      const lines = wrapLines(words, Math.round(Number(it.w) || TILE_STD_W), px);
      return Math.max(SIZE_MIN, Math.min(SIZE_MAX_H, Math.round(lines * (px * 1.4) + 18)));
    };

    function openSize() {
      const list = selectedSizable();
      const nextSig = selectionSig();
      if (sizeSig && nextSig !== sizeSig) sizeNote = '';
      sizeSig = nextSig;
      const body = sizeWin.querySelector('.nc-win-body');
      if (!list.length) {
        body.replaceChildren(
          el('p', { class: 'nc-more' }, 'Select one object, or shift-click a group of them, then press Size… again. Every object takes the size you pick.'));
        openWindow('size');
        return;
      }
      const first = list[0];
      const w0 = Math.round(Number(first.w) || 0);
      const h0 = Math.round(Number(first.h) || 0);
      const allSame = list.every((x) => Math.round(Number(x.w) || 0) === w0
        && Math.round(Number(x.h) || 0) === h0);
      const preset = allSame ? SIZE_STEPS.find(([, , w, h]) => w === w0 && h === h0) : null;
      // The default size is the one this board gives a new tile. An object that
      // still follows it shows that size in the list.
      const defKey = boardSizeOf(boardKey());
      const defH = SIZE_H[defKey] || 156;
      const defFont = SIZE_FONT[defKey] || 11;
      const follows = allSame && !first.sizePicked && w0 === TILE_STD_W && h0 === defH;
      let pick = follows ? 'default' : preset ? preset[0] : 'normal';
      const radios = [];
      const sizeRow = (value, label, note) => {
        const r = el('input', { type: 'radio', name: 'nc-size', value, checked: pick === value });
        radios.push(r);
        // The row listens from the start: the rows are made before the list is
        // placed in the window, so one loop at the end would find none.
        r.addEventListener('change', () => { if (r.checked) { pick = value; draw(); } });
        return el('label', { class: 'nc-sizerow' }, r,
          el('span', { class: 'lab' }, label), el('span', { class: 'dim' }, note));
      };
      const wIn = el('input', { type: 'number', min: String(SIZE_MIN), max: String(SIZE_MAX_W), step: '1',
        value: String(w0 || TILE_W), 'aria-label': 'Width in pixels' });
      const hIn = el('input', { type: 'number', min: String(SIZE_MIN), max: String(SIZE_MAX_H), step: '1',
        value: String(h0 || 156), 'aria-label': 'Height in pixels' });
      const customRow = el('div', { class: 'nc-sizecustom' },
        el('span', {}, 'Width'), wIn, el('span', {}, '×'), hIn, el('span', {}, 'px'));
      const preview = el('p', { class: 'nc-sub-note' });
      const report = el('p', { class: 'nc-sub-note' });
      const want = () => {
        // Default: the size of a new tile, and back in step with the panel.
        if (pick === 'default') return { w: TILE_STD_W, h: defH, font: defFont, follow: true };
        if (pick === 'custom') {
          return {
            w: Math.max(SIZE_MIN, Math.min(SIZE_MAX_W, Math.round(Number(wIn.value) || TILE_W))),
            h: Math.max(SIZE_MIN, Math.min(SIZE_MAX_H, Math.round(Number(hIn.value) || 156))),
          };
        }
        if (pick === 'same') return { w: Math.max(SIZE_MIN, w0), h: Math.max(SIZE_MIN, h0) };
        // Fit: each object keeps its width and takes the height its words need.
        if (pick === 'fit') return { w: w0, h: fitHeight(first), fit: true };
        const s = SIZE_STEPS.find(([k]) => k === pick) || SIZE_STEPS[2];
        return { w: s[2], h: s[3], font: s[4] };
      };
      const draw = () => {
        const s = want();
        preview.textContent = pick === 'fit'
          ? `${list.length} object${list.length === 1 ? '' : 's'} → the height fits the words`
            + (list.length === 1 ? ` (${s.h} px)` : ' · each keeps its width')
          : `${list.length} object${list.length === 1 ? '' : 's'} → ${s.w} × ${s.h} px`
            + (pick === 'same' ? ' · the size of the first object' : '')
            + (s.follow ? ' · follows this board' : '');
        customRow.hidden = pick !== 'custom';
        if (oddBtn) {
          oddBtn.hidden = !odd.length;
          const title = `Fix ${odd.length} odd size${odd.length === 1 ? '' : 's'}`;
          oddBtn.title = title;
          oddBtn.setAttribute('aria-label', title);
          const n = oddBtn.querySelector('.nc-n');
          if (n) n.textContent = String(odd.length);
        }
      };
      customRow.hidden = pick !== 'custom';
      const useCustom = () => {
        const r = radios.find((x) => x.value === 'custom');
        if (r) r.checked = true;
        pick = 'custom';
        draw();
      };
      wIn.addEventListener('input', useCustom);
      hIn.addEventListener('input', useCustom);
      // The objects a board-wide press touches: the same kinds the selection
      // takes, and only on the board in front of the person.
      const boardSizable = () => itemsOnBoard()
        .filter((x) => ['box', 'note', 'image'].includes(x.type));
      const wholeBoard = boardSizable().length;
      // The objects a copy left at a size that is not one of the standard ones.
      const odd = boardSizable().filter((x) => !standardAt(x) && !x.sizeLocked);
      const lockedCount = list.filter((x) => x.sizeLocked).length;
      const applyTo = (now, all) => {
        const s = want();
        const free = now.filter((it) => !it.sizeLocked);
        const kept = now.length - free.length;
        let n = 0;
        if (pick === 'same') {
          // Every object has its own "same", so this one cannot be one step.
          for (const it of free) {
            const patch = { id: it.id, w: s.w, h: s.h, sizePicked: true };
            if (Number(first.fontSize)) patch.fontSize = Number(first.fontSize);
            try { CraftBoard.run('update', patch); n += 1; } catch { /* gone */ }
          }
        } else if (pick === 'fit') {
          // The height of each object is its own, so this is one step each.
          for (const it of free) {
            try { CraftBoard.run('update', { id: it.id, h: fitHeight(it), sizePicked: true }); n += 1; } catch { /* gone */ }
          }
        } else {
          // One command, one undo step: a whole selection or a whole board comes
          // back in one press.
          try {
            const res = CraftBoard.run('size', {
              ids: free.map((it) => it.id), w: s.w, h: s.h, fontSize: s.font, follow: Boolean(s.follow),
            });
            n = Number(res && res.sized) || free.length;
          } catch { n = 0; }
        }
        if (!n) {
          report.textContent = kept ? 'The size of every object here is locked.' : 'Nothing to change.';
          return;
        }
        paint({ quiet: true }).catch(() => {});
        scheduleRefreshUi();
        const what = pick === 'fit' ? 'with a height that fits the words' : `set to ${s.w} × ${s.h} px`;
        const line = `${n} object${n === 1 ? '' : 's'}${all ? ' on this board' : ''} ${what}. `
          + (pick === 'same' || pick === 'fit' ? 'Undo takes back one object at a time.' : 'Undo takes back the whole press.')
          + (s.follow ? ' These objects follow this board again.' : '')
          + (kept ? ` ${kept} object${kept === 1 ? ' has a' : 's have a'} locked size and did not change.` : '');
        sizeNote = line;
        say(line);
        // Draw the window again, so the Same row names the new size of the first
        // object and no line still shows the size from before the press.
        openSize();
      };
      const apply = chip(markify(el('button', { class: 'main' }, `Set ${list.length} size${list.length === 1 ? '' : 's'}`),
        'size', 'Set the sizes'), list.length);
      apply.addEventListener('click', () => {
        // Read the selection again: a shift-click can happen while the window is
        // open, and the objects in front of the person are the ones they mean.
        const now = selectedSizable();
        if (!now.length) { report.textContent = 'Select one or more objects first.'; return; }
        sizeSig = selectionSig();
        applyTo(now, false);
      });
      const applyAll = chip(markify(el('button', { onclick: () => applyTo(boardSizable(), true) },
        `Set the whole board (${wholeBoard})`), 'board', 'Set the whole board'), wholeBoard);
      // One press for every odd size on the board: the quick check after a paste.
      const oddBtn = chip(markify(el('button', { onclick: () => applyTo(odd, false) }), 'fix', 'Fix the odd sizes'), odd.length);
      // The settings of this board, and one small file that carries them to
      // another computer: the default size, the speed words, and the port data
      // of each tile, keyed by its address.
      const speedWordOn = el('input', { type: 'checkbox', checked: Boolean(boardCfg().showSpeed), id: 'nc-show-speed' });
      speedWordOn.addEventListener('change', () => {
        writeBoardCfg({ showSpeed: speedWordOn.checked || undefined });
        paint({ quiet: true }).catch(() => {});
        scheduleRefreshUi();
        say(speedWordOn.checked
          ? 'The tiles show their main port speed.'
          : 'The speed stays in the port description only.');
      });
      const cfgFile = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Board settings file' });
      const cfgSave = markify(el('button', { onclick: () => {
        const ports = {};
        for (const x of boardSizable()) {
          const ip = (x.facts && x.facts.ip) || '';
          if (!ip) continue;
          const bits = {};
          if (x.portSize) bits.portSize = x.portSize;
          if (x.portSpeeds) bits.portSpeeds = x.portSpeeds;
          if (x.portMedia) bits.portMedia = x.portMedia;
          if (x.portDuplex) bits.portDuplex = x.portDuplex;
          if (Object.keys(bits).length) ports[String(ip)] = bits;
        }
        let name = '';
        try { name = String(CraftBoard.run('info').board.name || ''); } catch { /* older board */ }
        const doc = {
          format: 'netcraft.boardSettings', version: 1, savedAt: new Date().toISOString(),
          board: { id: boardKey(), name },
          settings: { size: boardSizeOf(boardKey()), showSpeed: Boolean(boardCfg().showSpeed) },
          ports,
        };
        const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = el('a', { href: url, download: 'netcraft-board-settings.json' });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        const n = Object.keys(ports).length;
        say(`Saved the settings of this board: ${n} tile${n === 1 ? '' : 's'} with port data.`);
      } }, 'Save the settings'), 'save', 'Save the settings to a file');
      const cfgLoad = markify(el('button', { onclick: () => cfgFile.click() }, 'Load the settings'),
        'open', 'Load the settings from a file');
      cfgFile.addEventListener('change', async () => {
        const f = cfgFile.files && cfgFile.files[0];
        if (!f) return;
        try {
          const doc = JSON.parse(await f.text());
          if (!doc || doc.format !== 'netcraft.boardSettings') throw new Error('this is not a Netcraft settings file');
          const set = doc.settings || {};
          if (SIZE_H[set.size]) {
            writeBoardSize(boardKey(), set.size);
            display.size = set.size;
            setDisplay();
          }
          writeBoardCfg({ showSpeed: Boolean(set.showSpeed) || undefined });
          const byIp = new Map();
          for (const x of boardSizable()) {
            const ip = (x.facts && x.facts.ip) || '';
            if (ip) byIp.set(String(ip), x);
          }
          let n = 0;
          for (const [ip, bits] of Object.entries(doc.ports || {})) {
            const x = byIp.get(String(ip));
            if (!x) continue;
            const patch = { id: x.id };
            for (const k of ['portSize', 'portSpeeds', 'portMedia', 'portDuplex']) {
              if (bits[k] !== undefined) patch[k] = bits[k];
            }
            try { CraftBoard.run('update', patch); n += 1; } catch { /* gone */ }
          }
          paint({ quiet: true }).catch(() => {});
          scheduleRefreshUi();
          sizeNote = `Loaded the settings: ${n} tile${n === 1 ? '' : 's'} took port data.`;
          say(`Loaded the board settings from ${f.name}.`);
          openSize();
        } catch (e) {
          report.textContent = `Could not read that file: ${e.message}`;
        } finally { cfgFile.value = ''; }
      });
      // The odd sizes, named, so a person can see what a paste brought.
      const oddCount = new Map();
      for (const it of odd) {
        const k = `${Math.round(Number(it.w) || 0)} × ${Math.round(Number(it.h) || 0)}`;
        oddCount.set(k, (oddCount.get(k) || 0) + 1);
      }
      const oddLine = el('p', { class: 'nc-sub-note nc-odd' }, odd.length
        ? `${odd.length} object${odd.length === 1 ? ' is' : 's are'} not on a standard size: `
          + [...oddCount].map(([k, v]) => `${k}${v > 1 ? ` (${v})` : ''}`).join(', ')
          + '.'
        : 'Every object on this board has a standard size.');
      body.replaceChildren(
        el('p', { class: 'nc-more' }, 'One standard size for the selected objects. If a copy landed at an odd size, fix it in one press. Default puts an object back in step with this board, and the whole board takes the same size in one step.'),
        oddLine,
        el('p', { class: 'nc-glist' }, list.slice(0, 10)
          .map((x) => String(x.title || x.text || (x.type === 'box' ? 'Box' : x.type)).slice(0, 28)).join(' · ')
          + (list.length > 10 ? ' …' : '')),
        el('div', { class: 'nc-sizes', role: 'radiogroup', 'aria-label': 'Standard size' },
          ...SIZE_STEPS.map(([key, label, w, h]) => sizeRow(key, label, `${w} × ${h}`)),
          sizeRow('default', 'Default', `${TILE_STD_W} × ${defH} · this board`),
          list.length > 1 ? sizeRow('same', 'Same', `${w0} × ${h0} · the first`) : null,
          sizeRow('fit', 'Fit', 'height follows the words'),
          sizeRow('custom', 'Custom', 'your numbers')),
        customRow,
        preview,
        lockedCount
          ? el('p', { class: 'nc-sub-note' }, `${lockedCount} object${lockedCount === 1 ? ' has a' : 's have a'} locked size and does not change. Unlock it in its menu.`)
          : null,
        el('div', { class: 'nc-gapply' }, apply, applyAll, oddBtn),
        el('h5', {}, 'This board'),
        el('label', { class: 'nc-cfgrow' }, speedWordOn, el('span', {}, 'Show the main port speed on the tile')),
        el('div', { class: 'nc-cfgfile' }, cfgSave, cfgLoad, cfgFile),
        el('p', { class: 'nc-sub-note' }, 'The settings file carries the default size, the speed words and the port data of each tile, keyed by address. Load it on another computer to bring them across.'),
        report);
      // The window is drawn again after a press, so the line about that press
      // is put back here; otherwise it would go with the old rows.
      report.textContent = sizeNote || '';
      draw();
      openWindow('size');
    }

    // A locked size stays, whatever arrives: a press, a poll, a drag.
    function toggleSizeLock(it) {
      if (!it) return;
      const on = !it.sizeLocked;
      try { CraftBoard.run('update', { id: it.id, sizeLocked: on }); } catch { /* gone */ }
      say(on ? 'The size is locked. No press or poll moves it.' : 'The size is free again.');
      // The card shows the state in its button, so it is drawn again with the
      // new state. The card in hand holds a copy from before the press.
      const card = document.getElementById('nc-dev');
      if (card && !card.hidden && card.dataset.id === it.id) {
        const tab = card.querySelector('.tabs button.on')?.dataset.part || 'facts';
        openDevice(it.id, tab);
      }
    }

    // ------------------------------------------------ a copy to another board
    // The board a person has in mind, picked by name: a copy, a switch and a
    // paste in one press, with one undo step on the board that takes it.
    const copyWin = makeWindow('copyboard', 'Copy to board', el('div', {}));
    function openCopyBoard(ids) {
      const picked = Array.isArray(ids) && ids.length ? ids : [...new Set(selectedSizable().map((x) => x.id))];
      let here = '';
      try { here = String(CraftBoard.run('info').board.id || ''); } catch { /* not ready */ }
      const boards = (() => { try { return CraftBoard.run('boards') || []; } catch { return []; } })()
        .filter((b) => b.id !== here);
      const body = copyWin.querySelector('.nc-win-body');
      const note = el('p', { class: 'nc-sub-note' });
      if (!picked.length) {
        body.replaceChildren(el('p', { class: 'nc-more' }, 'Select the objects to copy first, then press Copy to board.'));
        openWindow('copyboard');
        return;
      }
      if (!boards.length) {
        body.replaceChildren(el('p', { class: 'nc-more' }, 'There is one board. Press + beside the board tabs to add a second one.'));
        openWindow('copyboard');
        return;
      }
      body.replaceChildren(
        el('p', { class: 'nc-more' }, `Copies ${picked.length} object${picked.length === 1 ? '' : 's'} to the board you pick. The copy keeps its size, its badges and its links, and one undo takes it back.`),
        el('div', { class: 'nc-copyboards' }, ...boards.map((b) => {
          const go = el('button', { class: 'nc-copyboard' },
            el('b', {}, String(b.name || 'Board')),
            el('span', { class: 'dim' }, `${Number(b.items) || 0} object${Number(b.items) === 1 ? '' : 's'}`));
          go.addEventListener('click', () => {
            try {
              const r = CraftBoard.run('board.copyTo', { board: b.id, ids: picked });
              const n = Number(r && r.copied) || picked.length;
              const line = `Copied ${n} object${n === 1 ? '' : 's'} to “${b.name}”.`;
              note.textContent = line;
              say(line);
            } catch (e) { note.textContent = e.message; }
          });
          return go;
        })),
        note);
      openWindow('copyboard');
    }

    // ------------------------------------------------------ the overall map
    // Three layers, one system: a room board holds the devices, the rack sits
    // on that board, and the overall board holds one card for each board. The
    // cards are placements; the objects of a board stay on that board.
    let layoutWin = null;
    let layoutFilter = 'all';
    // The filter changes the view, not the board. A hidden card is still on
    // the map; press All to bring it back.
    function setLayoutFilter(id) {
      layoutFilter = ['all', 'trouble', 'gaps'].includes(id) ? id : 'all';
      document.body.classList.toggle('nc-lf-trouble', layoutFilter === 'trouble');
      document.body.classList.toggle('nc-lf-gaps', layoutFilter === 'gaps');
      drawPath();
    }
    const LAYOUT_NAME = MASTER_NAME;
    const LAYOUT_KEY = 'netcraft.overallBoard'; // the old key, still read
    const MASTER_KEY = 'netcraft.masterBoard';

    const cardsHere = () => itemsOnBoard().filter(isBoardCard);
    const boardNameOf = (id) => (allBoards().find((b) => b.id === id) || {}).name || 'This board';
    // The master is the board that holds the final map. One board is the master
    // at a time. Other layout boards can exist beside it.
    const overallBoardId = () => {
      let stored = '';
      try { stored = localStorage.getItem(MASTER_KEY) || localStorage.getItem(LAYOUT_KEY) || ''; } catch { /* blocked */ }
      return masterIdOf(allBoards(), stored);
    };
    const rememberOverall = (id) => {
      try {
        localStorage.setItem(MASTER_KEY, String(id || ''));
        localStorage.setItem(LAYOUT_KEY, String(id || ''));
      } catch { /* blocked */ }
    };

    // A board has a role: room, rack or layout. A primary board keeps its id,
    // so a rename does not make a new blank board. The master is separate.
    const ROLE_KEY = 'netcraft.roles';
    const PRIMARY_KEY = { room: 'netcraft.primaryRoom', rack: 'netcraft.primaryRack' };
    const readStore = (key, fallback) => {
      try { const v = localStorage.getItem(key); return v == null ? fallback : v; } catch { return fallback; }
    };
    const writeStore = (key, value) => {
      try { localStorage.setItem(key, String(value)); } catch { /* blocked */ }
    };
    function roleMap() {
      try {
        const m = JSON.parse(readStore(ROLE_KEY, '{}'));
        return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
      } catch { return {}; }
    }
    function saveRoleMap(m) { writeStore(ROLE_KEY, JSON.stringify(m)); }
    function roleOf(id) {
      const m = roleMap();
      const stored = cleanRole(m[id]);
      if (stored) return stored;
      const b = allBoards().find((x) => x.id === id);
      const role = b ? guessRole(b, boardItemsFor(id)) : 'room';
      m[id] = role;
      saveRoleMap(m);
      return role;
    }
    function setRoleOf(id, role) {
      const one = cleanRole(role);
      if (!one) return;
      if (isPrimaryId(id)) return say('A primary board keeps its role.', true);
      if (id === overallBoardId()) return say('The master holds the cards. Its role is Layout.', true);
      const m = roleMap();
      m[id] = one;
      saveRoleMap(m);
      refreshBoardSums(true);
      markTiles();
      openLayout();
      say(`“${boardNameOf(id)}” is a ${roleWords(one).toLowerCase()} board now.`);
    }
    const primaryStored = (role) => readStore(PRIMARY_KEY[role], '');
    function primaryId(role) {
      const id = String(primaryStored(role) || '');
      return id && allBoards().some((b) => b.id === id) ? id : '';
    }
    function isPrimaryId(id) {
      return Boolean(id) && (id === primaryId('room') || id === primaryId('rack'));
    }
    // The primary slot follows the board when a person renames it. With no
    // slot yet, the board with the old name takes it; with no board, make one.
    function adoptPrimary(role, name) {
      let id = primaryId(role);
      const m = roleMap();
      if (id) {
        if (m[id] !== role) { m[id] = role; saveRoleMap(m); }
        return id;
      }
      const old = allBoards().find((b) => String(b.name || '') === name);
      if (old) {
        writeStore(PRIMARY_KEY[role], old.id);
        m[old.id] = role;
        saveRoleMap(m);
        return old.id;
      }
      const made = (() => { try { return CraftBoard.run('board.add', { name }); } catch { return null; } })();
      id = made && made.board && made.board.id;
      if (id) {
        writeStore(PRIMARY_KEY[role], id);
        m[id] = role;
        saveRoleMap(m);
      }
      return id || '';
    }

    // A card opens its board. The objects inside belong to that board.
    function openBoardRef(it) {
      const id = it && it.boardRef;
      if (!id) return;
      closeWindow('layout');
      closeWindow('properties');
      if (!devCard.hidden) closeDevice();
      hideHover();
      try { CraftBoard.run('board.open', { board: id }); }
      catch { say('That board is gone. Remove the card, or undo the change that removed it.', true); return; }
      const s = boardSums.get(id);
      say(`Opened “${s ? s.name : 'the board'}”.`);
    }

    // One card for each board that has none on the target board yet. A card is
    // a normal object, so undo, copy and the board file keep it. The card goes
    // to the target board without a switch, so a system card never moves the
    // person away from their work.
    function addCards(boards, opts = {}) {
      const target = String(opts.board || boardKey());
      const existing = boardItemsFor(target).filter(isBoardCard);
      const slots = cardSlots(existing, boards, { skip: target, ...opts });
      let n = 0;
      for (const slot of slots) {
        try {
          CraftBoard.run('board.placeCard', {
            board: target, x: slot.x, y: slot.y, w: slot.w, h: slot.h,
            label: slot.board.name || 'Board', labelOwn: slot.board.name || 'Board',
            fill: '#fdfcf7', stroke: '#c9c5b9',
            strokeWidth: 1.5, align: 'left', boardRef: slot.boardRef,
          });
          n += 1;
        } catch { /* the board may be gone */ }
      }
      return n;
    }

    function makeOverallMap() {
      const here = boardKey();
      const boards = allBoards();
      let target = overallBoardId();
      if (!target) {
        const known = boards.find((b) => String(b.name || '').toLowerCase() === LAYOUT_NAME.toLowerCase());
        target = known ? known.id : '';
      }
      if (!target) {
        try {
          const res = CraftBoard.run('board.add', { name: LAYOUT_NAME });
          target = res && res.board && res.board.id;
        } catch (e) { return say(`The board did not take the map: ${e.message}`, true); }
      }
      if (!target) return say('The overall map was not made. Try again.', true);
      rememberOverall(target);
      if (target !== here) {
        try { CraftBoard.run('board.open', { board: target }); }
        catch { return say('The overall map is not there any more.', true); }
      }
      const n = addCards(allBoards().filter((b) => b.id !== target), { board: target });
      refreshBoardSums(true);
      markTiles();
      say(n
        ? `The overall map has ${n} card${n === 1 ? '' : 's'}. Move a card to lay out the whole system. Press it twice to open its board.`
        : 'The overall map already has a card for every board.');
      openLayout();
    }

    function addMissingCards() {
      const here = boardKey();
      if (!overallBoardId()) rememberOverall(here);
      const n = addCards(allBoards().filter((b) => b.id !== here), { board: here });
      refreshBoardSums(true);
      markTiles();
      say(n
        ? `Added ${n} card${n === 1 ? '' : 's'} for the boards that had none.`
        : 'Every board already has a card on this map.');
      openLayout();
    }

    // A clear keeps a copy of the objects in the browser and a page in the
    // Library. A person can put them back later. The newest five snapshots on
    // each board stay.
    const SNAP_KEY = () => `netcraft.snapshots.${boardKey() || 'board'}`;
    function snapshots() {
      try {
        const list = JSON.parse(readStore(SNAP_KEY(), '[]'));
        return Array.isArray(list) ? list.filter((s) => s && s.id && Array.isArray(s.items)) : [];
      } catch { return []; }
    }
    function snapshotById(id) { return snapshots().find((s) => s.id === id) || null; }
    function saveSnapshot(name, items, extra = {}) {
      const list = snapshots();
      const snap = { id: 'snap-' + Date.now().toString(36), at: Date.now(), name,
        items: JSON.parse(JSON.stringify(items)),
        sheets: Array.isArray(extra.sheets) ? JSON.parse(JSON.stringify(extra.sheets)) : [],
        view: extra.view && typeof extra.view === 'object' ? JSON.parse(JSON.stringify(extra.view)) : null };
      list.unshift(snap);
      try {
        localStorage.setItem(SNAP_KEY(), JSON.stringify(list.slice(0, 5)));
        return snap;
      } catch { return null; }
    }

    // A primary board does not move and is not deleted. It can be cleared
    // when needed: the board stays, the snapshot stays, and undo brings the
    // objects back.
    function clearPrimary() {
      const here = boardKey();
      const name = boardNameOf(here);
      if (!isPrimaryId(here)) return say('Only a primary board is cleared here. The master holds the cards.', true);
      if (!boardItemsFor(here).length) return say(`“${name}” is already clear.`, true);
      ncConfirm(`Clear every object on “${name}”? NetCraft saves a snapshot in the Library first. Undo brings the objects back too.`, 'Archive and clear')
        .then((ok) => {
          if (!ok) return;
          const full = (() => { try { return JSON.parse(CraftBoard.run('board.save').json).board; } catch { return null; } })();
          const snap = saveSnapshot(name, full && Array.isArray(full.items) ? full.items : boardItemsFor(here),
            { sheets: full && full.sheets, view: full && full.view });
          if (!snap) return say('The browser did not store the snapshot. The board was not cleared.', true);
          const page = archivePage(snap);
          try { CraftBoard.run('board.clear'); } catch (e) { return say(`The board did not clear: ${e.message}`, true); }
          refreshBoardSums(true);
          markTiles();
          say(page
            ? `“${name}” is clear. The snapshot is in this board's Library as “${page.title}”. Undo brings the objects back.`
            : `“${name}” is clear. The snapshot is saved, but the Library page did not save.`);
          openLayout();
        });
    }

    // Make the layout board in view the one master. The old master keeps its
    // cards and stays a layout board.
    function setMasterHere() {
      const here = boardKey();
      if (!cardsHere().length) return say('This board has no card yet. Add one first.', true);
      rememberOverall(here);
      addCards(allBoards().filter((b) => b.id !== here), { board: here });
      refreshBoardSums(true);
      markTiles();
      say(`“${boardNameOf(here)}” is the master now.`);
      openLayout();
    }

    function tidyCards() {
      const cards = cardsHere();
      if (!cards.length) return say('This board has no board card. Press Make the overall map first.', true);
      const order = new Map(allBoards().map((b, i) => [b.id, i]));
      cards.sort((a, b) => (order.get(a.boardRef) ?? 999) - (order.get(b.boardRef) ?? 999)
        || String(a.id).localeCompare(String(b.id)));
      const slots = cardSlots([], cards.map((c, i) => ({ id: `card-${i}`, boardRef: c.boardRef })), { top: 60 });
      let n = 0;
      cards.forEach((c, i) => {
        if (!slots[i]) return;
        try {
          CraftBoard.run('update', { id: c.id, x: slots[i].x, y: slots[i].y, w: CARD_W, h: CARD_H });
          n += 1;
        } catch { /* gone */ }
      });
      refreshBoardSums(true);
      markTiles();
      say(`Tidied ${n} card${n === 1 ? '' : 's'}. Each move has an undo.`);
      openLayout();
    }

    function addRoomBoard() {
      const names = new Set(allBoards().map((b) => String(b.name || '')));
      let n = 1;
      while (names.has(`Room ${n}`)) n += 1;
      const name = `Room ${n}`;
      let id = '';
      try { id = (CraftBoard.run('board.add', { name }) || {}).board?.id || ''; }
      catch (e) { return say(`The board was not made: ${e.message}`, true); }
      if (id) { const m = roleMap(); m[id] = 'room'; saveRoleMap(m); }
      closeWindow('layout');
      say(`“${name}” is a room board. Its card goes on the master. Add device tiles here.`);
    }

    // The two primary boards and the one master are always there. A primary
    // board keeps its id when a person renames it, so no new blank board comes
    // back. Room 1 and Rack room 1 stay even when blank. The master holds a
    // card for every board. A person can make other layout boards beside it.
    let ensuring = false;
    let ensuredAt = 0;
    function ensureBaseBoards(force = false) {
      if (ensuring) return;
      const now = Date.now();
      if (!force && now - ensuredAt < 1500) return;
      ensuredAt = now;
      ensuring = true;
      const here = boardKey();
      let moved = false;
      try {
        const first = allBoards();
        // A new app opens one blank board called First board. It becomes Room 1
        // instead of a second blank board.
        if (first.length === 1 && String(first[0].name || '') === 'First board'
          && boardItemsFor(first[0].id).length === 0) {
          try { CraftBoard.run('board.rename', { name: 'Room 1' }); } catch { /* gone */ }
        }
        for (const [role, name] of [['room', 'Room 1'], ['rack', 'Rack room 1']]) {
          const before = allBoards().length;
          adoptPrimary(role, name);
          if (allBoards().length > before) moved = true;
        }
        // Every board gets a role once. A primary board is always room or rack.
        const roles = roleMap();
        let roleChanged = false;
        for (const b of allBoards()) {
          if (cleanRole(roles[b.id])) continue;
          roles[b.id] = guessRole(b, boardItemsFor(b.id));
          roleChanged = true;
        }
        const roomId = primaryId('room');
        const rackId = primaryId('rack');
        if (roomId && roles[roomId] !== 'room') { roles[roomId] = 'room'; roleChanged = true; }
        if (rackId && roles[rackId] !== 'rack') { roles[rackId] = 'rack'; roleChanged = true; }
        if (roleChanged) saveRoleMap(roles);
        let master = overallBoardId();
        if (!master) {
          try {
            const res = CraftBoard.run('board.add', { name: LAYOUT_NAME });
            master = res && res.board && res.board.id;
            moved = true;
          } catch { /* no board */ }
          if (master) rememberOverall(master);
        }
        if (!master) return;
        // A card for a board that is gone does not stay on the master. The
        // primary boards come back, so the master shows one card for each.
        try { CraftBoard.run('board.pruneCards', { board: master }); } catch { /* gone */ }
        const boards = allBoards();
        const cards = boardItemsFor(master).filter(isBoardCard);
        const want = missingCards(master, boards, cards);
        if (want.length) addCards(want, { board: master });
      } finally {
        if (moved && boardKey() !== here && allBoards().some((b) => b.id === here)) {
          try { CraftBoard.run('board.open', { board: here }); } catch { /* gone */ }
        }
        ensuring = false;
      }
    }
    // The first check is soon after the page is ready. After that, a board add
    // or a remove gets a check. No card and no board moves in front of a person.
    setTimeout(() => ensureBaseBoards(true), 900);
    setInterval(() => ensureBaseBoards(), 4000);
    document.addEventListener('wbcraft:change', () => setTimeout(() => ensureBaseBoards(true), 160), true);

    // Presentation mode: the master, the cards and nothing else. It fits the
    // map to the screen. Escape or the Exit button returns to the full view.
    let presentOn = false;
    let presentExit = null;
    let presentLeanWas = false;
    let presentPanelMin = '';
    function setPresent(on) {
      if (on && !overallBoardId()) return say('Make the overall map first.', true);
      const panel = document.getElementById('nc-panel');
      if (on) {
        presentOn = true;
        presentLeanWas = leanOn;
        presentPanelMin = panel ? (panel.dataset.min === '1' ? '1' : '0') : '';
        setLean(true);
        closeWindow('layout');
        if (panel) panel.dataset.min = '1';
        const master = overallBoardId();
        if (master && boardKey() !== master) {
          try { CraftBoard.run('board.open', { board: master }); } catch { /* gone */ }
        }
        document.body.classList.add('nc-present');
        if (!presentExit) {
          presentExit = el('button', { id: 'nc-present-exit', type: 'button',
            title: 'Leave presentation mode (Escape)',
            onclick: () => setPresent(false) }, 'Exit presentation');
          document.body.append(presentExit);
        }
        presentExit.hidden = false;
        setTimeout(() => { if (presentOn) { try { CraftBoard.run('fit'); } catch { /* not ready */ } } }, 260);
        say('Presentation mode. Press Escape or Exit presentation to return.');
      } else {
        presentOn = false;
        document.body.classList.remove('nc-present');
        if (presentExit) presentExit.hidden = true;
        if (panel && presentPanelMin === '0') panel.dataset.min = '0';
        setLean(presentLeanWas);
        say('Presentation mode is off.');
      }
    }
    document.addEventListener('keydown', (e) => {
      if (presentOn && e.key === 'Escape') { setPresent(false); e.preventDefault(); }
    });

    // The path through the layers: System, the room and the rack. A press
    // opens that layer. The board in view is marked. A board with no place in
    // the primary pair shows its own name after System.
    let pathEl = null;
    let pathSig = '';
    function openPathBoard(id) {
      if (!id) return;
      closeWindow('layout');
      closeWindow('properties');
      closeWindow('library');
      if (!devCard.hidden) closeDevice();
      hideHover();
      try { CraftBoard.run('board.open', { board: id }); }
      catch { return say('That board is gone.', true); }
      say(`Opened “${boardNameOf(id)}”.`);
      setTimeout(drawPath, 120);
    }
    function drawPath() {
      let b = null;
      try { b = CraftBoard.run('info').board; } catch { b = null; }
      if (!b || !b.id) return;
      const here = b.id;
      const master = overallBoardId();
      const room = primaryId('room');
      const rack = primaryId('rack');
      const names = {};
      for (const one of allBoards()) names[one.id] = one.name;
      const steps = layerPath({ here, master, room, rack, hereName: b.name, names });
      const sig = `${layoutFilter}|${steps.map((s) => `${s.label}|${s.id}|${s.current}`).join('>')}`;
      if (!pathEl) {
        pathEl = el('div', { id: 'nc-path', role: 'navigation', 'aria-label': 'Map layers' });
        document.body.append(pathEl);
      }
      if (sig === pathSig) return;
      pathSig = sig;
      const out = [];
      steps.forEach((step, i) => {
        if (i) out.push(el('span', { class: 'nc-path-sep', 'aria-hidden': 'true' }, '›'));
        if (step.current) {
          out.push(el('span', { class: 'nc-path-here', 'aria-current': 'page', title: 'This board' }, step.label));
        } else if (step.id) {
          out.push(el('button', { type: 'button', class: 'nc-path-step', title: `Open “${step.label}”`,
            onclick: () => openPathBoard(step.id) }, step.label));
        } else {
          out.push(el('span', { class: 'nc-path-off' }, step.label));
        }
      });
      if (layoutFilter !== 'all') {
        out.push(el('span', { class: 'nc-path-sep', 'aria-hidden': 'true' }, '·'));
        out.push(el('button', { type: 'button', class: 'nc-path-all', title: 'Show every card',
          onclick: () => { setLayoutFilter('all'); say('The card filter is off.'); } }, 'All cards'));
      }
      pathEl.replaceChildren(...out);
    }
    document.addEventListener('wbcraft:change', () => setTimeout(drawPath, 180), true);

    // A still picture of the whole system: the cards, their mini maps and their
    // status. The page draws it; no library and no server.
    function saveLayoutPng() {
      const boards = allBoards();
      const sums = boards.map((b) => boardSums.get(b.id)).filter(Boolean);
      if (!sums.length) return say('There is no board to draw yet.', true);
      const cols = Math.min(3, sums.length);
      const rows = Math.ceil(sums.length / cols);
      const W = 120 + cols * CARD_W + (cols - 1) * CARD_GX;
      const H = 150 + rows * CARD_H + (rows - 1) * 58;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');
      if (!g) return say('This browser cannot draw the picture.', true);
      const font = (weight, px) => `${weight} ${px}px "Segoe UI",system-ui,sans-serif`;
      g.fillStyle = '#fbfaf6';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#1e2a24';
      g.font = font(600, 22);
      g.fillText('NetCraft overall map', 60, 52);
      g.fillStyle = '#6b756d';
      g.font = font(400, 12);
      g.fillText(`${sums.length} board${sums.length === 1 ? '' : 's'} · ${new Date().toLocaleString()}`, 60, 76);
      sums.forEach((s, i) => {
        const x = 60 + (i % cols) * (CARD_W + CARD_GX);
        const y = 100 + Math.floor(i / cols) * (CARD_H + 58);
        g.fillStyle = '#ffffff';
        g.strokeStyle = '#d8d5cd';
        g.lineWidth = 1.5;
        g.fillRect(x, y, CARD_W, CARD_H);
        g.strokeRect(x, y, CARD_W, CARD_H);
        g.fillStyle = boardToneColor[s.tone] || boardToneColor.plain;
        g.fillRect(x, y, 6, CARD_H);
        g.fillStyle = '#1e2a24';
        g.font = font(600, 15);
        g.fillText(s.name, x + 18, y + 28);
        g.fillStyle = '#5b665e';
        g.font = font(400, 12);
        g.fillText(countWords(s), x + 18, y + 48);
        const when = timeWords(s);
        if (when) {
          g.fillStyle = '#8a938b';
          g.font = font(400, 10);
          g.textAlign = 'right';
          g.fillText(when, x + CARD_W - 18, y + 48);
          g.textAlign = 'left';
        }
        const map = miniMap(boardItems.get(s.id) || [], { w: CARD_W - 36, h: CARD_H - 96, pad: 0 });
        const mx = x + 18;
        const my = y + 60;
        for (const l of map.lines) {
          g.strokeStyle = l.tone === 'down' ? '#d8a2a0' : '#d6d1c4';
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(mx + l.x1, my + l.y1);
          g.lineTo(mx + l.x2, my + l.y2);
          g.stroke();
        }
        for (const r of map.boxes) {
          g.fillStyle = boardToneColor[r.tone] || boardToneColor.plain;
          g.globalAlpha = r.tone === 'plain' || r.tone === 'card' ? 0.55 : 0.9;
          g.fillRect(mx + r.x, my + r.y, Math.max(2, r.w), Math.max(2, r.h));
        }
        g.globalAlpha = 1;
        g.fillStyle = s.tone === 'bad' ? '#9b3b38' : s.tone === 'warn' ? '#8a6a12' : '#5b665e';
        g.font = font(400, 11);
        g.fillText(problemWords(s), x + 18, y + CARD_H - 16);
      });
      const name = 'netcraft-overall-map.png';
      c.toBlob((blob) => {
        if (!blob) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }, 'image/png');
      say(`Saved ${name}.`);
    }

    function openLayout() {
      if (!layoutWin) layoutWin = makeWindow('layout', 'Overall map', el('div', {}));
      // The master is clean in the window: a card for a board that is gone does
      // not wait for the next check.
      const masterNow = overallBoardId();
      if (masterNow) { try { CraftBoard.run('board.pruneCards', { board: masterNow }); } catch { /* gone */ } }
      refreshBoardSums(true);
      const body = layoutWin.querySelector('.nc-win-body');
      if (!body) return;
      // A renamed board renames its card, unless a person gave the card a name
      // of its own. The card's name is the board's name.
      for (const it of itemsOnBoard().filter(isBoardCard)) {
        const s = boardSums.get(it.boardRef);
        if (!s || !s.name || it.label === s.name) continue;
        if (it.labelOwn && it.label !== it.labelOwn) continue;
        try { CraftBoard.run('status', { id: it.id, label: s.name, labelOwn: s.name }); } catch { /* gone */ }
      }
      const here = boardKey();
      const master = overallBoardId();
      const cards = cardsHere();
      const isLayout = cards.length > 0 || here === master;
      const boards = allBoards();
      const sums = boards.map((b) => boardSums.get(b.id)).filter(Boolean);
      const worst = worstTone(sums);
      const tired = sums.filter((s) => s.tone !== 'ok').length;
      const problems = [];
      for (const b of boards) {
        const s = boardSums.get(b.id);
        if (!s) continue;
        for (const row of problemList(s)) problems.push({ board: b, row });
      }
      const filters = [['all', 'All'], ['trouble', 'Needs a look'], ['gaps', 'Gaps only']];
      const showBoard = (s) => matchesFilter(s, layoutFilter);
      const shownBoards = boards.filter((b) => showBoard(boardSums.get(b.id)));
      const shownProblems = problems.filter(({ row }) => layoutFilter === 'all'
        || (layoutFilter === 'trouble' ? row.tone === 'bad' || row.tone === 'warn' : row.tone === 'info'));

      const acts = el('div', { class: 'nc-lay-acts' });
      if (isLayout) {
        acts.append(
          el('button', { type: 'button', class: 'nc-chk-all', onclick: () => addMissingCards() }, 'Add missing cards'),
          el('button', { type: 'button', class: 'nc-tr-show', onclick: () => tidyCards() }, 'Tidy the cards'),
          el('button', { type: 'button', class: 'nc-tr-show', onclick: () => saveLayoutPng() }, 'Save a picture'),
          el('button', { type: 'button', class: 'nc-tr-show', onclick: () => setPresent(true) }, 'Present'),
        );
        if (here !== master) {
          acts.append(el('button', { type: 'button', class: 'nc-tr-show', onclick: () => setMasterHere() }, 'Make this board the master'));
        }
      } else {
        acts.append(el('button', { type: 'button', class: 'nc-chk-all', onclick: () => makeOverallMap() }, 'Make the overall map'));
      }
      acts.append(
        el('button', { type: 'button', class: 'nc-tr-show', onclick: () => addRoomBoard() }, 'Add a room board'),
        el('button', { type: 'button', class: 'nc-tr-show', onclick: () => { refreshBoardSums(true); markTiles(); openLayout(); } }, 'Refresh'),
      );
      // A primary board can be cleared. The master keeps its cards, so its
      // Clear button is left out.
      if (isPrimaryId(here) && here !== master && !cards.length) {
        const b = el('button', { type: 'button', class: 'nc-tr-show nc-lay-clearact',
          title: 'Remove the objects. The board stays. Undo brings them back.', onclick: () => clearPrimary() }, 'Clear this board');
        acts.append(b);
      }

      const list = el('div', { class: 'nc-lay-list' }, ...shownBoards.map((b) => {
        const s = boardSums.get(b.id);
        const open = el('button', {
          type: 'button', class: 'nc-lay-open',
          disabled: b.id === here,
          onclick: () => {
            closeWindow('layout');
            try { CraftBoard.run('board.open', { board: b.id }); }
            catch { say('That board is gone.', true); }
          },
        }, b.id === here ? 'This board' : 'Open');
        const primary = isPrimaryId(b.id);
        const role = roleOf(b.id);
        const tags = [];
        if (b.id === master) tags.push('Master');
        else if (primary) tags.push('Primary');
        tags.push(roleWords(role));
        return el('div', { class: 'nc-lay-row', 'data-tone': s ? s.tone : 'bad' },
          el('i', { class: 'nc-lay-dot' }),
          el('span', { class: 'nc-lay-name' }, b.name || 'Board', ' ',
            ...tags.map((t) => el('em', { class: 'nc-lay-tag', 'data-tag': t.toLowerCase() }, t))),
          el('span', { class: 'nc-lay-sum' }, s
            ? `${countWords(s)} · ${problemWords(s)}${s.gaps ? ` · ${s.gaps} gap${s.gaps === 1 ? '' : 's'}` : ''}`
            : 'not read yet'),
          open);
      }), shownBoards.length ? null : el('p', { class: 'nc-lay-clear' }, 'No board in this filter.'));

      const probBox = el('div', { class: 'nc-lay-probs' },
        ...(shownProblems.length
          ? shownProblems.map(({ board, row }) => el('div', { class: 'nc-lay-prob', 'data-tone': row.tone },
            el('i', {}), el('b', {}, board.name || 'Board'), el('span', {}, row.text)))
          : [el('p', { class: 'nc-lay-clear' }, layoutFilter === 'gaps' ? 'No gap to name.'
            : tired ? 'No fault to name.' : 'All clear on every board.')]),
      );

      const hereRole = roleOf(here);
      const cardsHidden = layoutFilter === 'all' ? 0
        : cardsHere().filter((c) => !showBoard(boardSums.get(c.boardRef))).length;
      const lockNote = isPrimaryId(here) ? 'A primary board keeps its role.'
        : here === master ? 'The master is a layout.' : '';
      const roleRow = el('div', { class: 'nc-lay-roles' },
        el('span', { class: 'nc-lay-rolecap' }, 'This board is for'),
        ...ROLES.map((role) => el('button', {
          type: 'button', class: `nc-lay-role${hereRole === role ? ' on' : ''}`,
          'aria-pressed': hereRole === role ? 'true' : 'false',
          disabled: lockNote ? 'disabled' : null,
          title: lockNote || `Use this board for ${roleWords(role).toLowerCase()}`,
          onclick: () => setRoleOf(here, role),
        }, roleWords(role))),
        lockNote ? el('span', { class: 'nc-lay-rolelock' }, lockNote) : null);
      const filterRow = el('div', { class: 'nc-lay-filter' },
        el('span', { class: 'nc-lay-filtercap' }, 'Boards'),
        ...filters.map(([id, label]) => el('button', {
          type: 'button', class: `nc-lay-filter-btn${layoutFilter === id ? ' on' : ''}`,
          'aria-pressed': layoutFilter === id ? 'true' : 'false',
          onclick: () => { setLayoutFilter(id); openLayout(); },
        }, label)),
        el('span', { class: 'nc-lay-count' }, `${shownBoards.length} of ${boards.length}`),
        cardsHidden ? el('span', { class: 'nc-lay-hidden' }, `· ${cardsHidden} card${cardsHidden === 1 ? '' : 's'} hidden`) : null);

      body.replaceChildren(
        el('p', { class: 'nc-more' }, 'The overall map is one board of cards. Each card is a window on another board: move it to lay out the whole system, and press it twice to open that board. The objects inside a card are edited on their own board, not here.'),
        el('p', { class: 'nc-lay-master' }, master
          ? `Master: “${boardNameOf(master)}”. One board is the master. Other layout boards can exist beside it.`
          : 'No master yet. Press Make the overall map to make one.'),
        el('div', { class: 'nc-lay-flow' },
          el('div', { class: 'nc-lay-step' }, el('b', {}, 'Room map'), el('span', {}, 'Device tiles, zones and links. Add missing puts the scan on the board.')),
          el('div', { class: 'nc-lay-step' }, el('b', {}, 'Rack map'), el('span', {}, 'Rack… on that board: U slots, mounts and patches.')),
          el('div', { class: 'nc-lay-step' }, el('b', {}, 'Overall map'), el('span', {}, 'One card for each board. Problems show here first.'))),
        roleRow,
        acts,
        filterRow,
        list,
        el('h5', {}, 'Problems'),
        probBox,
        el('p', { class: 'nc-sub-note' }, 'A card carries the board id, not a copy of its objects. The mini map is drawn on the page; Save a picture writes the same view as a PNG.'));
      openWindow('layout');
    }

    // Keys in the Size window: 1 to 5 for the standard sizes, Enter to set.
    document.addEventListener('keydown', (e) => {
      if (sizeWin.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'radio') return;
      const n = Number(e.key);
      if (n >= 1 && n <= 5) {
        const r = sizeWin.querySelector(`input[value="${SIZE_STEPS[n - 1][0]}"]`);
        if (r) { r.click(); e.preventDefault(); }
        return;
      }
      if (e.key === 'Enter') {
        const b = sizeWin.querySelector('.nc-gapply .main');
        if (b) { b.click(); e.preventDefault(); }
      }
    });

    // A small Node script beside the app can ping, trace, ask SNMP and send
    // Wake-on-LAN: the jobs a page cannot do with its own rights. The window
    // tests it and pings one address through it.
    const PROBE_KEY = 'netcraft.probe';
    const probeUrl = () => {
      try { return localStorage.getItem(PROBE_KEY) || 'http://127.0.0.1:7077'; } catch { return 'http://127.0.0.1:7077'; }
    };
    const probeWin = makeWindow('probe', 'Probe', el('div', {}));
    {
      const urlIn = el('input', { type: 'text', class: 'nc-subnet-in', value: probeUrl(), spellcheck: 'false', 'aria-label': 'Probe address' });
      const hostIn = el('input', { type: 'text', class: 'nc-subnet-in', value: '127.0.0.1', spellcheck: 'false', 'aria-label': 'Address to ping' });
      const out = el('div', { class: 'nc-probe-out' }, 'Not tested yet.');
      const note = el('p', { class: 'nc-sub-note' });
      const call = async (path) => {
        const base = String(urlIn.value || '').trim().replace(/\/+$/, '') || 'http://127.0.0.1:7077';
        try { localStorage.setItem(PROBE_KEY, base); } catch { /* blocked */ }
        const ctl = new AbortController();
        const stopAt = setTimeout(() => ctl.abort(), 5000);
        try {
          const r = await fetch(`${base}${path}`, { signal: ctl.signal, cache: 'no-store' });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return await r.json();
        } finally { clearTimeout(stopAt); }
      };
      const fail = (e) => {
        note.textContent = `No answer from the probe (${e.message}). Start it on this computer with: node probe/probe.mjs. `
          + 'A page on https:// can block http://127.0.0.1: open the app from this computer or from the bundle.';
      };
      const health = el('button', { onclick: async () => {
        note.textContent = 'Asking the probe…';
        try {
          const j = await call('/health');
          const tools = j.tools || {};
          out.textContent = `${j.name || 'probe'} ${j.version || ''} on ${j.host || 'this computer'}\n`
            + `system ping: ${tools.ping ? 'yes' : 'no'} · traceroute: ${tools.traceroute ? 'yes' : 'no'}\n`
            + `addresses: ${(j.addresses || []).join(', ') || 'none'}`;
          note.textContent = 'The probe answers.';
        } catch (e) { fail(e); }
      } }, 'Test');
      markify(health, 'check', 'Test the probe');
      const ping = el('button', { onclick: async () => {
        const h = hostIn.value.trim();
        if (!h) return;
        note.textContent = `Asking the probe to ping ${h}…`;
        try {
          const j = await call(`/ping?host=${encodeURIComponent(h)}&count=4`);
          out.textContent = j.ok
            ? `${h}: ${j.recv} of ${j.sent} answered · loss ${j.loss}%${j.avgMs != null ? ` · ${j.avgMs} ms` : ''}\n`
              + String(j.out || '').split('\n').filter(Boolean).slice(-3).join('\n')
            : `${h}: ${j.error || 'no answer'}`;
          note.textContent = 'Echo requests come from the probe, not from this page.';
        } catch (e) { fail(e); }
      } }, 'Ping');
      markify(ping, 'probe', 'Ping an address');
      probeWin.querySelector('.nc-win-body').append(
        el('p', { class: 'nc-more' }, 'A small Node script on this computer. It can ping, trace, ask SNMP, look up DNS and send Wake-on-LAN. This page cannot do those with its own rights.'),
        el('label', { class: 'nc-type' }, el('span', {}, 'Probe address'), urlIn),
        el('div', { class: 'nc-row' }, health),
        el('label', { class: 'nc-type' }, el('span', {}, 'Address to ping'), hostIn),
        el('div', { class: 'nc-row' }, ping),
        out, note);
    }

    // ------------------------------------------------------- service checks
    // Six checks of one device, through the probe. A page cannot send ICMP or
    // read an SSH banner with its own rights, so the probe does it and the page
    // keeps the words. The last result lives on the tile, so it survives a
    // reload and the card can show it.
    const checksWin = makeWindow('checks', 'Checks', el('div', {}));
    let checkId = '';
    let checkTargets = {};
    let checkResults = {};
    let checkNote = null;

    async function probeCall(path, ms = 12000) {
      const base = probeUrl().replace(/\/+$/, '');
      const ctl = new AbortController();
      const stop = setTimeout(() => ctl.abort(), ms);
      try {
        const r = await fetch(`${base}${path}`, { signal: ctl.signal, cache: 'no-store' });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return await r.json();
      } finally { clearTimeout(stop); }
    }

    // The panel's probe line. A tool that does nothing must say why: no probe,
    // or a probe that does not answer.
    async function checkProbeLine() {
      let saved = '';
      try { saved = localStorage.getItem('netcraft.probe') || ''; } catch { /* blocked */ }
      if (!saved) {
        probeLine.textContent = 'Probe: not set. Checks, traffic and discovery need it.';
        probeLine.dataset.s = 'off';
        return;
      }
      try {
        const j = await probeCall('/health', 2500);
        probeLine.textContent = `Probe: ready on ${j.host || 'this computer'}`;
        probeLine.dataset.s = 'up';
      } catch {
        probeLine.textContent = `Probe: down at ${saved}. Start it with node probe/probe.mjs.`;
        probeLine.dataset.s = 'down';
      }
    }

    function openChecksForSelection() {
      let it = null;
      try {
        const sel = CraftBoard.run('info').selected || [];
        if (sel.length === 1) it = itemsOnBoard().find((x) => x.id === sel[0]);
      } catch { /* not ready */ }
      if (!it || !deviceFor(it)) return say('Pick one device first.', true);
      openChecks(it.id);
    }

    function openChecks(id) {
      const it = itemsOnBoard().find((x) => x.id === id);
      const d = it && deviceFor(it);
      if (!d || !d.ip) return say('This device has no address to check.', true);
      checkId = id;
      checkTargets = defaultTargets(d);
      checkResults = cleanChecks(it.checks);
      drawChecks();
      openWindow('checks');
    }

    function drawChecks() {
      const body = checksWin.querySelector('.nc-win-body');
      const it = itemsOnBoard().find((x) => x.id === checkId);
      const d = it && deviceFor(it);
      if (!d) {
        body.replaceChildren(el('p', { class: 'nc-more' }, 'Pick one device on the map first, then open its checks.'));
        return;
      }
      const cells = {};
      const sum = el('span', { class: 'nc-chk-sum' }, checksSummary(checkResults));
      const draw = () => {
        sum.textContent = checksSummary(checkResults);
        for (const [kind] of CHECK_KINDS) {
          const cell = cells[kind];
          const r = checkResults[kind];
          if (!cell) continue;
          cell.textContent = r ? r.text : 'not run';
          cell.className = `nc-chk-res${r ? (r.ok ? ' ok' : ' bad') : ''}`;
          cell.title = r && r.at ? `${r.text} · ${ago(r.at)}` : 'not run yet';
        }
      };
      const save = () => {
        try { CraftBoard.run('status', { id: it.id, checks: checkResults }); } catch { /* gone */ }
      };
      const runOne = async (kind) => {
        const path = checkPath(kind, checkTargets[kind], d.ip);
        if (!path) return;
        checkNote.textContent = `Asking the probe for ${kind}…`;
        try {
          const j = await probeCall(path);
          const r = checkText(kind, j);
          checkResults[kind] = { ...r, at: Date.now() };
          save();
          checkNote.textContent = r.ok ? 'The probe answered.' : 'The probe answered, and the check failed.';
        } catch (e) {
          checkNote.textContent = `No answer from the probe (${e.message}). Start it on this computer with: node probe/probe.mjs. `
            + 'A page on https:// can block http://127.0.0.1: open the app from this computer or from the bundle.';
          return;
        }
        draw();
        if (!devCard.hidden) openDevice(it.id);
      };
      const runAll = async () => {
        checkNote.textContent = 'Running the six checks, one by one…';
        for (const [kind] of CHECK_KINDS) await runOne(kind);
      };
      const table = el('div', { class: 'nc-chk-table' });
      for (const [kind, label, what] of CHECK_KINDS) {
        const inp = el('input', { type: 'text', class: 'nc-chk-in', value: checkTargets[kind] || '', spellcheck: 'false',
          'aria-label': `${label} target` });
        inp.addEventListener('change', () => { checkTargets[kind] = inp.value.trim(); });
        const r = checkResults[kind];
        const cell = el('span', { class: `nc-chk-res${r ? (r.ok ? ' ok' : ' bad') : ''}`,
          title: r && r.at ? `${r.text} · ${ago(r.at)}` : 'not run yet' }, r ? r.text : 'not run');
        cells[kind] = cell;
        table.append(el('div', { class: 'nc-chk-row' },
          el('span', { class: 'nc-chk-what' }, `${label} · ${what}`), inp,
          el('button', { type: 'button', class: 'nc-chk-run', onclick: () => runOne(kind) }, 'Run'), cell));
      }
      checkNote = el('p', { class: 'nc-sub-note' }, `Probe: ${probeUrl()}. A page cannot send ICMP or read a banner; the probe can.`);
      body.replaceChildren(
        el('div', { class: 'nc-chk-head' },
          el('span', { class: 'nc-chk-ip' }, `${nameOf(d)} · ${d.ip}`), sum,
          el('button', { type: 'button', class: 'nc-chk-all', onclick: () => runAll() }, 'Run all six')),
        checkNote,
        table,
        el('p', { class: 'nc-more' }, 'A green word passes; a red one fails. A check uses the address beside it, so you can try another port or path. The result is saved on the tile and shown in its card.'));
      draw();
    }

    // ------------------------------------------------------------- the rack
    // A physical page beside the network: a 19" or 10" frame, U slots, and
    // mounts that follow a tile. A patch is a run from one port to another,
    // not a wire on the network canvas. The rack is kept per board in this
    // browser, so it opens with the same board next time.
    const rackWin = makeWindow('rack', 'Rack', el('div', {}));
    let rack = null;
    const rackKey = () => `netcraft.rack.${boardKey() || 'board'}`;
    const loadRack = () => {
      let raw = null;
      try { raw = JSON.parse(localStorage.getItem(rackKey()) || 'null'); } catch { /* blocked */ }
      return cleanRack(raw || {}, 48);
    };
    const saveRack = () => {
      if (!rack) return;
      try { localStorage.setItem(rackKey(), JSON.stringify(rack)); } catch { /* blocked */ }
    };
    const rackTile = (device) => itemsOnBoard().find((x) => x.type === 'box' && x.device === device);
    const rackName = (m) => {
      const t = rackTile(m.device);
      const d = t && deviceFor(t);
      return t ? (t.title || nameOf(d || {})) : (m.label || 'not on the map');
    };
    const faceFor = (d) => {
      const ports = (d.ports || []).length;
      const name = `${d.host || ''} ${d.comments || ''}`.toLowerCase();
      if (/pdu|power/.test(name)) return 'pdu';
      if (/patch|panel/.test(name)) return 'patch';
      if (/nas|synology|qnap/.test(name)) return 'nas';
      if (/router|gateway/.test(name)) return 'router';
      return ports >= 5 ? 'switch' : 'server';
    };

    function openRack() {
      rack = loadRack();
      drawRack();
      openWindow('rack');
    }

    function drawRack() {
      if (!rack) return;
      const body = rackWin.querySelector('.nc-win-body');
      const ROW = 22;
      const H = rack.u * ROW;
      const tiles = itemsOnBoard().filter((x) => x.type === 'box' && deviceFor(x));

      const nameIn = el('input', { type: 'text', class: 'nc-rack-name', value: rack.name, maxlength: '32', 'aria-label': 'Rack name' });
      nameIn.addEventListener('change', () => { rack.name = nameIn.value.trim().slice(0, 32) || 'Rack'; saveRack(); });
      const sizeSel = el('select', { 'aria-label': 'Rack size' },
        ...Object.keys({ 19: 1, 10: 1 }).map((s) => el('option', { value: s, selected: rack.size === s }, `${s}"`)));
      sizeSel.addEventListener('change', () => {
        rack.size = sizeSel.value;
        if (rack.size === '10') rack.u = Math.min(rack.u, 12);
        rack = cleanRack(rack, 48);
        saveRack();
        drawRack();
      });
      const uIn = el('input', { type: 'number', class: 'nc-rack-u', min: '1', max: '48', value: String(rack.u), 'aria-label': 'Rack height in U' });
      uIn.addEventListener('change', () => {
        rack.u = Math.max(1, Math.min(48, Math.round(Number(uIn.value) || 48)));
        rack = cleanRack(rack, 48);
        saveRack();
        drawRack();
      });

      // The face: one line a U, a number on the left, a mount over its rows.
      const face = el('div', { class: 'nc-rack-face', style: { height: `${H}px` } });
      for (let u = rack.u; u >= 1; u -= 1) {
        face.append(el('div', { class: `nc-rack-line${u % 5 === 0 ? ' five' : ''}`,
          style: { top: `${(rack.u - u) * ROW}px`, height: `${ROW}px` } },
        el('span', { class: 'nc-rack-unum' }, String(u))));
      }
      const rows = rackRows(rack.mounts, rack.u);
      for (const row of rows) {
        const m = row.mount;
        const t = rackTile(m.device);
        const d = t && deviceFor(t);
        const state = t ? tileState(t, d) : 'stale';
        const skin = SKIN[state] || SKIN.stale;
        const blk = el('button', { type: 'button', class: `nc-rack-m face-${m.face}`,
          title: `${rackName(m)} · ${row.uText} · ${m.width}${t ? '' : ' · not on the map'}`,
          style: { top: `${row.top}%`, height: `${row.height}%`, left: `${row.left}%`, width: `${row.width}%`,
            background: skin.fill, borderColor: skin.stroke },
          onclick: () => { m.__sel = true; showRackItem(m); } },
        el('b', {}, rackName(m)),
        m.h > 1 ? el('span', { class: 'sub' }, `${row.uText} · ${m.width}${t ? ` · ${skin.word}` : ' · not on the map'}`) : null,
        el('i', { class: 'dot', style: { background: skin.stroke } }));
        face.append(blk);
      }
      // A patch runs down the right gutter, from the top row of one mount to
      // the other, so a copper run and a fibre run are not the same line.
      const used = rows.reduce((a, r) => { a[r.mount.id] = r; return a; }, {});
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'nc-rack-patch');
      svg.setAttribute('width', '28');
      svg.setAttribute('height', String(H));
      for (const p of rack.patches) {
        const a = used[p.from]; const b = used[p.to];
        if (!a || !b) continue;
        const y1 = ((a.top + a.height / 2) / 100) * H;
        const y2 = ((b.top + b.height / 2) / 100) * H;
        const path = document.createElementNS(NS, 'path');
        path.setAttribute('d', `M2 ${y1} C 26 ${y1} 26 ${y2} 2 ${y2}`);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', p.medium === 'fibre' ? '#3f7fbf' : '#b87333');
        path.setAttribute('stroke-width', '2');
        const title = document.createElementNS(NS, 'title');
        title.textContent = `${p.label || 'patch'} · ${p.fromPort || '?'} → ${p.toPort || '?'} (${p.medium})`;
        path.append(title);
        svg.append(path);
      }
      const faceRow = el('div', { class: 'nc-rack-body' }, el('div', { class: 'nc-rack-facewrap' }, face), svg);

      const itemNote = el('p', { class: 'nc-sub-note' }, 'Pick a mount to see its U and faceplate.');
      const showRackItem = (m) => {
        const t2 = rackTile(m.device);
        itemNote.textContent = `${rackName(m)} · ${m.u - m.h + 1}-${m.u}U · ${m.width} · ${m.h}U · ${m.face}`
          + (t2 ? '' : ' · the tile is gone, so the mount shows “not on the map”');
      };

      // Add a mount: a device, a width, a height, a slot. U 0 finds the first
      // free spot at the top, so a person does not have to count.
      // The list starts at the first tile that is not mounted yet, so pressing
      // Mount again fills the rack with the next device, not the same one.
      const have = new Set(rack.mounts.map((m) => m.device));
      const firstFree = tiles.find((x) => !have.has(x.device));
      const devSel = el('select', { 'aria-label': 'Device to mount' },
        ...tiles.map((x) => el('option', { value: x.device, selected: x === firstFree },
          `${x.title || nameOf(deviceFor(x))} · ${deviceFor(x).ip || ''}`)));
      const widthSel = el('select', { 'aria-label': 'Width on the face' },
        ...['full', 'half', 'third', 'quarter'].map((w) => el('option', { value: w }, `${w} · ${mountSpan(w)}/12`)));
      const hIn = el('input', { type: 'number', class: 'nc-rack-u', min: '1', max: '8', value: '1', 'aria-label': 'Height in U' });
      const uSlot = el('input', { type: 'number', class: 'nc-rack-u', min: '0', max: String(rack.u), value: '0', 'aria-label': 'Top U; 0 finds a spot' });
      const slotSel = el('select', { 'aria-label': 'Slot on the face' });
      const fillSlots = () => {
        const cols = slotCols(widthSel.value);
        slotSel.replaceChildren(...cols.map((c) => el('option', { value: String(c) }, c === 0 ? 'left' : (c + mountSpan(widthSel.value) === 12 ? 'right' : 'middle'))));
      };
      widthSel.addEventListener('change', fillSlots);
      fillSlots();
      const addBtn = el('button', { type: 'button', class: 'main', onclick: () => {
        if (!devSel.value) return say('The map has no device tile yet. Run a scan first.', true);
        const width = widthSel.value;
        const h = Math.max(1, Math.min(8, Math.round(Number(hIn.value) || 1)));
        const x = itemsOnBoard().find((i) => i.device === devSel.value);
        const d2 = x && deviceFor(x);
        if (!d2) return say('That device is not on the map now.', true);
        if (rack.mounts.some((m) => m.device === x.device)) return say('That device is already in the rack.', true);
        const want = { u: Math.round(Number(uSlot.value) || 0), col: Number(slotSel.value) || 0, h, width };
        let spot;
        if (want.u) {
          if (want.u - h + 1 < 1) return say('The height does not fit under that U.', true);
          if (!fits(rack.mounts, { id: '__new', ...want }, rack.u)) return say('That space is taken. Pick another U, width or slot.', true);
          spot = { u: want.u, col: want.col };
        } else {
          spot = autoSpot(rack.mounts, { width, h, uCount: rack.u });
        }
        if (!spot) return say(`The rack has no free space for ${h}U × ${width}.`, true);
        rack.mounts.push(cleanMount({ id: nextId('m', rack.mounts.map((m) => m.id)), device: x.device,
          label: x.title || nameOf(d2), u: spot.u, h, width, col: spot.col, face: faceFor(d2) }, rack.u));
        saveRack();
        drawRack();
      } }, 'Mount');
      const form = el('div', { class: 'nc-rack-form' },
        el('label', { class: 'nc-type' }, el('span', {}, 'Device'), devSel),
        el('label', { class: 'nc-type' }, el('span', {}, 'Width'), widthSel),
        el('label', { class: 'nc-type' }, el('span', {}, 'Slot'), slotSel),
        el('label', { class: 'nc-type' }, el('span', {}, 'Height'), hIn),
        el('label', { class: 'nc-type' }, el('span', {}, 'Top U (0 = find)'), uSlot),
        el('div', { class: 'nc-row' }, addBtn));

      // Every tile that is not mounted yet, at the first free spot.
      const mountAll = el('button', { type: 'button', onclick: () => {
        const have = new Set(rack.mounts.map((m) => m.device));
        let n = 0;
        for (const x of tiles) {
          if (have.has(x.device)) continue;
          const d2 = deviceFor(x);
          const spot = autoSpot(rack.mounts, { width: 'full', h: 1, uCount: rack.u });
          if (!spot) break;
          rack.mounts.push(cleanMount({ id: nextId('m', rack.mounts.map((m) => m.id)), device: x.device,
            label: x.title || nameOf(d2), u: spot.u, h: 1, width: 'full', col: 0, face: faceFor(d2) }, rack.u));
          n += 1;
        }
        if (!n) return say('Every device tile is already in the rack.', true);
        saveRack();
        drawRack();
        say(`${n} device${n === 1 ? '' : 's'} mounted at the top of the rack.`);
      } }, 'Mount every tile');

      // Pull the network links: a cable between two mounted devices becomes a
      // copper run, with its port when the link has one.
      const importLinks = el('button', { type: 'button', onclick: () => {
        const byDevice = new Map(rack.mounts.map((m) => [m.device, m]));
        const seen = new Set(rack.patches.map((p) => `${p.from}|${p.to}|${p.fromPort}|${p.toPort}`));
        let n = 0;
        for (const a of itemsOnBoard()) {
          if (a.type !== 'arrow' || !a.from || !a.to) continue;
          const from = itemsOnBoard().find((x) => x.id === a.from);
          const to = itemsOnBoard().find((x) => x.id === a.to);
          if (!from || !to || !byDevice.has(from.device) || !byDevice.has(to.device)) continue;
          const m1 = byDevice.get(from.device);
          const m2 = byDevice.get(to.device);
          if (m1.id === m2.id) continue;
          const key = `${m1.id}|${m2.id}|${a.port || ''}|${a.toPort || ''}`;
          if (seen.has(key)) continue;
          seen.add(key);
          rack.patches.push({ id: nextId('p', rack.patches.map((p) => p.id)), from: m1.id, to: m2.id,
            fromPort: String(a.port || a.fromPort || ''), toPort: String(a.toPort || ''),
            medium: 'copper', label: String(a.label || 'link').slice(0, 40) });
          n += 1;
        }
        if (!n) return say('No link joins two mounted devices yet.', true);
        saveRack();
        drawRack();
        say(`${n} link${n === 1 ? '' : 's'} moved into the rack as patch runs.`);
      } }, 'Import links');

      const exportPng = el('button', { type: 'button', onclick: () => {
        const scale = 2;
        const width = 760;
        const top = 44;
        const cv = document.createElement('canvas');
        cv.width = width * scale;
        cv.height = (H + top + 20) * scale;
        const g = cv.getContext('2d');
        g.scale(scale, scale);
        g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, width, H + top + 20);
        g.fillStyle = '#1e2a24'; g.font = 'bold 15px system-ui, sans-serif';
        g.fillText(`${rack.name} · ${rack.size}" · ${rack.u}U`, 18, 26);
        g.font = '11px system-ui, sans-serif'; g.fillStyle = '#6b756d';
        g.fillText('NetCraft rack', width - 110, 26);
        g.fillStyle = '#f2efe7'; g.fillRect(18, top, width - 36, H);
        g.strokeStyle = '#d8d3c6'; g.lineWidth = 1;
        for (let u = rack.u; u >= 1; u -= 1) {
          const y = top + (rack.u - u) * ROW;
          g.strokeStyle = u % 5 === 0 ? '#c9c3b4' : '#e6e1d6';
          g.beginPath(); g.moveTo(18, y); g.lineTo(width - 18, y); g.stroke();
          g.fillStyle = '#8a938b'; g.font = '9px system-ui, sans-serif';
          g.fillText(String(u), 2, y + 12);
        }
        for (const row of rows) {
          const m = row.mount;
          const t = rackTile(m.device);
          const d = t && deviceFor(t);
          const state = t ? tileState(t, d) : 'stale';
          const skin = SKIN[state] || SKIN.stale;
          const x = 18 + (row.left / 100) * (width - 36);
          const y = top + (row.top / 100) * H;
          const w = (row.width / 100) * (width - 36);
          const hh = (row.height / 100) * H - 2;
          g.fillStyle = skin.fill; g.strokeStyle = skin.stroke; g.lineWidth = 1.5;
          g.beginPath(); g.rect(x + 1, y + 1, w - 2, hh); g.fill(); g.stroke();
          g.fillStyle = '#1e2a24'; g.font = 'bold 11px system-ui, sans-serif';
          g.fillText(rackName(m).slice(0, 28), x + 6, y + 13);
          g.fillStyle = '#4c564e'; g.font = '9px system-ui, sans-serif';
          g.fillText(`${row.uText} · ${m.width}`, x + 6, y + 24);
        }
        for (const p of rack.patches) {
          const a = used[p.from]; const b = used[p.to];
          if (!a || !b) continue;
          const y1 = top + ((a.top + a.height / 2) / 100) * H;
          const y2 = top + ((b.top + b.height / 2) / 100) * H;
          g.strokeStyle = p.medium === 'fibre' ? '#3f7fbf' : '#b87333';
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(width - 30, y1);
          g.bezierCurveTo(width - 8, y1, width - 8, y2, width - 30, y2);
          g.stroke();
        }
        const a = document.createElement('a');
        a.href = cv.toDataURL('image/png');
        a.download = `rack-${rack.name.replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}.png`;
        a.click();
        say('Rack saved as a PNG.');
      } }, 'PNG');

      const head = el('div', { class: 'nc-rack-head' },
        nameIn, sizeSel, el('span', { class: 'nc-rack-w' }, 'wide'), uIn, el('span', { class: 'nc-rack-w' }, 'U'),
        el('div', { class: 'nc-row' }, mountAll, importLinks, exportPng));

      // What is mounted, and the patch runs. A faceplate can change; a patch
      // can go; the device itself stays on the map.
      const inv = el('div', { class: 'nc-rack-list' });
      if (!rack.mounts.length) inv.append(el('p', { class: 'nc-more' }, 'Nothing mounted yet. Pick a device above, then press Mount.'));
      for (const m of rack.mounts) {
        const faceSel = el('select', { 'aria-label': 'Faceplate' },
          ...FACES.map((f) => el('option', { value: f, selected: m.face === f }, f)));
        faceSel.addEventListener('change', () => { m.face = faceSel.value; saveRack(); drawRack(); });
        inv.append(el('div', { class: 'nc-rack-item' },
          el('b', {}, rackName(m)),
          el('span', {}, `${m.u - m.h + 1}-${m.u}U · ${m.width} · ${m.h}U`),
          faceSel,
          el('button', { type: 'button', class: 'nc-rack-x', title: 'Unmount',
            onclick: () => {
              rack.mounts = rack.mounts.filter((x) => x.id !== m.id);
              rack.patches = rack.patches.filter((p) => p.from !== m.id && p.to !== m.id);
              saveRack();
              drawRack();
            } }, '×')));
      }
      const patchBox = el('div', { class: 'nc-rack-list' });
      if (!rack.patches.length) patchBox.append(el('p', { class: 'nc-more' }, 'No patch runs yet.'));
      for (const p of rack.patches) {
        patchBox.append(el('div', { class: 'nc-rack-item' },
          el('b', {}, p.label || 'patch'),
          el('span', {}, `${rackName(rack.mounts.find((m) => m.id === p.from) || {})}:${p.fromPort || '?'}`
            + ` → ${rackName(rack.mounts.find((m) => m.id === p.to) || {})}:${p.toPort || '?'} · ${p.medium}`),
          el('button', { type: 'button', class: 'nc-rack-x', title: 'Remove the patch',
            onclick: () => { rack.patches = rack.patches.filter((x) => x.id !== p.id); saveRack(); drawRack(); } }, '×')));
      }
      const pFrom = el('select', { 'aria-label': 'Patch from' }, ...rack.mounts.map((m) => el('option', { value: m.id }, rackName(m))));
      const pTo = el('select', { 'aria-label': 'Patch to' }, ...rack.mounts.map((m) => el('option', { value: m.id }, rackName(m))));
      if (pTo.options.length > 1) pTo.selectedIndex = 1;
      const pFromPort = el('input', { type: 'text', class: 'nc-chk-in', placeholder: 'port, e.g. Gi1/0/7', 'aria-label': 'From port' });
      const pToPort = el('input', { type: 'text', class: 'nc-chk-in', placeholder: 'port, e.g. eth0', 'aria-label': 'To port' });
      const pMed = el('select', { 'aria-label': 'Medium' }, el('option', { value: 'copper' }, 'copper'), el('option', { value: 'fibre' }, 'fibre'));
      const pLabel = el('input', { type: 'text', class: 'nc-chk-in', placeholder: 'label', 'aria-label': 'Patch label' });
      const patchAdd = el('button', { type: 'button', onclick: () => {
        if (!pFrom.value || !pTo.value || pFrom.value === pTo.value) return say('Pick two different mounts for a patch.', true);
        rack.patches.push({ id: nextId('p', rack.patches.map((p) => p.id)), from: pFrom.value, to: pTo.value,
          fromPort: pFromPort.value.trim().slice(0, 24), toPort: pToPort.value.trim().slice(0, 24),
          medium: pMed.value, label: pLabel.value.trim().slice(0, 40) });
        saveRack();
        drawRack();
      } }, 'Add a patch');
      const patchForm = rack.mounts.length >= 1
        ? el('div', { class: 'nc-rack-patchform' },
          el('label', { class: 'nc-type' }, el('span', {}, 'From'), pFrom, pFromPort),
          el('label', { class: 'nc-type' }, el('span', {}, 'To'), pTo, pToPort),
          el('label', { class: 'nc-type' }, el('span', {}, 'Medium'), pMed),
          el('label', { class: 'nc-type' }, el('span', {}, 'Label'), pLabel),
          el('div', { class: 'nc-row' }, patchAdd)) : null;

      body.replaceChildren(
        head,
        el('p', { class: 'nc-sub-note' }, 'Mounts follow a device tile: its state colours the mount, and its name is the label. The rack is kept with this board.'),
        el('div', { class: 'nc-rack-scroll' }, faceRow),
        el('p', { class: 'nc-rack-pick' }, itemNote),
        form,
        el('h5', {}, 'In the rack'),
        inv,
        el('h5', {}, 'Patches'),
        patchBox,
        patchForm,
        el('p', { class: 'nc-more' }, 'A patch is copper or fibre, from one port to another. Import links turns a network link between two mounted devices into a copper run. PNG saves the rack as a picture.'));
    }

    // ------------------------------------------------------------- a zone
    // A zone is a frame behind a group of tiles: a site, a rack, a floor. It is
    // a container, so moving the frame moves the tiles inside it. The frame is
    // a normal board object, so it saves, copies and exports with the board.
    const zoneWin = makeWindow('zone', 'Zone', el('div', {}));
    function selectedBoxes() {
      let sel = [];
      try { sel = CraftBoard.run('info').selected || []; } catch { /* not ready */ }
      return sel.map((id) => itemsOnBoard().find((x) => x.id === id))
        .filter((x) => x && x.type === 'box' && !x.pin);
    }
    function openZone() {
      const body = zoneWin.querySelector('.nc-win-body');
      const list = selectedBoxes();
      const nameIn = el('input', { type: 'text', class: 'nc-chk-in', value: 'Zone', maxlength: '40', 'aria-label': 'Zone name' });
      const colourIn = el('input', { type: 'color', value: '#2f7fbf', 'aria-label': 'Zone colour' });
      const note = el('p', { class: 'nc-sub-note' }, list.length >= 2
        ? `${list.length} tiles will sit in the frame. Moving the frame moves them.`
        : 'Shift-click two or more tiles on the map, then open Zone… again.');
      const make = el('button', { type: 'button', class: 'nc-chk-all', onclick: () => {
        const now = selectedBoxes();
        if (now.length < 2) { note.textContent = 'Select two or more tiles first.'; return; }
        const pad = 28;
        const x = Math.min(...now.map((it) => Number(it.x) || 0)) - pad;
        const y = Math.min(...now.map((it) => Number(it.y) || 0)) - pad;
        const right = Math.max(...now.map((it) => (Number(it.x) || 0) + (Number(it.w) || 0))) + pad;
        const bottom = Math.max(...now.map((it) => (Number(it.y) || 0) + (Number(it.h) || 0))) + pad;
        let frame = null;
        try {
          const res = CraftBoard.run('add', { type: 'box', shape: 'frame', label: nameIn.value.trim() || 'Zone',
            x, y, w: Math.max(160, right - x), h: Math.max(120, bottom - y),
            fill: '#e8f4fb', fillOpacity: 0.3, stroke: colourIn.value || '#2f7fbf', strokeWidth: 2, container: true });
          frame = res && res.item;
        } catch (e) { note.textContent = `The board did not take the frame: ${e.message}`; return; }
        if (frame && frame.id) {
          try { CraftBoard.run('stack', { id: frame.id, mode: 'back' }); } catch { /* no stack */ }
          try { CraftBoard.run('select', { ids: [frame.id] }); } catch { /* not ready */ }
        }
        say(`Zone “${nameIn.value.trim() || 'Zone'}” holds ${now.length} tiles.`);
        closeWindow('zone');
      } }, 'Make the zone');
      body.replaceChildren(
        el('p', { class: 'nc-more' }, 'A zone is a frame around tiles: one site, one rack, one floor. It sits behind the tiles and moves them with it. Rename it later in Properties.'),
        el('label', { class: 'nc-type' }, el('span', {}, 'Name'), nameIn),
        el('label', { class: 'nc-type' }, el('span', {}, 'Colour'), colourIn),
        note,
        el('div', { class: 'nc-row' }, make));
      openWindow('zone');
    }

    // --------------------------------------------------------- service tiles
    // Homelable puts one small node on the canvas for each service of a device.
    // Here a service tile is a plain object with a dashed link back to the
    // device, so it moves, copies and saves like any other tile.
    const servicesWin = makeWindow('services', 'Services', el('div', {}));
    function openServices() {
      const body = servicesWin.querySelector('.nc-win-body');
      const list = selectedBoxes().filter((it) => deviceFor(it));
      if (list.length !== 1) {
        body.replaceChildren(el('p', { class: 'nc-more' }, list.length
          ? 'Pick one device tile. Services make a small tile for each open port, not a whole map.'
          : 'Click one device tile on the map, then open Services… again.'));
        openWindow('services');
        return;
      }
      const it = list[0];
      const d = deviceFor(it);
      const ports = [...new Set((Array.isArray(d.ports) ? d.ports : []).map(Number).filter((p) => p > 0))].slice(0, 30);
      if (!ports.length) {
        body.replaceChildren(el('p', { class: 'nc-more' }, 'The scan found no open port on this device. Run a scan first.'));
        openWindow('services');
        return;
      }
      const boxes = ports.map((port) => el('input', { type: 'checkbox', checked: 'checked', 'aria-label': `Port ${port}` }));
      const note = el('p', { class: 'nc-sub-note' }, 'Each ticked port becomes a small tile to the right of the device, with a dashed link. Every tile is a separate undo step.');
      const make = el('button', { type: 'button', class: 'nc-chk-all', onclick: () => {
        const chosen = ports.filter((p, i) => boxes[i].checked);
        if (!chosen.length) { note.textContent = 'Tick one port first.'; return; }
        let x = (Number(it.x) || 0) + (Number(it.w) || 0) + 90;
        let y = (Number(it.y) || 0) + 8;
        let n = 0;
        for (const port of chosen) {
          const name = (serviceFor(port) || {}).name || `port ${port}`;
          let box = null;
          try {
            const res = CraftBoard.run('add', { type: 'box', shape: 'process', x, y, w: 136, h: 54,
              label: `${name}\n:${port}`, fill: '#eef4ef', stroke: '#7fae8e', strokeWidth: 1.5, fontSize: 11 });
            box = res && res.item;
          } catch { continue; }
          if (!box || !box.id) continue;
          try { CraftBoard.run('add', { type: 'arrow', from: it.id, to: box.id, label: `port ${port}`, dash: 'dashed' }); } catch { /* the tile is still useful */ }
          y += 64;
          n += 1;
        }
        if (!n) { note.textContent = 'The board did not take the service tiles.'; return; }
        say(`${n} service tile${n === 1 ? '' : 's'} for ${nameOf(d)}.`);
        closeWindow('services');
      } }, 'Make the tiles');
      body.replaceChildren(
        el('span', { class: 'nc-svc-head' }, `${nameOf(d)} · ${d.ip || 'no address'}`),
        el('div', { class: 'nc-svc-list' }, ...ports.map((port, i) => {
          const name = (serviceFor(port) || {}).name || 'service';
          return el('label', { class: 'nc-svc-row' }, boxes[i], el('span', {}, `${name} · port ${port}`));
        })),
        note,
        el('div', { class: 'nc-row' }, make));
      openWindow('services');
    }

    // ------------------------------------------------------------- traffic
    // A Prometheus instant query, read through the probe. The default query is
    // the TZSP exporter: bytes a second by source address. A series that names
    // an address on the map gets a Show button.
    const trafficWin = makeWindow('traffic', 'Traffic', el('div', {}));
    const PROM_KEY = 'netcraft.prom';
    const promBase = () => {
      try { return localStorage.getItem(PROM_KEY) || ''; } catch { return ''; }
    };
    function openTraffic() {
      const body = trafficWin.querySelector('.nc-win-body');
      const urlIn = el('input', { type: 'text', class: 'nc-chk-in', value: promBase(),
        placeholder: 'http://192.168.43.20:9090', spellcheck: 'false', 'aria-label': 'Prometheus address' });
      const qIn = el('input', { type: 'text', class: 'nc-chk-in', value: DEFAULT_QUERY, spellcheck: 'false', 'aria-label': 'Prometheus query' });
      const note = el('p', { class: 'nc-sub-note' }, 'The probe asks Prometheus, so a browser block or CORS does not stop it. The default query is the TZSP exporter from the Homelable setup.');
      const out = el('div', { class: 'nc-tr' });
      // The exporters a Prometheus scrapes. The YMatrix document names three:
      // matrixdb_exporter on 9273, node_exporter on 9100, gate_exporter on 9275.
      const targetsBtn = el('button', { type: 'button', class: 'nc-tr-show',
        style: { height: '24px', padding: '0 10px', fontSize: '11px' }, onclick: async () => {
          const base = urlIn.value.trim().replace(/\/+$/, '');
          if (!base) { note.textContent = 'Write the Prometheus address first, for example http://192.168.43.20:9090.'; return; }
          try { localStorage.setItem(PROM_KEY, base); } catch { /* blocked */ }
          note.textContent = 'Asking Prometheus for its targets…';
          let j;
          try {
            j = await probeCall(`/promtargets?base=${encodeURIComponent(base)}`, 20000);
          } catch (e) {
            note.textContent = `No answer from the probe (${e.message}). Start it on this computer with: node probe/probe.mjs.`;
            return;
          }
          if (j && j.ok === false) { note.textContent = `Prometheus: ${j.error || 'no answer'}`; return; }
          const t = parseTargets(j);
          if (!t.ok) { note.textContent = `Prometheus: ${t.error}`; return; }
          const rows = matchTiles(t.rows.map((r) => ({ ...r, who: r.instance })),
            itemsOnBoard().filter((x) => x.type === 'box' && deviceFor(x)), deviceFor);
          out.replaceChildren(
            el('div', { class: 'nc-tr-head' }, el('span', {}, 'Target · health'), el('span', {}, 'On the map')),
            ...rows.map((r) => el('div', { class: 'nc-tr-row' },
              el('span', { class: 'nc-tr-val', style: { textAlign: 'left' }, title: JSON.stringify(r.labels) },
                `${r.health} · ${r.job || 'target'} · ${r.instance}${r.error ? ` · ${r.error}` : ''}`),
              r.tile
                ? el('button', { type: 'button', class: 'nc-tr-show', onclick: () => { try { CraftBoard.run('select', { ids: [r.tile.id] }); } catch { /* gone */ } } }, 'Show')
                : el('span', { class: 'nc-tr-off' }, 'not on the map'))),
          );
          note.textContent = `${t.up} up · ${t.down} down · ${t.rows.length} targets. YMatrix exporters: matrixdb 9273, node 9100, gate 9275.`;
        } },
      'Targets');
      const run = el('button', { type: 'button', class: 'nc-tr-show', style: { height: '24px', padding: '0 10px', fontSize: '11px' }, onclick: async () => {
        const base = urlIn.value.trim().replace(/\/+$/, '');
        const query = qIn.value.trim();
        if (!base) { note.textContent = 'Write the Prometheus address first, for example http://192.168.43.20:9090.'; return; }
        if (!query) { note.textContent = 'Write a query first.'; return; }
        try { localStorage.setItem(PROM_KEY, base); } catch { /* blocked */ }
        note.textContent = 'Asking Prometheus through the probe…';
        let j;
        try {
          j = await probeCall(`/promquery?base=${encodeURIComponent(base)}&query=${encodeURIComponent(query)}`, 20000);
        } catch (e) {
          note.textContent = `No answer from the probe (${e.message}). Start it on this computer with: node probe/probe.mjs. The probe also skips the browser's CORS limit.`;
          return;
        }
        if (j && j.ok === false) { note.textContent = `Prometheus: ${j.error || 'no answer'}`; return; }
        const p = parseTraffic(j);
        if (!p.ok) { note.textContent = `Prometheus: ${p.error}`; return; }
        const rate = perSecond(query);
        const rows = matchTiles(p.rows, itemsOnBoard().filter((x) => x.type === 'box' && deviceFor(x)), deviceFor);
        if (!rows.length) { out.replaceChildren(el('p', { class: 'nc-more' }, 'The query returned no series.')); note.textContent = 'Prometheus answered with an empty list.'; return; }
        out.replaceChildren(
          el('div', { class: 'nc-tr-head' }, el('span', {}, rate ? 'Source · traffic' : 'Source · bytes'), el('span', {}, 'On the map')),
          ...rows.map((r) => el('div', { class: 'nc-tr-row' },
            el('span', { class: 'nc-tr-val', title: JSON.stringify(r.labels), style: { textAlign: 'left' } },
              `${r.who} · ${bytesWord(r.value, rate)}`),
            r.tile
              ? el('button', { type: 'button', class: 'nc-tr-show', title: `Select ${r.tile.title || nameOf(deviceFor(r.tile) || {})}`,
                onclick: () => { try { CraftBoard.run('select', { ids: [r.tile.id] }); } catch { /* gone */ } } }, 'Show')
              : el('span', { class: 'nc-tr-off' }, 'not on the map'))));
        note.textContent = `${rows.length} series · the biggest first.`;
      } }, 'Run the query');
      body.replaceChildren(
        el('p', { class: 'nc-more' }, 'Live numbers from Prometheus on the tiles. The default query is the TZSP exporter: bytes a second for each source address. Write any query that returns an address in a label, and a show button finds the tile.'),
        el('label', { class: 'nc-type' }, el('span', {}, 'Prometheus'), urlIn),
        el('label', { class: 'nc-type' }, el('span', {}, 'Query'), qIn),
        el('div', { class: 'nc-row' }, run, targetsBtn),
        note, out);
      openWindow('traffic');
    }

    // ------------------------------------------------------------- library
    // Pages live beside the map: a page for the board, for a device, or for a
    // zone. [[Wiki-links]] join them, the backlinks say what points at a page,
    // a review date feeds the due count, and the last 50 saves are kept.
    const libraryWin = makeWindow('library', 'Library', el('div', {}));
    const DOCS_KEY = () => `netcraft.library.${boardKey() || 'board'}`;
    let lib = null;
    let libBoard = '';
    let libSel = '';
    let libQuery = '';
    let libRev = -1;
    let libArmed = 0;

    function loadLib() {
      let raw = null;
      try { raw = JSON.parse(localStorage.getItem(DOCS_KEY()) || 'null'); } catch { raw = null; }
      lib = raw && typeof raw === 'object' && Array.isArray(raw.docs) ? raw : emptyLibrary();
      lib.docs = lib.docs.map((d) => cleanDoc(d)).filter(Boolean);
      libBoard = boardKey();
    }
    function saveLib() {
      // The window belongs to the board it was loaded for. A save after a board
      // switch would mix two libraries, so it does not happen.
      if (libBoard && libBoard !== boardKey()) {
        say('The board changed. The page was not saved. Open the Library on this board again.', true);
        return false;
      }
      try { localStorage.setItem(DOCS_KEY(), JSON.stringify(lib)); return true; }
      catch { say('The browser did not store the page. Its storage may be full.', true); return false; }
    }
    // A clear writes one page per snapshot. The page holds the id of the
    // snapshot, not the objects, so the page stays small and the objects are
    // not cut at the page body limit.
    function archivePage(snap) {
      loadLib();
      const when = new Date(snap.at).toLocaleString();
      const doc = addDoc(lib, {
        title: `${snap.name} · cleared ${when}`,
        body: `# ${snap.name}\n\nCleared ${when}.\n${snap.items.length} objects are in this snapshot.\n\nSnapshot: ${snap.id}\n\nPress Restore this board to put the objects back.`,
        tags: ['snapshot'],
        owner: { kind: 'board', id: boardKey(), label: snap.name },
        every: 0,
      });
      return saveLib() ? doc : null;
    }
    const ownerText = (o) => (o && o.kind !== 'board' ? (o.label || tileLabel(o.id)) : 'This board');
    const libDue = (doc) => dueDocs(lib).some((d) => d.id === doc.id);

    function openLibrary(id) {
      loadLib();
      libSel = id && lib.docs.some((d) => d.id === id) ? id : (libSel && lib.docs.some((d) => d.id === libSel) ? libSel : '');
      libRev = -1;
      libArmed = 0;
      drawLibrary();
      openWindow('library');
    }

    // A board switch closes the window, so its pages never show on another
    // board and a save cannot land in the wrong library.
    function closeWrongLibrary() {
      if (libraryWin.hidden || !libBoard || libBoard === boardKey()) return;
      lib = null;
      libBoard = '';
      closeWindow('library');
      say('The Library was for the other board. Open it again on this board.', true);
    }
    document.addEventListener('wbcraft:change', closeWrongLibrary, true);

    function drawLibrary() {
      const body = libraryWin.querySelector('.nc-win-body');
      const query = libQuery.trim();
      const list = query ? searchDocs(lib, query) : [...lib.docs].sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
      if (!libSel || !lib.docs.some((d) => d.id === libSel)) libSel = list[0] ? list[0].id : '';
      const doc = lib.docs.find((d) => d.id === libSel) || null;
      const due = dueDocs(lib);
      const one = selectedBoxes().filter((x) => deviceFor(x));

      const search = el('input', { type: 'search', class: 'nc-chk-in nc-lib-search', value: libQuery,
        placeholder: 'A title, a tag or a word', 'aria-label': 'Search the library' });
      search.addEventListener('input', () => {
        libQuery = search.value;
        drawLibrary();
        const again = libraryWin.querySelector('.nc-lib-search');
        if (again) { again.focus(); again.setSelectionRange(libQuery.length, libQuery.length); }
      });
      const newBtn = el('button', { type: 'button', class: 'nc-chk-all', onclick: () => {
        const owner = one.length === 1
          ? { kind: 'box', id: one[0].id, label: nameOf(deviceFor(one[0])) }
          : { kind: 'board', id: '', label: '' };
        const d = addDoc(lib, { title: 'Untitled page', body: '', owner, every: 0 });
        libSel = d.id;
        libRev = -1;
        saveLib();
        drawLibrary();
      } }, 'New page');
      const devBtn = el('button', { type: 'button', class: 'nc-chk-all', disabled: one.length !== 1 ? 'disabled' : null,
        title: one.length === 1 ? 'A page from the scan facts of this device' : 'Select one device tile first', onclick: () => {
          if (one.length !== 1) { say('Select one device tile first.', true); return; }
          const it = one[0];
          const d = deviceFor(it);
          const name = nameOf(d);
          let text = `# ${name}\n\n`;
          if (d.ip) text += `- Address: ${d.ip}\n`;
          if (d.mac) text += `- MAC: ${d.mac}\n`;
          if (d.vendor) text += `- Maker: ${d.vendor}\n`;
          if (d.ports && d.ports.length) text += `- Ports: ${d.ports.join(', ')}\n`;
          text += '\n## Notes\n\n';
          const page = addDoc(lib, { title: name, body: text, owner: { kind: 'box', id: it.id, label: name }, every: 0 });
          libSel = page.id;
          libRev = -1;
          saveLib();
          drawLibrary();
          say(`A page for ${name} starts from the scan facts.`);
        } }, 'Page for this device');
      const closeBtn = el('button', { type: 'button', class: 'nc-tr-show', style: { height: '24px', padding: '0 9px' },
        onclick: () => closeWindow('library') }, 'Close');

      const listEl = el('div', { class: 'nc-lib-list' });
      if (!lib.docs.length) {
        listEl.append(el('p', { class: 'nc-more' }, 'No page yet. Press New page. A page can belong to the board or to one device tile.'));
      } else if (!list.length) {
        listEl.append(el('p', { class: 'nc-more' }, `No page matches “${query}”.`));
      }
      for (const d of list) {
        listEl.append(el('button', { type: 'button', class: `nc-lib-row${d.id === libSel ? ' on' : ''}`,
          onclick: () => { libSel = d.id; libRev = -1; libArmed = 0; drawLibrary(); } },
        el('span', { class: 'nc-lib-title' }, d.title),
        el('span', { class: 'nc-lib-meta' }, `${ownerText(d.owner)}${d.tags.length ? ` · ${d.tags.join(', ')}` : ''}${libDue(d) ? ' · review due' : ''}`)));
      }

      const parts = [
        el('div', { class: 'nc-lib-head' }, search, newBtn, devBtn, closeBtn,
          el('span', { class: 'nc-lib-due' }, due.length ? `${due.length} due` : `${lib.docs.length} page${lib.docs.length === 1 ? '' : 's'}`)),
        listEl,
      ];
      if (!doc) {
        partEnd(parts, body);
        return;
      }

      const titleIn = el('input', { type: 'text', class: 'nc-chk-in', value: doc.title, maxlength: '80', 'aria-label': 'Page title' });
      const bodyIn = el('textarea', { class: 'nc-lib-body', rows: '8', spellcheck: 'true', 'aria-label': 'Page body' }, doc.body);
      const tagsIn = el('input', { type: 'text', class: 'nc-chk-in', value: doc.tags.join(', '), placeholder: 'tag, tag', 'aria-label': 'Tags' });
      const everyIn = el('input', { type: 'number', class: 'nc-chk-in nc-lib-every', min: '0', max: '3650', value: String(doc.review.every), 'aria-label': 'Review every N days' });
      const save = el('button', { type: 'button', class: 'nc-chk-all', onclick: () => {
        const next = updateDoc(lib, doc.id, { title: titleIn.value, body: bodyIn.value, tags: tagsIn.value.split(','), every: everyIn.value });
        if (!next) return;
        saveLib();
        libRev = -1;
        libArmed = 0;
        say(`“${next.title}” saved. ${next.revs.length} revision${next.revs.length === 1 ? '' : 's'} kept.`);
        drawLibrary();
      } }, 'Save');
      const reviewed = el('button', { type: 'button', class: 'nc-tr-show', style: { height: '24px', padding: '0 8px' },
        title: 'Mark the review as done today',
        onclick: () => { doc.review.done = new Date().toISOString(); saveLib(); drawLibrary(); say('Review marked done.'); } }, 'Reviewed today');
      const del = el('button', { type: 'button', class: 'nc-tr-show nc-lib-del', style: { height: '24px', padding: '0 8px' },
        onclick: () => {
          if (libArmed !== 1) { libArmed = 1; del.textContent = 'Press again'; say('Press Delete again to remove the page.', true); return; }
          removeDoc(lib, doc.id);
          libSel = '';
          libArmed = 0;
          saveLib();
          drawLibrary();
          say('The page is gone. Its revisions go with it.');
        } }, 'Delete');

      const links = linkTitles(doc.body);
      const linkEls = links.map((t) => {
        const target = lib.docs.find((d) => d.title.toLowerCase() === t.toLowerCase());
        return el('button', { type: 'button', class: `nc-lib-link${target ? '' : ' off'}`, title: target ? 'Open this page' : 'No page with this title yet',
          onclick: () => { if (!target) return; libSel = target.id; libRev = -1; drawLibrary(); } }, `[[${t}]]`);
      });
      const backEls = backlinks(lib, doc.id).map((d) => el('button', { type: 'button', class: 'nc-lib-link',
        onclick: () => { libSel = d.id; libRev = -1; drawLibrary(); } }, d.title));

      const revSel = el('select', { class: 'nc-chk-in nc-lib-rev', 'aria-label': 'Revision' },
        ...doc.revs.map((r, i) => el('option', { value: String(i) }, `#${i + 1} · ${new Date(r.at).toLocaleString()} · ${r.title}`)));
      const revShow = el('button', { type: 'button', class: 'nc-tr-show', style: { height: '22px', padding: '0 7px' },
        onclick: () => { libRev = Number(revSel.value); drawLibrary(); } }, 'Diff');
      const revBack = el('button', { type: 'button', class: 'nc-tr-show', style: { height: '22px', padding: '0 7px' },
        disabled: doc.revs.length ? null : 'disabled',
        onclick: () => {
          if (!doc.revs.length) return;
          const at = Number(revSel.value) || 0;
          if (!restoreRevision(lib, doc.id, at)) return;
          saveLib();
          libRev = -1;
          drawLibrary();
          say('The old words are back, and the change is a revision too.');
        } }, 'Restore');
      const diffEl = libRev >= 0 && doc.revs[libRev]
        ? el('div', { class: 'nc-diff' }, ...lineDiff(doc.revs[libRev].body, doc.body).slice(0, 120)
          .map((l) => el('div', { class: `nc-diff-${l.kind}` }, `${l.kind === 'add' ? '+ ' : l.kind === 'del' ? '- ' : '  '}${l.text || ' '}`)))
        : null;
      // A snapshot page can put its board back: one undo step on this board.
      const snapM = /^Snapshot:\s*(\S+)/m.exec(String(doc.body || ''));
      const snap = doc.tags.includes('snapshot') && snapM ? snapshotById(snapM[1]) : null;
      const restoreBoard = snap
        ? el('button', { type: 'button', class: 'nc-tr-show nc-lib-restore',
          title: `Put the ${snap.items.length} objects back on this board`,
          onclick: async () => {
            const ok = await ncConfirm(`Put ${snap.items.length} object${snap.items.length === 1 ? '' : 's'} back on “${snap.name}”? The objects on the board now are replaced. Undo brings them back.`, 'Restore the board');
            if (!ok) return;
            // Keep the board that is about to be replaced, so a reload after
            // this is not a loss. The copy is a page in the same Library.
            const full = (() => { try { return JSON.parse(CraftBoard.run('board.save').json).board; } catch { return null; } })();
            if (full && Array.isArray(full.items) && full.items.length) {
              const prev = saveSnapshot(`${snap.name} before restore`, full.items, { sheets: full.sheets, view: full.view });
              if (prev) archivePage(prev);
            }
            try { CraftBoard.run('board.restore', { items: snap.items, sheets: snap.sheets, view: snap.view }); }
            catch (e) { return say(`The board did not take the snapshot: ${e.message}`, true); }
            refreshBoardSums(true);
            markTiles();
            drawLibrary();
            say(`“${snap.name}” is back. Undo returns the board to the state before this.`);
          } }, 'Restore this board')
        : null;

      parts.push(
        el('div', { class: 'nc-lib-editor' },
          el('label', { class: 'nc-lib-field' }, el('span', {}, 'Title'), titleIn),
          el('label', { class: 'nc-lib-field' }, el('span', {}, 'Body'), bodyIn),
          el('label', { class: 'nc-lib-field' }, el('span', {}, 'Tags'), tagsIn),
          el('label', { class: 'nc-lib-field' }, el('span', {}, 'Review every (days)'), everyIn),
          el('div', { class: 'nc-lib-acts' }, save, reviewed, del, ...(restoreBoard ? [restoreBoard] : [])),
          el('p', { class: 'nc-sub-note' }, `${ownerText(doc.owner)} · ${doc.updated ? `saved ${ago(Date.parse(doc.updated))}` : 'not saved yet'}${due.some((d) => d.id === doc.id) ? ' · review due' : ''}`),
          el('div', { class: 'nc-lib-block' }, el('span', { class: 'nc-lib-cap' }, 'Links to'),
            linkEls.length ? el('div', { class: 'nc-lib-links' }, ...linkEls) : el('span', { class: 'nc-lib-none' }, 'none yet — write [[a page title]]')),
          el('div', { class: 'nc-lib-block' }, el('span', { class: 'nc-lib-cap' }, 'Backlinks'),
            backEls.length ? el('div', { class: 'nc-lib-links' }, ...backEls) : el('span', { class: 'nc-lib-none' }, 'no page points here')),
          el('div', { class: 'nc-lib-block' }, el('span', { class: 'nc-lib-cap' }, `History (${doc.revs.length} of 50)`),
            doc.revs.length
              ? el('div', { class: 'nc-lib-revs' }, revSel, revShow, revBack)
              : el('span', { class: 'nc-lib-none' }, 'the first save starts the history'),
            diffEl),
          el('p', { class: 'nc-more' }, 'MCP: export the board as JSON, then run node mcp/server.mjs --board <file>.')));
      partEnd(parts, body);
    }

    // Put the page pieces into the window in one go.
    function partEnd(parts, body) {
      body.replaceChildren(...parts);
    }

    // ----------------------------------------------------------- discovery
    // A sweep with nmap, through the probe. A private range only. A device that
    // is not on the board waits here for a person: approve it, or hide it.
    const discoverWin = makeWindow('discover', 'Discover', el('div', {}));
    const HIDDEN_KEY = () => `netcraft.hidden.${boardKey() || 'board'}`;
    let discHosts = [];
    let discNote = null;
    let discRange = null;
    let discOut = null;

    const hiddenSet = () => {
      try { return new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY()) || '[]')); } catch { return new Set(); }
    };
    const hideHost = (ip) => {
      const s = hiddenSet();
      if (ip) s.add(String(ip));
      try { localStorage.setItem(HIDDEN_KEY(), JSON.stringify([...s])); } catch { /* blocked */ }
    };

    function openDiscover() {
      const first = itemsOnBoard().map((x) => deviceFor(x)).find((d) => d && d.ip);
      discRange = first ? `${String(first.ip).split('.').slice(0, 3).join('.')}.0/24` : '192.168.1.0/24';
      discHosts = [];
      drawDiscover();
      openWindow('discover');
    }

    function drawDiscover() {
      const body = discoverWin.querySelector('.nc-win-body');
      const rangeIn = el('input', { type: 'text', class: 'nc-chk-in', value: discRange, spellcheck: 'false', 'aria-label': 'Private range' });
      discNote = el('p', { class: 'nc-sub-note' }, 'The probe runs nmap on its computer, and only on a private range. An approved device takes its facts from the sweep.');
      discOut = el('div', { class: 'nc-disc-list' });
      const run = el('button', { type: 'button', class: 'nc-chk-all', onclick: async () => {
        const range = rangeIn.value.trim();
        if (!isPrivateRange(range)) { discNote.textContent = 'Write a private IPv4 range, for example 192.168.43.0/24.'; return; }
        discRange = range;
        discNote.textContent = `Sweeping ${range} with nmap. This can take a minute…`;
        try {
          const j = await probeCall(`/sweep?range=${encodeURIComponent(range)}`, 130000);
          if (!j || j.ok === false) {
            discNote.textContent = j && j.error === 'nmap is not installed on this computer'
              ? 'nmap is not on the probe computer. Install nmap there, then try again.'
              : `The sweep failed: ${(j && j.error) || 'no answer'}`;
            return;
          }
          const known = new Set(itemsOnBoard().filter((x) => x.device).map((x) => x.device));
          const hidden = hiddenSet();
          const all = Array.isArray(j.hosts) ? j.hosts : [];
          discHosts = unknownHosts(all, known).filter((h) => !hidden.has(h.ip));
          drawDiscover();
          discNote.textContent = `${all.length} host${all.length === 1 ? '' : 's'} answered. ${discHosts.length} need a look.`;
        } catch (e) {
          discNote.textContent = `No answer from the probe (${e.message}). Start it on this computer with: node probe/probe.mjs.`;
        }
      } }, 'Sweep the range');
      const close = el('button', { type: 'button', class: 'nc-tr-show', style: { height: '24px', padding: '0 9px' }, onclick: () => closeWindow('discover') }, 'Close');

      if (!discHosts.length) discOut.append(el('p', { class: 'nc-more' }, 'No unknown device on show. Run a sweep, or approve the ones you want.'));
      let n = itemsOnBoard().filter((x) => x.type === 'box').length;
      for (const h of discHosts) {
        const key = h.mac ? `mac:${String(h.mac).toLowerCase().replace(/[^0-9a-f]/g, '')}` : `ip:${h.ip}`;
        const ports = portList(h);
        const approve = el('button', { type: 'button', class: 'nc-tr-show', style: { height: '22px', padding: '0 7px' },
          onclick: () => {
            const facts = { ip: h.ip, mac: h.mac || '', vendor: h.vendor || '', host: h.hostname || '', ports,
              alive: true, last: Date.now() };
            try {
              CraftBoard.run('add', { type: 'box', shape: 'process',
                x: 80 + (n % 6) * 180, y: 80 + Math.floor(n / 6) * 116, w: 160, h: 100,
                label: candidateTitle(h), device: key, facts });
            } catch (e) { discNote.textContent = `The board did not take the tile: ${e.message}`; return; }
            n += 1;
            discHosts = discHosts.filter((x) => x !== h);
            say(`${candidateTitle(h)} is on the map. Review its facts on the tile.`);
            drawDiscover();
          } }, 'Approve');
        const hide = el('button', { type: 'button', class: 'nc-tr-show', style: { height: '22px', padding: '0 7px' },
          onclick: () => { hideHost(h.ip); discHosts = discHosts.filter((x) => x !== h); drawDiscover(); } }, 'Hide');
        discOut.append(el('div', { class: 'nc-disc-row' },
          el('span', { class: 'nc-disc-ip' }, h.ip || 'no address'),
          el('span', { class: 'nc-disc-meta' }, `${candidateTitle(h)}${h.mac ? ` · ${h.mac}` : ''}${h.vendor ? ` · ${h.vendor}` : ''}${ports.length ? ` · ports ${ports.join(' ')}` : ''}`),
          approve, hide));
      }

      body.replaceChildren(
        el('p', { class: 'nc-more' }, 'A sweep finds devices that are not on this board. Approve one to add its tile, or hide it so the next sweep leaves it alone. Only a private range is allowed.'),
        el('div', { class: 'nc-disc-head' }, rangeIn, run, close),
        discNote, discOut);
    }

    // ------------------------------------------------------------------ view
    // A still picture of the board, the status counts, a row for every tile
    // with where it sits and which marks it carries, and the choices that only
    // change the look. Nothing here writes to the board.
    let viewPng = null;
    let viewBusy = false;

    function refreshViewSoon() {
      if (!viewWin || viewWin.hidden) return;
      drawView();
      setTimeout(() => { takeViewShot(); }, 260);
    }

    function openView() {
      if (!viewWin) viewWin = makeWindow('view', 'View', el('div', {}));
      drawView();
      openWindow('view');
      takeViewShot();
    }

    async function takeViewShot() {
      const slot = viewWin && viewWin.querySelector('.nc-view-shot');
      if (!slot || viewBusy) return;
      viewBusy = true;
      slot.replaceChildren(el('p', { class: 'nc-view-wait' }, 'Making the picture…'));
      try {
        const png = await CraftBoard.run('export');
        viewPng = png;
        const now = viewWin.querySelector('.nc-view-shot');
        if (now) {
          const img = el('img', { class: 'nc-view-img', src: png.dataUrl,
            alt: 'A still picture of the board: the tiles, their names, links and status colours' });
          img.addEventListener('load', () => {
            const cap = viewWin.querySelector('.nc-view-cap');
            if (cap) cap.textContent = `${img.naturalWidth} × ${img.naturalHeight} px. Open the picture to read every word at full size.`;
          }, { once: true });
          now.replaceChildren(img);
        }
      } catch {
        viewPng = null;
        const now = viewWin.querySelector('.nc-view-shot');
        if (now) now.replaceChildren(el('p', { class: 'nc-view-wait' }, 'The board is empty. Add a device, then take the picture again.'));
      } finally { viewBusy = false; }
    }

    function badgeWords(it) {
      const list = badgesOf(it) || [];
      if (!list.length) return '';
      return list.slice(0, 5).map((b) => `${b.kind === 'text' ? 'words' : (b.kind || 'mark')}${b.at ? ` at ${b.at}` : ''}`).join(' · ');
    }

    function drawView() {
      if (!viewWin) return;
      const body = viewWin.querySelector('.nc-win-body');
      const tiles = itemsOnBoard().filter((it) => it.type === 'box')
        .sort((a, b) => ((Number(a.y) || 0) - (Number(b.y) || 0)) || ((Number(a.x) || 0) - (Number(b.x) || 0)));
      const counts = { up: 0, failing: 0, down: 0, maintenance: 0 };
      for (const it of tiles) {
        const d = deviceFor(it);
        if (!d) continue;
        const st = it.maint ? 'maintenance' : !d.alive ? 'down' : (d.status && d.status.ok === false ? 'failing' : 'up');
        counts[st] = (counts[st] || 0) + 1;
      }
      const shot = el('div', { class: 'nc-view-shot' }, el('p', { class: 'nc-view-wait' }, 'The picture comes next.'));
      const legend = el('div', { class: 'nc-view-legend' }, ...[['up', 'Up'], ['failing', 'Failing'], ['down', 'Down'], ['maint', 'Maint']]
        .map(([k, label]) => el('span', { class: `nc-view-count vc-${k}` }, el('i', {}), `${counts[k === 'maint' ? 'maintenance' : k]} ${label}`)));
      const again = el('button', { type: 'button', class: 'nc-chk-all', onclick: () => takeViewShot() }, 'Take it again');
      const openBtn = el('button', { type: 'button', class: 'nc-tr-show',
        onclick: async () => {
          if (!viewPng) { say('No picture yet. Press Take it again.', true); return; }
          try {
            const blob = await (await fetch(viewPng.dataUrl)).blob();
            const url = URL.createObjectURL(blob);
            window.open(url, '_blank', 'noopener');
            setTimeout(() => URL.revokeObjectURL(url), 60000);
          } catch { say('The browser did not open the picture.', true); }
        } }, 'Open the picture');
      const saveBtn = el('button', { type: 'button', class: 'nc-tr-show',
        onclick: () => {
          if (!viewPng) { say('No picture yet. Press Take it again.', true); return; }
          const a = document.createElement('a');
          a.href = viewPng.dataUrl;
          a.download = viewPng.name || 'netcraft-board.png';
          a.click();
          say('The picture is saved as a PNG file.');
        } }, 'Save the picture');
      const rows = tiles.map((it) => {
        const d = deviceFor(it);
        const st = it.container ? 'container' : it.maint ? 'maintenance' : !d ? 'no device'
          : !d.alive ? 'down' : (d.status && d.status.ok === false ? 'failing' : 'up');
        const pos = `${Math.round(Number(it.x) || 0)}, ${Math.round(Number(it.y) || 0)}`;
        const tone = it.container ? 'zone' : !d ? 'none' : it.maint ? 'maint'
          : !d.alive ? 'down' : (d.status && d.status.ok === false ? 'failing' : 'up');
        return el('div', { class: 'nc-view-row' },
          el('i', { class: `nc-view-pip vc-${tone}`, title: tone === 'up' ? 'Answers now' : tone }),
          el('b', {}, nameOf(d || {}) || it.label || 'Tile'),
          el('span', { class: 'n' }, `${st} · at ${pos}`),
          el('em', {}, badgeWords(it) || 'no marks'));
      });
      const fillHere = el('select', { class: 'nc-chk-in', 'aria-label': 'Colour the tiles by' },
        ...FILL_MODES.map(([k, label]) => el('option', { value: k, selected: fillBy() === k }, label)));
      fillHere.addEventListener('change', () => setFillMode(fillHere.value));
      const platesHere = el('input', { type: 'checkbox', checked: platesOn, onchange: (e) => setPlates(e.target.checked) });
      const place = ({ inside: 'inside the tile', box: 'on the box', above: 'above the tile', below: 'below the tile' })[display.label] || display.label;
      body.replaceChildren(
        el('p', { class: 'nc-more' }, 'A still picture of the board. It shows each tile where it is, the words and marks it carries, and its status colour. It does not move.'),
        shot,
        el('p', { class: 'nc-view-cap' }, 'The picture comes next.'),
        el('div', { class: 'nc-row nc-view-acts' }, again, openBtn, saveBtn),
        legend,
        el('h5', {}, 'Display'),
        el('div', { class: 'nc-view-disp' },
          el('label', {}, el('span', {}, 'Fill by'), fillHere),
          el('label', {}, el('span', {}, 'Title plates'), platesHere),
          el('p', { class: 'nc-view-facts' }, `Words ${place} · fields: ${(display.fields || []).join(', ') || 'none'} · text: ${display.tpl || 'the default'}`)),
        el('h5', {}, `Tiles and their marks (${tiles.length})`),
        tiles.length ? el('div', { class: 'nc-view-list' }, ...rows) : el('p', { class: 'nc-more' }, 'No tile on the board.'),
        el('p', { class: 'nc-more' }, 'Take the picture again after an edit. To change a name, a badge or a size, use Edit → Properties…'));
    }

    const propsWin = makeWindow('properties', 'Properties', factsBox);

    // ------------------------------------------------ right-click on a device
    // A tile carries what the scan found, so a right-click can act on it: open
    // one of its ports, scan more ports, or link it to another system by IP or
    // name. The ports below say what a service is, so the menu can name it.
    const SERVICES = [
      [80, 'http', 'http', 'web'], [443, 'https', 'https', 'web'],
      [8080, 'http-alt', 'http', 'web'], [8000, 'http-alt', 'http', 'web'], [8443, 'https-alt', 'https', 'web'],
      [22, 'ssh', 'ssh', 'tty'], [23, 'telnet', 'telnet', 'tty'],
      [3389, 'rdp', 'rdp', 'desktop'], [5900, 'vnc', 'vnc', 'desktop'],
      [21, 'ftp', 'ftp', 'files'], [445, 'smb', '', 'files'], [139, 'netbios', '', 'files'], [2049, 'nfs', '', 'files'],
      [53, 'dns', '', 'name'], [25, 'smtp', '', 'mail'], [110, 'pop3', '', 'mail'], [143, 'imap', '', 'mail'],
      [587, 'smtp', '', 'mail'], [993, 'imaps', '', 'mail'], [995, 'pop3s', '', 'mail'],
      [3306, 'mysql', '', 'sql'], [5432, 'postgres', '', 'sql'], [1433, 'mssql', '', 'sql'],
      [27017, 'mongo', '', 'sql'], [6379, 'redis', '', 'cache'], [11211, 'memcached', '', 'cache'],
      [9200, 'elastic', 'http', 'search'], [631, 'ipp', 'http', 'print'], [9100, 'jetdirect', '', 'print'],
      [554, 'rtsp', 'rtsp', 'camera'], [123, 'ntp', '', 'time'], [161, 'snmp', '', 'net'],
      [389, 'ldap', '', 'dir'], [636, 'ldaps', '', 'dir'],
    ];
    const serviceFor = (port) => {
      const p = Number(port);
      const row = SERVICES.find(([x]) => x === p);
      return row
        ? { port: p, name: row[1], scheme: row[2], kind: row[3] }
        : { port: p, name: `port ${p}`, scheme: '', kind: '' };
    };
    // A page, a terminal or a share can open from the browser; a database or a
    // file protocol cannot, so its mark is set and the address is copied.
    const OPENABLE = new Set(['http', 'https', 'ftp', 'ssh', 'telnet', 'rdp', 'vnc', 'rtsp']);
    const urlFor = (ip, port, svc) => {
      const scheme = svc.scheme || 'http';
      const host = String(ip).includes(':') ? `[${ip}]` : ip;
      return `${scheme}://${host}:${port}/`;
    };

    function copyText(text) {
      if (!text) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(String(text))
          .then(() => say(`Copied ${text}.`))
          .catch(() => say(`Could not copy. It is ${text}.`, true));
      } else say(String(text));
    }

    // One port on one tile: a mark says what the device serves, and the page or
    // the terminal opens when the browser can hand it over.
    function openService(it, d, port) {
      const svc = serviceFor(port);
      const ip = String(d.ip || '');
      const mark = {
        kind: 'text', text: `${svc.name} ${port}`, shape: 'rounded', at: 'outside-top-left',
        size: 21, tone: '', ink: '#2f4a3a', status: false, svc: true,
      };
      const badges = badgesOf(it).map((b) => ({ ...b }));
      const at = badges.findIndex((b) => b.svc);
      if (at >= 0) badges[at] = { ...badges[at], ...mark }; else badges.push(mark);
      try {
        CraftBoard.run('update', { id: it.id, badges: orderBadges(badges), service: svc.name, servicePort: port });
      } catch {
        return say('That device tile is gone.', true);
      }
      if (ip && OPENABLE.has(svc.scheme)) {
        window.open(urlFor(ip, port, svc), '_blank', 'noopener');
        say(`${nameOf(d)}: opening ${svc.name} on port ${port}. A mark on the tile says so.`);
      } else if (ip) {
        copyText(`${ip}:${port}`);
        say(`${nameOf(d)} serves ${svc.name} on port ${port}. The address is copied; no page opens for it.`);
      } else {
        say(`${nameOf(d)} has no address, so only the mark is set.`);
      }
      scheduleRefreshUi();
    }

    function pickPort(it, d) {
      const rows = SERVICES.map(([port, name]) => ({ port, label: `${port} · ${name}` }));
      openPicker('Open which port?', rows, (row) => openService(it, d, row.port));
    }

    // ------------------------------------------------------- scan one device
    // A right-click on a tile can scan that address alone. The person picks what
    // to try: the common ports, a range, one port, or the ports open now.
    const scanAsk = el('div', { id: 'nc-scanask', hidden: true, 'aria-label': 'Scan a device' });
    document.body.append(scanAsk);

    function closeScanAsk() { scanAsk.hidden = true; }

    // ------------------------------------------------------- the hover panel
    // The facts of a device without a press. It follows the pointer over a
    // tile and goes away on any press, so it never blocks the card.
    const hoverBox = el('aside', { id: 'nc-hover', hidden: true, 'aria-label': 'Device facts' });
    document.body.append(hoverBox);
    let hoverId = '';
    let hoverTimer = 0;
    let hoverPin = false;      // the card stays where it is
    let hoverPinnedId = '';    // the tile the pinned card belongs to

    function releaseHover() {
      hoverPin = false;
      hoverPinnedId = '';
      hoverBox.classList.remove('pinned');
      hoverBox.hidden = true;
    }

    function hideHover() {
      clearTimeout(hoverTimer);
      hoverTimer = 0;
      if (hoverPin) return;   // a pinned card stays until it is closed
      if (!portMenu.hidden) return; // the port menu needs the card under it
      hoverBox.hidden = true;
      hoverId = '';   // the same tile shows the card again on the next move
    }

    // The port menu: a hold on a port offers open, copy and scan.
    const portMenu = el('div', { id: 'nc-port-menu', role: 'menu', hidden: true, 'aria-label': 'Port actions' });
    document.body.append(portMenu);
    let portHeld = false;   // a hold opened the menu, so the click is not a press

    function closePortMenu() {
      portMenu.hidden = true;
    }

    function openPortMenu(d, p, svc, canOpen, btn) {
      const item = (text, ico, job, off, why) => {
        const b = el('button', {
          type: 'button', role: 'menuitem',
          title: why || text,
          onclick: (ev) => { ev.stopPropagation(); closePortMenu(); job(); },
        }, el('span', { class: 'pm-ico' }, ico), text);
        if (off) b.disabled = true;
        return b;
      };
      const portal = portalOf(d);
      portMenu.replaceChildren(
        el('div', { class: 'pm-head' }, `${d.ip}:${p}`),
        ...(portal ? [item(`Open portal: ${portalLabel(portal.url)}`, '🌐', () => window.open(portal.url, '_blank', 'noopener'))] : []),
        item('Open in a new tab', '↗', () => window.open(urlFor(d.ip, p, svc), '_blank', 'noopener'),
          !canOpen, 'This service cannot open in a browser'),
        item(`Copy address: ${d.ip}:${p}`, '⧉', () => {
          copyText(`${d.ip}:${p}`);
          btn.classList.add('copied');
          btn.textContent = 'copied';
          setTimeout(() => { btn.textContent = String(p); btn.classList.remove('copied'); }, 900);
        }),
        item('Scan this port', '◎', () => runScan(d.ip, [p])));
      const r = btn.getBoundingClientRect();
      const w = 212;
      const h = portMenu.offsetHeight || 120;
      portMenu.style.left = `${Math.round(Math.min(window.innerWidth - w - 10, Math.max(8, r.left)))}px`;
      portMenu.style.top = `${Math.round(Math.min(window.innerHeight - h - 10, Math.max(8, r.bottom + 4)))}px`;
      portMenu.hidden = false;
      // The click that ends the hold must not also run the short press. A
      // later press works again.
      setTimeout(() => { portHeld = false; }, 600);
    }

    document.addEventListener('pointerdown', (e) => {
      if (portMenu.hidden) return;
      if (e.target instanceof Element && e.target.closest('#nc-port-menu')) return;
      closePortMenu();
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !portMenu.hidden) {
        e.stopPropagation();
        closePortMenu();
      }
    }, true);

    // A pinned card keeps its place; the tile can leave the board under it.
    function keepHoverPin() {
      if (!hoverPin || !hoverPinnedId) return;
      if (!document.querySelector(`.box[data-id="${hoverPinnedId}"]`)) releaseHover();
    }

    function drawHover(it, d, x, y) {
      const ports = (d.ports || []).map(Number).filter(Boolean);
      const rows = [
        ['Address', d.ip || '—'],
        d.host ? ['Host name', d.host] : null,
        d.mac ? ['MAC', d.mac] : null,
        vendorOf(d) ? ['Maker', vendorOf(d)] : null,
        ['State', tileState(it, d) === 'maint' ? 'maintenance' : tileState(it, d)],
        it.service ? ['Service', `${it.service}${it.servicePort ? ` · ${it.servicePort}` : ''}`] : null,
        d.last ? ['Last seen', ago(d.last)] : null,
      ].filter(Boolean);
      const pin = el('button', {
        type: 'button',
        class: `h-btn${hoverPin ? ' on' : ''}`,
        title: hoverPin ? 'The card stays open. Press to let it follow again.' : 'Keep this card open',
        'aria-pressed': String(hoverPin),
        onclick: (ev) => {
          ev.stopPropagation();
          if (hoverPin) {
            hoverPin = false;
            hoverPinnedId = '';
            hoverBox.classList.remove('pinned');
          } else {
            hoverPin = true;
            hoverPinnedId = hoverId;
            hoverBox.classList.add('pinned');
          }
          drawHover(it, d, x, y);
        },
      }, '⊙');
      const close = el('button', {
        type: 'button', class: 'h-btn', title: 'Close',
        onclick: (ev) => { ev.stopPropagation(); releaseHover(); },
      }, '×');
      // A port is a press: a page opens, or the address is copied. A service
      // that cannot open in a browser only copies.
      const portBtn = (p) => {
        const svc = serviceFor(p);
        const canOpen = OPENABLE.has(svc.name) || (svc.scheme && OPENABLE.has(svc.scheme));
        const url = urlFor(d.ip, p, svc);
        const btn = el('button', {
          type: 'button',
          class: 'h-port',
          title: `${canOpen ? `Open ${url} in a new tab. ` : `Copy ${d.ip}:${p}. `}Hold for more.`,
          onclick: (ev) => {
            ev.stopPropagation();
            if (portHeld) { portHeld = false; return; }
            if (canOpen) { window.open(url, '_blank', 'noopener'); return; }
            copyText(`${d.ip}:${p}`);
            btn.classList.add('copied');
            btn.textContent = 'copied';
            setTimeout(() => { btn.textContent = String(p); btn.classList.remove('copied'); }, 900);
          },
        }, String(p));
        // A hold of 500 ms (or a right-click) offers the three jobs.
        let hold = 0;
        const startHold = (ev) => {
          if (ev.button && ev.button !== 0) return;
          clearTimeout(hold);
          hold = setTimeout(() => {
            portHeld = true;
            openPortMenu(d, p, svc, canOpen, btn);
          }, 500);
        };
        const stopHold = () => clearTimeout(hold);
        btn.addEventListener('pointerdown', startHold);
        btn.addEventListener('pointerup', stopHold);
        btn.addEventListener('pointerleave', stopHold);
        btn.addEventListener('pointercancel', stopHold);
        btn.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          clearTimeout(hold);
          openPortMenu(d, p, svc, canOpen, btn);
        });
        return btn;
      };
      const portBlock = el('div', { class: 'r' },
        el('span', {}, 'Open'),
        el('div', { class: 'h-ports' },
          ...(ports.length
            ? [
              ...ports.slice(0, 6).map(portBtn),
              ports.length > 6
                ? el('button', {
                  type: 'button', class: 'h-port',
                  title: `Open the card for all ${ports.length} ports`,
                  onclick: (ev) => { ev.stopPropagation(); openDevice(it.id); },
                }, `+${ports.length - 6}`)
                : null,
            ]
            : [el('span', { class: 'h-none' }, 'none')])));
      hoverBox.replaceChildren(
        el('div', { class: 'h-head' }, el('b', {}, it.title || nameOf(d)), pin, close),
        ...rows.map(([k, v]) => el('div', { class: 'r' }, el('span', {}, k), el('span', {}, String(v)))),
        portBlock,
        el('span', { class: 'hint' }, hoverPin ? 'Pinned. Press × to close.' : 'Double-press for the card'));
      if (!hoverPin) {
        const w = 236;
        const h = hoverBox.offsetHeight || 150;
        hoverBox.style.left = `${Math.round(Math.min(window.innerWidth - w - 10, Math.max(8, x + 16)))}px`;
        hoverBox.style.top = `${Math.round(Math.min(window.innerHeight - h - 10, Math.max(8, y + 16)))}px`;
      }
      hoverBox.hidden = false;
    }

    // The wires and the title plate are drawn over the tile, so the first
    // element under the pointer is often not the tile. Every element under the
    // point is tested, and the tile that holds one of them wins. A window over
    // the point stops the search, so no tile counts behind it.
    const WINDOWS = '.nc-win, #nc-dev, #nc-pick, #nc-status, #nc-fan, #nc-scanask, #nc-scanres, #nc-blib, #nc-hosts, #nc-iconboard, #nc-host-tip, header, nav, #nc-panel';
    const tileAt = (x, y) => {
      for (const n of document.elementsFromPoint(x, y)) {
        if (n.closest(WINDOWS)) return null;
        const b = n.closest('.box[data-id]');
        if (b) return b;
      }
      return null;
    };

    document.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (!portMenu.hidden) return;   // a menu is open: do not hunt for tiles
      if (hoverPin) {
        keepHoverPin();
        return;
      }
      const x = e.clientX;
      const y = e.clientY;
      // On the card itself: keep it open, so the pin can be pressed.
      if (!hoverBox.hidden) {
        const r = hoverBox.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return;
      }
      // The tile under the point is checked every time: the view can move under
      // a still pointer, and then the old tile is no longer the right one.
      const boxEl = tileAt(x, y);
      if (!boxEl) {
        if (hoverId) { hoverId = ''; hideHover(); }
        return;
      }
      const id = boxEl.dataset.id;
      if (id === hoverId) return;
      hideHover();
      hoverId = id;
      const it = itemsOnBoard().find((x) => x.id === id);
      const d = it && deviceFor(it);
      if (!it || !d) return;
      // The card is the only hover detail on a tile. Take away any browser
      // tooltip the tile or its parts still carry, so the two never show together.
      if (boxEl.hasAttribute('title')) boxEl.removeAttribute('title');
      for (const n of boxEl.querySelectorAll('[title]')) n.removeAttribute('title');
      hoverTimer = setTimeout(() => { if (hoverId === id) drawHover(it, d, x, y); }, 300);
    }, true);
    // A press on the card itself is not a press on the map.
    document.addEventListener('pointerdown', (e) => {
      if (e.target instanceof Element && e.target.closest('#nc-hover')) return;
      hideHover();
    }, true);
    document.addEventListener('scroll', hideHover, true);
    document.addEventListener('wheel', hideHover, { capture: true, passive: true });
    window.addEventListener('blur', hideHover);

    // ------------------------------------------------- the keyboard on the map
    // Every device tile takes a stop on the Tab key. Enter opens its card and
    // Escape puts the card and the hover panel away.
    function deviceTiles() {
      return itemsOnBoard().filter((x) => x.type === 'box' && x.device);
    }

    // ------------------------------------------------------ the overall map
    // A card on a layout board stands for another board. It carries the id of
    // that board, not a copy of its objects. The status is read from the other
    // board's tiles, so a device lives in one place only.
    let boardSums = new Map();
    let boardItems = new Map();
    let boardSumsAt = 0;
    const boardToneColor = { up: '#4f9d6b', down: '#c0504d', maint: '#b8862f', card: '#7f8f85', plain: '#b9b3a6' };

    function allBoards() {
      try { return CraftBoard.run('boards') || []; } catch { return []; }
    }
    function boardItemsFor(id) {
      try { return CraftBoard.run('items', { board: id }) || []; } catch { return []; }
    }
    // The time of the newest pulse on a board, or 0. The log is small and it
    // already lives in this browser, so a card can show it.
    function pulseAtOf(id) {
      try {
        const list = JSON.parse(localStorage.getItem(`netcraft.pulses.${id}`) || '[]');
        return Math.max(0, ...(Array.isArray(list) ? list.map((e) => Number(e && e.at) || 0) : []));
      } catch { return 0; }
    }
    // The status of every board, at most once in 2.5 s. A paint can come from a
    // drag; a drag does not ask every board again.
    function refreshBoardSums(force = false) {
      const now = Date.now();
      if (!force && now - boardSumsAt < 2500) return;
      boardSumsAt = now;
      const nextSums = new Map();
      const nextItems = new Map();
      for (const b of allBoards()) {
        const items = boardItemsFor(b.id);
        nextItems.set(b.id, items);
        nextSums.set(b.id, summarizeBoard({ ...b, items }, { pulseAt: pulseAtOf(b.id) }));
      }
      boardSums = nextSums;
      boardItems = nextItems;
      drawMapsLine();
    }

    // The inside of a board card: a tone, the count of devices, a small map of
    // the other board, and the one thing to look at. The words come from
    // layout.js, so the card, the window and the picture agree.
    function drawBoardCard(boxEl, it) {
      const s = boardSums.get(it.boardRef) || null;
      let card = boxEl.querySelector(':scope > .nc-bcard');
      if (!card) {
        card = el('div', { class: 'nc-bcard', 'aria-hidden': 'true' });
        boxEl.append(card);
        boxEl.dataset.bcard = '1';
      }
      const tone = s ? s.tone : 'bad';
      boxEl.dataset.cardboard = it.boardRef;
      boxEl.dataset.nctone = tone;
      boxEl.dataset.ncgaps = String(s ? s.gaps : 0);
      const when = s ? timeWords(s) : '';
      const sig = `${it.boardRef}|${tone}|${boardSumsAt}|${when}|${s ? `${s.devices}|${s.objects}|${s.noLink}|${s.needsRisk}|${s.links}` : 'gone'}`;
      if (card.dataset.sig === sig) return;
      card.dataset.sig = sig;
      const items = boardItems.get(it.boardRef) || [];
      const map = miniMap(items, { w: 320, h: 112, pad: 4 });
      const lines = map.lines.map((l) => `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="${l.tone === 'down' ? '#d8a2a0' : '#d6d1c4'}" stroke-width="1.2"/>`).join('');
      const rects = map.boxes.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="1.5" fill="${boardToneColor[r.tone] || boardToneColor.plain}" opacity="${r.tone === 'plain' || r.tone === 'card' ? 0.55 : 0.9}"/>`).join('');
      card.innerHTML = `
        <div class="nc-btop"><i class="nc-btone" data-tone="${tone}"></i><b>${s ? countWords(s) : 'Board is gone'}</b>${when ? `<span class="nc-btime">${when}</span>` : ''}</div>
        ${map.empty ? '<p class="nc-bempty">No object on this board yet.</p>'
          : `<svg class="nc-bmini" viewBox="0 0 320 112" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${lines}${rects}</svg>`}
        <div class="nc-bfoot"><span class="nc-bwarn" data-tone="${tone}">${s ? problemWords(s) : 'Remove the card, or restore the board'}</span><span class="nc-bhint">Press twice to open</span></div>`;
    }

    // The line in the panel. It shows only when some board carries cards, so a
    // single-board map stays quiet.
    // A board switch does not send a change event. A slow tick keeps the cards
    // and the pips right after a switch, a reload or a change on another board.
    setTimeout(markTiles, 900);
    setInterval(markTiles, 1500);

    function drawMapsLine() {
      if (!mapsLine) return;
      const master = overallBoardId();
      const list = [...boardSums.values()];
      if (!master) { mapsLine.hidden = true; return; }
      const tired = list.filter((s) => s.tone !== 'ok').length;
      mapsLine.hidden = false;
      mapsLine.dataset.tone = worstTone(list);
      mapsLine.textContent = `Master: ${list.length} board${list.length === 1 ? '' : 's'} · ${tired
        ? `${tired} need${tired === 1 ? 's' : ''} a look` : 'all clear'}`;
    }

    function markTiles() {
      refreshBoardSums();
      const dev = new Set(deviceTiles().map((x) => x.id));
      let items = [];
      let scale = 1;
      try { items = CraftBoard.run('items') || []; scale = Math.max(0.15, Number(CraftBoard.run('view').scale) || 1); } catch { /* not ready */ }
      const byId = new Map(items.map((x) => [x.id, x]));
      // The pip keeps a 7 px size on the screen, also when the map is small.
      const pipSize = 7 / scale;
      const pipAt = 5 / scale;
      for (const b of document.querySelectorAll('.box[data-id]')) {
        if (dev.has(b.dataset.id)) {
          if (b.tabIndex !== 0) b.tabIndex = 0;
        } else if (b.tabIndex === 0) b.tabIndex = -1;
        // A green pip beats on a device that answers, and gives a short ack
        // each time a poll or a pulse brings data. A still tile has no pip.
        const it = byId.get(b.dataset.id);
        if (isBoardCard(it)) {
          if (b.tabIndex === 0) b.tabIndex = -1;
          const oldPip = b.querySelector(':scope > .nc-pip');
          if (oldPip) oldPip.remove();
          drawBoardCard(b, it);
          continue;
        }
        const d = it && dev.has(b.dataset.id) ? deviceFor(it) : null;
        const live = Boolean(pulseOn && d && d.alive && !it.maint);
        let pip = b.querySelector(':scope > .nc-pip');
        if (live) {
          if (!pip) {
            pip = el('i', { class: 'nc-pip', 'aria-hidden': 'true' });
            pip.addEventListener('animationend', () => pip.classList.remove('ack'));
            b.append(pip);
          }
          pip.style.width = `${pipSize}px`;
          pip.style.height = `${pipSize}px`;
          pip.style.top = `${pipAt}px`;
          pip.style.left = `${pipAt}px`;
        } else if (pip) pip.remove();
      }
      // The ack is for new data, not for every paint. A selection or a pan
      // keeps the same signature and leaves the pips alone.
      const sig = [...dev].map((id) => {
        const it = byId.get(id);
        return `${id}:${it && it.device ? it.device.last || '' : ''}:${it && it.device && it.device.alive ? 1 : 0}`;
      }).join('|');
      if (sig !== lastPipSig) {
        lastPipSig = sig;
        requestAnimationFrame(ackPips);
      }
    }

    function ackPips() {
      for (const p of document.querySelectorAll('.nc-pip')) {
        p.classList.remove('ack');
        void p.offsetWidth;
        p.classList.add('ack');
      }
    }

    document.addEventListener('focusin', (e) => {
      const b = e.target instanceof Element ? e.target.closest('.box[data-id]') : null;
      if (b && b.tabIndex === 0) b.classList.add('nc-kb');
    });
    document.addEventListener('focusout', (e) => {
      const b = e.target instanceof Element ? e.target.closest('.box[data-id]') : null;
      if (b) b.classList.remove('nc-kb');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!devCard.hidden) { closeDevice(); return; }
        if (!hoverBox.hidden) { releaseHover(); return; }
        return;
      }
      if (e.key !== 'Enter') return;
      const b = e.target instanceof Element ? e.target.closest('.box[data-id]') : null;
      if (!b) return;
      const it = itemsOnBoard().find((x) => x.id === b.dataset.id);
      if (!it || !deviceFor(it)) return;
      e.preventDefault();
      e.stopPropagation();
      openDevice(b.dataset.id);
    }, true);

    // Ctrl-press (or Cmd-press) a window tag to copy its id. A bug report then
    // names the exact window.
    document.addEventListener('click', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const tag = e.target instanceof Element ? e.target.closest('.nc-dbg') : null;
      if (!tag) return;
      e.preventDefault();
      e.stopPropagation();
      if (!tag.dataset.was) tag.dataset.was = tag.textContent;
      copyText(tag.textContent);
      tag.textContent = 'copied';
      setTimeout(() => { tag.textContent = tag.dataset.was; }, 900);
    }, true);

    async function runScan(ip, ports) {
      const was = deviceByIp(ip);
      const before = Array.isArray(was && was.ports) ? was.ports.slice(0, 64) : [];
      say(`Asking PluginsCraft to scan ${ip}…`);
      try {
        await callApi({ do: 'scan.start', ranges: [{ from: ip, to: '' }], ports });
        say(`Scan started on ${ip} · ${ports.length} port${ports.length === 1 ? '' : 's'}. The result opens here as the server answers.`);
        showScanRes(ip, ports, before);
        clearTimeout(timer);
        timer = setTimeout(() => { refresh(false).catch(() => {}); }, 2000);
        // A port scan takes a few seconds, so look again later as well.
        setTimeout(() => { refresh(false).catch(() => {}); }, 7000);
        setTimeout(() => { refresh(false).catch(() => {}); }, 14000);
        setTimeout(() => { refresh(false).catch(() => {}); }, 24000);
        setTimeout(() => { refresh(false).catch(() => {}); }, 40000);
      } catch (e) {
        say(e.login ? 'A scan needs a PluginsCraft sign-in (owner or admin).'
          : `Could not start the scan: ${e.message}`, true);
      }
    }

    // The last choice in the scan box, so a second scan is one press. It stays
    // in this browser; the address comes from the device each time.
    const SCANASK_KEY = 'netcraft.scanAsk';
    const readScanAsk = () => {
      const pick = (v, was) => Math.max(1, Math.min(65535, Math.round(Number(v) || was)));
      try {
        const j = JSON.parse(localStorage.getItem(SCANASK_KEY) || 'null') || {};
        return {
          mode: ['all', 'range', 'one', 'open'].includes(j.mode) ? j.mode : 'all',
          from: pick(j.from, 1), to: pick(j.to, 1024), one: pick(j.one, 80),
        };
      } catch { return { mode: 'all', from: 1, to: 1024, one: 80 }; }
    };
    const saveScanAsk = (v) => {
      try { localStorage.setItem(SCANASK_KEY, JSON.stringify(v)); } catch { /* blocked */ }
    };

    function askScan(it, d) {
      const ip = String((d && d.ip) || '');
      if (!ip) return say('That device has no address to scan.', true);
      const common = [...new Set(SERVICES.map(([p]) => p))];
      // The scan can report the ports as words, so they become numbers here.
      const openNow = (Array.isArray(d.ports) ? d.ports : [])
        .map(Number).filter((p) => p >= 1 && p <= 65535).slice(0, 64);
      const last = readScanAsk();
      let mode = last.mode;
      const rangeFrom = el('input', { type: 'number', min: '1', max: '65535', value: String(last.from), 'aria-label': 'First port' });
      const rangeTo = el('input', { type: 'number', min: '1', max: '65535', value: String(last.to), 'aria-label': 'Last port' });
      const onePort = el('input', { type: 'number', min: '1', max: '65535', value: String(last.one), 'aria-label': 'Port' });
      const count = el('span', { class: 'nc-scan-count' });
      const rangeRow = el('div', { class: 'nc-scan-row', hidden: true }, el('span', {}, 'From'), rangeFrom, el('span', {}, 'To'), rangeTo);
      const oneRow = el('div', { class: 'nc-scan-row', hidden: true }, el('span', {}, 'Port'), onePort);
      const portsFor = () => {
        if (mode === 'range') {
          const a = Math.max(1, Math.min(65535, Math.round(Number(rangeFrom.value) || 1)));
          const b = Math.max(a, Math.min(65535, Math.round(Number(rangeTo.value) || a)));
          const out = [];
          for (let p = a; p <= b && out.length < 1024; p += 1) out.push(p);
          return out;
        }
        if (mode === 'one') return [Math.max(1, Math.min(65535, Math.round(Number(onePort.value) || 80)))];
        if (mode === 'open') return openNow.length ? openNow : common;
        return common;
      };
      const syncAsk = () => {
        rangeRow.hidden = mode !== 'range';
        oneRow.hidden = mode !== 'one';
        const n = portsFor().length;
        count.textContent = `${n} port${n === 1 ? '' : 's'}`;
      };
      const keep = () => saveScanAsk({ mode, from: rangeFrom.value, to: rangeTo.value, one: onePort.value });
      const choice = (id, label, tip) => el('button', { class: 'nc-scan-mode', 'data-mode': id, title: tip,
        onclick: () => {
          mode = id;
          for (const b of scanAsk.querySelectorAll('.nc-scan-mode')) b.classList.toggle('on', b.dataset.mode === id);
          syncAsk();
          keep();
        } }, label);
      scanAsk.title = deviceHint(d, it);
      scanAsk.replaceChildren(
        el('div', { class: 'nc-scan-head' },
          el('b', {}, `Scan ${it.title || nameOf(d)}`),
          el('span', {}, ip),
          dbg('nc-scanask'),
          el('button', { class: 'nc-scan-x', title: 'Close', onclick: closeScanAsk }, '×')),
        el('p', { class: 'nc-scan-sub' }, [d.host && d.host !== nameOf(d) ? `host ${d.host}` : '',
          `${(d.ports || []).length} open`, tileState(it, d) === 'maint' ? 'maintenance' : tileState(it, d)]
          .filter(Boolean).join(' · ')),
        el('p', { class: 'nc-scan-note' }, 'The server scans this address only. A scan needs a PluginsCraft sign-in (owner or admin).'),
        el('div', { class: 'nc-scan-modes' },
          choice('all', 'All', 'The common ports NetCraft knows'),
          choice('range', 'Range', 'A range of ports'),
          choice('one', 'One port', 'One port'),
          choice('open', 'Open now', 'The ports this device has open now')),
        rangeRow, oneRow,
        el('div', { class: 'nc-scan-foot' }, count,
          el('button', { onclick: closeScanAsk }, 'Cancel'),
          el('button', { class: 'main', onclick: () => {
            const ports = portsFor();
            keep();
            closeScanAsk();
            runScan(ip, ports);
          } }, 'Scan')));
      for (const b of scanAsk.querySelectorAll('.nc-scan-mode')) b.classList.toggle('on', b.dataset.mode === mode);
      scanAsk.hidden = false;
      syncAsk();
    }

    // ------------------------------------------------------- the scan result
    // What the scan asked for, and what the device answers now. It stays until a
    // person closes it, so the answer is easy to read and to copy.
    const scanResBox = el('aside', { id: 'nc-scanres', hidden: true, 'aria-label': 'Scan result' });
    document.body.append(scanResBox);
    const scanRes = { ip: '', asked: [], before: [], on: false };

    const portsText = (list) => (list.length ? list.join(' ') : 'none');

    function deviceByIp(ip) {
      if (!data) return null;
      return Object.values(data.devices || {}).find((d) => d && d.ip === ip) || null;
    }

    function drawScanRes() {
      if (!scanRes.on) return;
      const d = deviceByIp(scanRes.ip);
      const now = Array.isArray(d && d.ports) ? d.ports.map(Number).filter((p) => p > 0) : [];
      const before = scanRes.before.map(Number);
      const added = now.filter((p) => !before.includes(p));
      const gone = before.filter((p) => !now.includes(p));
      const live = running();
      const shut = () => { scanRes.on = false; scanResBox.hidden = true; };
      scanResBox.replaceChildren(
        el('header', {}, el('b', {}, live ? 'Scan running' : 'Scan result'),
          dbg('nc-scanres'),
          el('button', { class: 'nc-scan-x', title: 'Close', onclick: shut }, '×')),
        el('div', { class: 'r' }, el('span', {}, 'Address'), el('span', {}, scanRes.ip || '—')),
        el('div', { class: 'r' }, el('span', {}, 'Ports tried'),
          el('span', {}, (() => {
            const asked = scanRes.asked;
            if (!asked.length) return 'none';
            // A run reads as from-to; a list such as the common ports does not.
            const run = asked.length > 1 && asked.every((p, i) => i === 0 || p === asked[i - 1] + 1);
            return `${asked.length} port${asked.length === 1 ? '' : 's'}${run ? ` · ${asked[0]}–${asked[asked.length - 1]}` : ''}`;
          })())),
        el('div', { class: 'r' }, el('span', {}, 'Open before'), el('span', {}, portsText(before))),
        el('div', { class: 'r' }, el('span', {}, 'Open now'), el('span', {}, live ? 'asking…' : portsText(now))),
        el('div', { class: 'r' }, el('span', {}, 'New'), el('span', {}, live ? '—' : portsText(added))),
        el('div', { class: 'r' }, el('span', {}, 'Closed'), el('span', {}, live ? '—' : portsText(gone))),
        el('div', { class: 'foot' },
          el('button', { onclick: () => copyText(`${scanRes.ip} · ports ${portsText(now)}`) }, 'Copy'),
          el('button', { onclick: () => { drawScanRes(); refresh(false).catch(() => {}); } }, 'Look again'),
          el('button', { class: 'main', onclick: shut }, 'Close')),
      );
      scanResBox.hidden = false;
    }

    function showScanRes(ip, asked, before) {
      scanRes.ip = ip;
      scanRes.asked = asked.slice(0, 64).map(Number);
      scanRes.before = (Array.isArray(before) ? before : []).map(Number);
      scanRes.on = true;
      drawScanRes();
    }

    // The scan panel, set for this device: its address, and its open ports.
    function scanForDevice(d) {
      const ip = String(d.ip || '');
      if (!ip) return say('That device has no address to scan.', true);
      const ports = Array.isArray(d.ports) ? d.ports : [];
      scanPref.rows = [{ from: ip, to: '' }];
      drawRows();
      scanPref.text = ports.join(' ');
      portsIn.value = scanPref.text;
      saveScan();
      updateCount();
      scanBox.open = true;
      panel.dataset.min = '0';
      say(`Scan set for ${ip}. Add the ports you want, then press Scan now.`);
    }

    // The other tiles on the map, as "address · name", to link this one to.
    function pickConnect(it, d) {
      const rows = [];
      for (const x of itemsOnBoard()) {
        if (x.type !== 'box' || !x.device || x.id === it.id) continue;
        const o = deviceFor(x);
        if (!o) continue;
        const ports = (o.ports || []).map(Number).filter(Boolean);
        rows.push({
          id: x.id,
          label: `${o.ip || 'no address'} · ${nameOf(o)}`,
          name: nameOf(o),
          st: tileState(x, o),
          ip: o.ip || '',
          sub: [o.host && o.host !== nameOf(o) ? o.host : '',
            ports.length ? `${ports.length} port${ports.length === 1 ? '' : 's'} · ${ports.slice(0, 5).join(' ')}` : 'no open ports']
            .filter(Boolean).join(' · '),
          hint: deviceHint(o, x),
        });
      }
      rows.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
      if (!rows.length) return say('No other device tile is on the map.', true);
      openPicker('Connect to another system', rows, (row) => {
        try {
          CraftBoard.run('connect', { from: it.id, to: row.id, line: 'orthogonal' });
        } catch (err) {
          return say(`Could not connect: ${err.message}`, true);
        }
        say(`Linked ${nameOf(d)} to ${row.label}. Undo takes it back.`);
        scheduleRefreshUi();
      });
    }

    // The whole record of a device, for the hover text of a list row.
    function deviceHint(d, it) {
      return [
        `${nameOf(d)} · ${d.ip || 'no address'}`,
        d.host ? `host ${d.host}` : '',
        d.ptr && d.ptr !== d.host ? `PTR ${d.ptr}` : '',
        d.mac ? `MAC ${d.mac}` : '',
        vendorOf(d) ? `maker ${vendorOf(d)}` : '',
        `open ${(d.ports || []).join(' ') || 'none'}`,
        `state ${tileState(it, d) === 'maint' ? 'maintenance' : tileState(it, d)}`,
        it && it.service ? `service ${it.service}${it.servicePort ? ` on ${it.servicePort}` : ''}` : '',
        d.last ? `seen ${ago(d.last)}` : '',
      ].filter(Boolean).join('\n');
    }

    // A list with a search box: a long device list needs one.
    let pickerRows = [];
    let pickerOnPick = null;
    const pickerTitle = el('b', {}, 'Choose');
    const pickerSearch = el('input', { type: 'text', placeholder: 'Search by IP or name', 'aria-label': 'Search' });
    const pickerList = el('div', { class: 'nc-pick-list' });
    const picker = el('div', { id: 'nc-pick', hidden: true },
      el('header', {}, pickerTitle, dbg('nc-pick'), el('button', { class: 'x', title: 'Close', onclick: () => closePicker() }, '×')),
      el('div', { class: 'body' }, pickerSearch, pickerList));
    document.body.append(picker);

    function drawPicker() {
      const q = pickerSearch.value.trim().toLowerCase();
      const hits = pickerRows.filter((r) => !q
        || r.label.toLowerCase().includes(q) || String(r.hint || '').toLowerCase().includes(q));
      pickerList.replaceChildren(...(hits.length
        ? hits.slice(0, 60).map((r) => el('button', {
          type: 'button',
          title: r.hint || r.label,
          onclick: () => {
            const done = pickerOnPick;
            closePicker();
            if (done) done(r);
          },
        },
        el('span', { class: 'nc-pick-main' },
          el('span', { class: 'nc-pick-name' }, r.name || r.label),
          r.st ? el('span', { class: `nc-pick-state st-${r.st}` }, r.st === 'maint' ? 'maint' : r.st) : null),
        el('span', { class: 'nc-pick-sub' }, [r.ip, r.sub].filter(Boolean).join(' · '))))
        : [el('p', { class: 'nc-more' }, 'No match.')]));
    }

    function closePicker() {
      picker.hidden = true;
      pickerRows = [];
      pickerOnPick = null;
    }

    function openPicker(title, rows, onPick) {
      pickerTitle.textContent = title;
      pickerRows = rows;
      pickerOnPick = onPick;
      pickerSearch.value = '';
      drawPicker();
      picker.hidden = false;
      pickerSearch.focus();
    }

    pickerSearch.addEventListener('input', drawPicker);
    pickerSearch.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePicker(); });

    // ------------------------------------------------------------ write a name
    // A device tile holds the name and the facts the scan wrote. Writing on it
    // changes the name only: the facts stay the scan's, and come back by
    // themselves. The board asks before it opens its own editor.
    let nameBox = null;

    function closeNameEditor() {
      if (nameBox) { nameBox.remove(); nameBox = null; }
    }

    function setName(it, d, name) {
      const lines = String(it.label || '').split('\n');
      lines[0] = name;
      const patch = {
        id: it.id,
        title: name,
        titlePicked: true,
        label: lines.join('\n'),
        labelOwn: lines.join('\n'),
      };
      try { CraftBoard.run('update', patch); } catch (e) { return say(`Could not name the tile: ${e.message}`, true); }
      say(`Named ${name}. Undo takes it back.`);
      scheduleRefreshUi();
    }

    function openNameEditor(it, d) {
      closeNameEditor();
      const boxEl = document.querySelector(`.box[data-id="${it.id}"]`);
      const label = boxEl && boxEl.querySelector('.box-label');
      if (!label) return;
      const r = label.getBoundingClientRect();
      const input = el('input', { type: 'text', maxlength: 60, value: it.title || nameOf(d), 'aria-label': 'Name on the tile' });
      const hint = el('span', { class: 'nc-name-hint' }, 'Enter saves · Esc cancels');
      nameBox = el('div', { id: 'nc-name-wrap' }, input, hint);
      document.body.append(nameBox);
      const w = Math.max(190, Math.min(320, Math.round(r.width)));
      nameBox.style.width = `${w}px`;
      nameBox.style.left = `${Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 12)))}px`;
      nameBox.style.top = `${Math.round(Math.max(8, Math.min(r.top - 4, window.innerHeight - 70)))}px`;
      input.focus();
      input.select();
      let done = false;
      const finish = (saveIt) => {
        if (done) return;
        done = true;
        const text = input.value.trim();
        closeNameEditor();
        if (saveIt && text && text !== (it.title || nameOf(d))) setName(it, d, text);
      };
      input.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
        else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
      });
      input.addEventListener('blur', () => finish(true));
    }

    // ------------------------------------------------------- write on a badge
    // A text badge is a place to write: click it and the words open in a small
    // box. The badge keeps its size, its shape, its spot and its colour.
    let badgeBox = null;

    function closeBadgeEditor() {
      if (!badgeBox) return;
      const box = badgeBox;
      badgeBox = null;
      // A blur can take the box away first, so the remove is guarded.
      try { box.remove(); } catch { /* already gone */ }
    }

    function saveBadgeText(it, index, text) {
      const badges = (it.badges || []).map((b) => ({ ...b }));
      if (!badges[index]) return;
      badges[index] = { ...badges[index], text };
      try { CraftBoard.run('update', { id: it.id, badges }); } catch (e) {
        return say(`Could not save the badge: ${e.message}`, true);
      }
      say(`The badge says ${text}. Undo takes it back.`);
      scheduleRefreshUi();
    }

    function openBadgeEditor(it, index, span) {
      closeBadgeEditor();
      const badge = (it.badges || [])[index];
      if (!badge) return;
      const r = span.getBoundingClientRect();
      const input = el('input', { type: 'text', maxlength: 60, value: badge.text || span.textContent || '', 'aria-label': 'Badge text' });
      // The words and the name are often the same. These two buttons copy one
      // to the other, so a person does not type twice.
      const acts = el('div', { class: 'nc-badge-acts' },
        el('button', { title: 'Use the name of the object as the badge words', onclick: () => {
          input.value = String(it.label || '').split('\n')[0] || nameOf(deviceFor(it));
          input.focus();
        } }, 'From title'),
        el('button', { title: 'Use the badge words as the name of the object', onclick: () => {
          const words = input.value.trim();
          if (!words) return;
          setName(it, deviceFor(it), words);
          finish(true);
        } }, 'To title'),
        el('button', { title: 'Every part of this badge: its kind, plate, spot, size and words', onclick: () => {
          const text = input.value.trim();
          done = true;
          closeBadgeEditor();
          openLibEdit({ kind: 'tile', it, index, text });
        } }, 'More…'));
      badgeBox = el('div', { id: 'nc-badge-edit' }, input, acts,
        el('span', { class: 'nc-name-hint' }, 'Enter saves · Esc cancels'));
      document.body.append(badgeBox);
      const w = Math.max(210, Math.min(340, Math.round(r.width) + 120));
      badgeBox.style.width = `${w}px`;
      badgeBox.style.left = `${Math.round(Math.max(8, Math.min(r.left - 8, window.innerWidth - w - 12)))}px`;
      badgeBox.style.top = `${Math.round(Math.max(8, Math.min(r.bottom + 6, window.innerHeight - 74)))}px`;
      input.focus();
      input.select();
      let done = false;
      const finish = (saveIt) => {
        if (done) return;
        done = true;
        const text = input.value.trim();
        closeBadgeEditor();
        if (saveIt && text && text !== (badge.text || '')) saveBadgeText(it, index, text);
      };
      input.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
        else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
      });
      input.addEventListener('blur', () => finish(true));
    }

    // A click on a text badge writes on it, and never starts a drag of the tile.
    // The listeners sit on the document, so they are ready before the stage const
    // later in this function is made.
    {
      // The words of a title badge take the press before the tile does, so the
      // tile never drags. Two quick presses still open the card on that badge.
      let titleTap = { id: '', at: 0, index: -1 };
      document.addEventListener('pointerdown', (e) => {
        const span = e.target instanceof Element ? e.target.closest('.box-badge.kind-title') : null;
        if (!span) return;
        const boxEl = span.closest('.box');
        const it = boxEl && itemsOnBoard().find((x) => x.id === boxEl.dataset.id);
        if (it) {
          const index = [...boxEl.querySelectorAll('.box-badge')].indexOf(span);
          const now = Date.now();
          if (titleTap.id === it.id && titleTap.index === index && now - titleTap.at < 450) {
            titleTap = { id: '', at: 0, index: -1 };
            e.preventDefault();
            e.stopPropagation();
            closeBadgeEditor();
            openDevice(it.id, 'badges', index);
            return;
          }
          titleTap = { id: it.id, at: now, index };
        }
        e.stopPropagation();
      }, true);
      document.addEventListener('click', (e) => {
        const span = e.target instanceof Element ? e.target.closest('.box-badge.kind-title') : null;
        if (!span) return;
        const boxEl = span.closest('.box');
        const it = boxEl && itemsOnBoard().find((x) => x.id === boxEl.dataset.id);
        if (!it) return;
        const spans = [...boxEl.querySelectorAll('.box-badge')];
        const index = spans.indexOf(span);
        if (index < 0) return;
        e.preventDefault();
        e.stopPropagation();
        openBadgeEditor(it, index, span);
      }, true);
    }

    // A device tile opens its name box; a plain box keeps the board's editor.
    // The box waits a moment: two quick presses on the words open the card
    // instead, and the name box must not flash in between.
    let nameWait = 0;
    let nameWaitId = '';
    const cancelNameWait = () => {
      if (nameWait) clearTimeout(nameWait);
      nameWait = 0;
      nameWaitId = '';
    };
    window.addEventListener('craft:write', (e) => {
      const detail = e.detail || {};
      const it = itemsOnBoard().find((x) => x.id === detail.id);
      if (!it || !it.device) return;
      const d = deviceFor(it);
      if (!d) return;
      e.preventDefault();
      cancelNameWait();
      nameWaitId = it.id;
      nameWait = setTimeout(() => {
        nameWait = 0;
        nameWaitId = '';
        // The second press may have opened the card for this tile.
        if (!devCard.hidden && devCard.dataset.id === it.id) return;
        openNameEditor(it, d);
      }, 240);
    });

    // ---------------------------------------------------------- network status
    // One screen for the whole network: every device in a list, with a state
    // word and a colour dot. The words stay clear on a phone and on a small
    // gadget screen, so the state never rests on colour alone.
    const ST_ORDER = { down: 0, failing: 1, maintenance: 2, up: 3 };
    const ST_WORD = { down: 'Down', failing: 'Failing', maintenance: 'Maint', up: 'Up' };
    let stFilter = 'all';
    let stDetail = false;
    let stTimer = 0;
    let stGroup = '';
    try { stGroup = localStorage.getItem('netcraft.statusGroup') || ''; } catch { /* blocked */ }

    const stSum = el('span', { class: 'nc-st-sum' });
    const stBody = el('div', { class: 'nc-st-body' });
    const stFilterSel = el('select', { 'aria-label': 'Show which devices',
      onchange: () => { stFilter = stFilterSel.value; drawStatus(); } },
      el('option', { value: 'all' }, 'All states'),
      el('option', { value: 'down' }, 'Down'),
      el('option', { value: 'failing' }, 'Failing'),
      el('option', { value: 'maintenance' }, 'Maintenance'),
      el('option', { value: 'up' }, 'Up'));
    const stGroupSel = el('select', { 'aria-label': 'Group the list',
      onchange: () => {
        stGroup = stGroupSel.value;
        try { localStorage.setItem('netcraft.statusGroup', stGroup); } catch { /* blocked */ }
        drawStatus();
      } },
      el('option', { value: '' }, 'No group'),
      el('option', { value: 'maker' }, 'By maker'),
      el('option', { value: 'port' }, 'By open port'));
    stGroupSel.value = stGroup;
    const stDetailBtn = el('button', { onclick: () => {
      stDetail = !stDetail;
      stDetailBtn.textContent = stDetail ? 'Compact' : 'List';
      drawStatus();
    } }, 'List');
    const stClose = el('button', { class: 'nc-st-close', title: 'Close', onclick: () => closeStatus() }, '×');
    const stSearch = el('input', { type: 'search', class: 'nc-st-q', placeholder: 'Search address, name, MAC', 'aria-label': 'Search the list' });
    stSearch.addEventListener('input', () => drawStatus());

    // A view keeps the filter, the group and the search as one name.
    const VIEW_KEY = 'netcraft.statusViews';
    let stViews = [];
    try {
      const raw = JSON.parse(localStorage.getItem(VIEW_KEY) || '[]');
      stViews = Array.isArray(raw) ? raw.filter((v) => v && typeof v.name === 'string') : [];
    } catch { /* blocked */ }
    const saveViews = () => {
      try { localStorage.setItem(VIEW_KEY, JSON.stringify(stViews.slice(-8))); } catch { /* blocked */ }
    };
    const stViewSel = el('select', { class: 'nc-st-view', 'aria-label': 'Saved views',
      title: 'A saved filter, group and search' });
    const fillViews = (pick = '') => {
      stViewSel.replaceChildren(
        el('option', { value: '' }, 'Views'),
        ...stViews.map((v, i) => el('option', { value: String(i) }, v.name)));
      stViewSel.value = pick;
    };
    fillViews();
    stViewSel.addEventListener('change', () => {
      const idx = Number(stViewSel.value);
      const v = stViewSel.value === '' ? null : stViews[idx];
      if (!v) return;
      stFilter = v.filter || 'all';
      stGroup = v.group || '';
      stSearch.value = v.search || '';
      stFilterSel.value = stFilter;
      stGroupSel.value = stGroup;
      try { localStorage.setItem('netcraft.statusGroup', stGroup); } catch { /* blocked */ }
      drawStatus();
    });
    const stViewSave = el('button', { title: 'Save the filter, the group and the search as a view',
      onclick: async () => {
        if (typeof window.askText !== 'function') return;
        const name = await window.askText('Save this view', '', {
          hint: 'It keeps the filter, the group and the search.', okLabel: 'Save view',
        });
        if (!name || !name.trim()) return;
        const view = { name: name.trim().slice(0, 40), filter: stFilter, group: stGroup, search: stSearch.value.slice(0, 80) };
        stViews = [...stViews.filter((v) => v.name !== view.name), view].slice(-8);
        saveViews();
        fillViews(String(stViews.findIndex((v) => v.name === view.name)));
        say(`Saved the view “${view.name}”.`);
      } }, '+');
    const stViewDel = el('button', { title: 'Delete the chosen view',
      onclick: async () => {
        const idx = Number(stViewSel.value);
        const v = stViewSel.value === '' ? null : stViews[idx];
        if (!v) return say('Choose a view to delete first.', true);
        if (!(await ncConfirm(`Delete the view “${v.name}”?`, 'Delete'))) return;
        stViews = stViews.filter((x) => x !== v);
        saveViews();
        fillViews();
        say(`Deleted the view “${v.name}”.`);
      } }, '×');
    const stCsv = el('button', { title: 'Save the list as a CSV file', onclick: () => exportStatus() }, 'Export CSV');
    const statusBox = el('aside', { id: 'nc-status', hidden: true, 'aria-label': 'Network status' },
      el('header', {}, el('b', {}, 'Network status'), dbg('nc-status'), stSum,
        el('span', { class: 'nc-st-tools' }, stSearch, stFilterSel, stGroupSel,
          stViewSel, stViewSave, stViewDel, stDetailBtn, stCsv, stClose)),
      stBody);
    document.body.append(statusBox);

    const ipCmp = (a, b) => {
      const pa = String(a || '').split('.').map((x) => Number(x) || 0);
      const pb = String(b || '').split('.').map((x) => Number(x) || 0);
      for (let i = 0; i < 4; i += 1) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
      }
      return String(a || '').localeCompare(String(b || ''));
    };

    // The scan list, joined to the tiles that follow a device.
    function statusRows() {
      const tiles = new Map();
      for (const it of itemsOnBoard()) {
        if (it.type === 'box' && it.device) tiles.set(it.device, it);
      }
      const out = [];
      const seen = new Set();
      if (data && data.devices) {
        for (const d of Object.values(data.devices)) {
          if (!d || !d.ip) continue;
          const key = keyOf(d);
          seen.add(key);
          out.push({ d, it: tiles.get(key) || null });
        }
      }
      for (const [key, it] of tiles) {
        if (seen.has(key)) continue;
        const d = deviceFor(it);
        if (d) out.push({ d, it });
      }
      return out;
    }

    function statusRow(r) {
      const { d, it, st } = r;
      const name = (it && it.title) || nameOf(d);
      const ports = (d.ports || []).length;
      const bits = [];
      if (ports) bits.push(`${ports} port${ports === 1 ? '' : 's'}`);
      if (!it) bits.push('not on the map');
      if (stDetail) {
        if (d.mac) bits.push(d.mac);
        if (vendorOf(d)) bits.push(vendorOf(d));
        if (it && it.service) bits.push(`${it.service} on ${it.servicePort || '?'}`);
        if (it && Number.isFinite(Number(it.score))) bits.push(`fault score ${Math.round(Number(it.score))}`);
        if (d.last) bits.push(`seen ${ago(d.last)}`);
      }
      // The host name is the first thing under the name: it is what a person
      // looks for in a list.
      const host = d.host || d.hostname || '';
      const sub = host || (d.ptr && d.ptr !== name ? d.ptr : '');
      const pick = () => {
        if (!it) return say(`${d.ip} is not on the map. Add missing devices puts it there.`, true);
        try { CraftBoard.run('select', { ids: [it.id] }); } catch { /* older board */ }
        closeStatus();
      };
      return el('div', { class: 'nc-st-row', role: 'button', tabindex: '0',
        title: `Show this tile on the map\n\n${deviceHint(d, it)}`,
        onclick: pick,
        onkeydown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); } } },
      el('span', { class: `nc-st-chip st-${st}` }, el('i', {}), ST_WORD[st] || st),
      el('span', { class: 'nc-st-ip' }, d.ip || '—'),
      el('span', { class: 'nc-st-name' }, name, sub ? el('span', { class: 'nc-st-sub' }, sub) : ''),
      el('span', { class: 'nc-st-extra' }, bits.join(' · ')));
    }

    // Everything a search looks in: address, names, hardware, ports, service.
    function hayOf(r) {
      const d = r.d;
      return [d.ip, d.name, d.host, d.hostname, d.ptr, d.mac, vendorOf(d), (d.ports || []).join(' '),
        r.it && r.it.title, r.it && r.it.service]
        .filter(Boolean).join(' ').toLowerCase();
    }

    // The rows on show: the state filter and the search, in list order.
    function statusView(all = statusRows()) {
      // The state belongs to the row: the screen and the file both read it.
      for (const r of all) r.st = r.it && r.it.maint ? 'maintenance' : stateWord(r.d);
      const q = stSearch.value.trim().toLowerCase();
      return all
        .filter((r) => stFilter === 'all' || r.st === stFilter)
        .filter((r) => !q || hayOf(r).includes(q))
        .sort((a, b) => (ST_ORDER[a.st] - ST_ORDER[b.st]) || ipCmp(a.d.ip, b.d.ip));
    }

    function drawStatus() {
      const all = statusRows();
      const count = { up: 0, down: 0, failing: 0, maintenance: 0 };
      for (const r of all) {
        r.st = r.it && r.it.maint ? 'maintenance' : stateWord(r.d);
        count[r.st] = (count[r.st] || 0) + 1;
      }
      stSum.textContent = `${all.length} device${all.length === 1 ? '' : 's'} · ${count.up || 0} up · ${count.down || 0} down`
        + (count.failing ? ` · ${count.failing} failing` : '')
        + (count.maintenance ? ` · ${count.maintenance} in maintenance` : '');
      const list = statusView(all);
      if (!list.length) {
        stBody.replaceChildren(el('p', { class: 'nc-more' },
          all.length ? 'No device matches what you typed.' : 'No device in this state.'));
        return;
      }
      if (!stGroup) {
        stBody.replaceChildren(...list.map(statusRow));
        return;
      }
      // A group line, then its rows. A device with three ports is under each
      // of the three, so a group is counted in rows, not in devices.
      const groups = new Map();
      for (const r of list) {
        const keys = stGroup === 'maker'
          ? [vendorOf(r.d) || 'No maker']
          : ((r.d.ports || []).length
            ? [...new Set(r.d.ports)].map((p) => `${serviceFor(p).name} · ${p}`)
            : ['No open port']);
        for (const k of keys) {
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(r);
        }
      }
      const order = [...groups.keys()]
        .sort((a, b) => groups.get(b).length - groups.get(a).length || a.localeCompare(b));
      const nodes = [];
      for (const k of order) {
        const rows = groups.get(k);
        nodes.push(el('div', { class: 'nc-st-group' }, el('b', {}, k),
          el('span', {}, `${rows.length} row${rows.length === 1 ? '' : 's'}`)));
        nodes.push(...rows.map(statusRow));
      }
      stBody.replaceChildren(...nodes);
    }

    const csvCell = (v) => {
      const s = String(v == null ? '' : v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    // The list on screen, as a CSV file: one row per device, every fact a name.
    function exportStatus() {
      const list = statusView();
      const head = ['State', 'Address', 'Name', 'Host name', 'PTR', 'MAC', 'Maker', 'Open ports',
        'Service', 'Fault score (0 is best)', 'Last seen', 'On the map'];
      const lines = [head.join(',')];
      for (const r of list) {
        const { d, it } = r;
        lines.push([
          ST_WORD[r.st] || r.st,
          d.ip || '',
          (it && it.title) || nameOf(d),
          d.host || d.hostname || '',
          d.ptr || '',
          d.mac || '',
          vendorOf(d) || '',
          (d.ports || []).join(' '),
          (it && it.service) || '',
          it && Number.isFinite(Number(it.score)) ? `${Math.round(Number(it.score))}` : '',
          d.last ? ago(d.last) : '',
          it ? 'yes' : 'no',
        ].map(csvCell).join(','));
      }
      const blob = new Blob([`\ufeff${lines.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: `network-status-${new Date().toISOString().slice(0, 10)}.csv` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      say(`Exported ${list.length} row${list.length === 1 ? '' : 's'} to a CSV file.`);
    }

    function openStatus() {
      drawStatus();
      statusBox.hidden = false;
      clearInterval(stTimer);
      stTimer = setInterval(() => { if (!statusBox.hidden) drawStatus(); }, 5000);
      stClose.focus();
    }

    function closeStatus() {
      statusBox.hidden = true;
      clearInterval(stTimer);
      stTimer = 0;
    }

    // ---------------------------------------------------------- the host map
    // A dense grid of every host, as a monitoring dashboard shows it. Group by
    // state or by maker; one small hexagon per device, coloured by state. A
    // press selects the tile and centres the map on it. The map keeps the
    // layout; this is a second way to see the same devices.
    const hostGroupSel = el('select', { 'aria-label': 'Group the host map',
      onchange: () => drawHosts() },
      el('option', { value: 'state' }, 'By state'),
      el('option', { value: 'maker' }, 'By maker'));
    const hostCount = el('span', { id: 'nc-host-count' });
    const hostShowSel = el('select', { 'aria-label': 'What the host map shows', onchange: () => {
      try { localStorage.setItem('netcraft.hostShow', hostShowSel.value); } catch { /* blocked */ }
      drawHosts();
    } },
      el('option', { value: 'text' }, 'Text'),
      el('option', { value: 'icon' }, 'Icon'));
    try { hostShowSel.value = localStorage.getItem('netcraft.hostShow') === 'icon' ? 'icon' : 'text'; } catch { /* blocked */ }
    const hostBody = el('div', { id: 'nc-host-body' });
    const hostsBox = el('aside', { id: 'nc-hosts', hidden: true, 'aria-label': 'Host map' },
      el('header', {}, el('b', {}, 'Host map'), hostCount,
        el('label', { class: 'nc-host-by' }, 'Group by ', hostGroupSel),
        el('label', { class: 'nc-host-by' }, 'Show ', hostShowSel),
        markify(el('button', { class: 'nc-host-view', onclick: () => { closeHosts(); openIconBoard(); } },
          'Board view'), 'board', 'Board view'),
        el('span', { class: 'nc-legend' },
          el('span', {}, el('i', { class: 'st-down' }), 'Down'),
          el('span', {}, el('i', { class: 'st-failing' }), 'Failing'),
          el('span', {}, el('i', { class: 'st-maintenance' }), 'Maint'),
          el('span', {}, el('i', { class: 'st-up' }), 'Up')),
        el('button', { class: 'nc-host-close', title: 'Close', 'aria-label': 'Close the host map', onclick: () => closeHosts() }, '×')),
      hostBody);
    document.body.append(hostsBox);

    // The details of one host, near the pointer. A mouse shows it on hover; a
    // finger shows it after a short hold, because a tap selects the tile.
    const hostTip = el('div', { id: 'nc-host-tip', hidden: true, role: 'tooltip' });
    document.body.append(hostTip);
    function hostTipShow(r, x, y) {
      const d = r.d;
      const p = portalOf(d);
      hostTip.replaceChildren(...[
        el('b', {}, (r.it && r.it.title) || nameOf(d)),
        el('span', {}, `${d.ip || 'no address'} · ${ST_WORD[r.st] || r.st}`),
        vendorOf(d) ? el('span', {}, vendorOf(d)) : null,
        (d.ports || []).length
          ? el('span', {}, `${d.ports.length} open port${d.ports.length === 1 ? '' : 's'}: ${d.ports.slice(0, 8).join(', ')}${d.ports.length > 8 ? '…' : ''}`)
          : el('span', {}, 'No open port'),
        p ? el('span', { class: 'tip-portal' }, portalLabel(p.url)) : null,
      ].filter(Boolean));
      hostTip.hidden = false;
      const w = hostTip.offsetWidth || 220;
      const h = hostTip.offsetHeight || 80;
      hostTip.style.left = `${Math.round(Math.min(window.innerWidth - w - 8, Math.max(8, x + 12)))}px`;
      hostTip.style.top = `${Math.round(Math.min(window.innerHeight - h - 8, Math.max(8, y + 12)))}px`;
    }
    function hostTipHide() { hostTip.hidden = true; }

    // One pointer rule for a hexagon and for an icon tile: hover on a mouse,
    // hold on a finger, and a press picks the device. A hold does not pick it.
    function bindHostTip(cell, r, onPick) {
      let held = false;
      let hold = 0;
      cell.addEventListener('click', () => {
        if (held) { held = false; return; }
        onPick();
      });
      cell.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hostTipShow(r, e.clientX, e.clientY); });
      cell.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return;
        if (!hostTip.hidden) hostTipShow(r, e.clientX, e.clientY);
      });
      cell.addEventListener('pointerleave', () => { if (!held) hostTipHide(); });
      cell.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        hold = setTimeout(() => { held = true; hostTipShow(r, e.clientX, e.clientY); }, 350);
      });
      const stop = () => { if (hold) { clearTimeout(hold); hold = 0; } };
      cell.addEventListener('pointerup', stop);
      cell.addEventListener('pointercancel', stop);
      cell.addEventListener('pointermove', stop);
    }

    function openHosts() {
      drawHosts();
      hostsBox.hidden = false;
      hostsBox.querySelector('.nc-host-close')?.focus();
    }
    function closeHosts() {
      hostsBox.hidden = true;
      hostTipHide();
    }

    // A press on a cell: the tile is picked, and the map moves its middle to
    // that tile at a readable zoom.
    function pickHost(r) {
      if (!r.it) {
        closeHosts();
        return say(`${r.d.ip} is not on the map. Add missing devices puts it there.`, true);
      }
      closeHosts();
      try { CraftBoard.run('select', { ids: [r.it.id] }); } catch { /* older board */ }
      try {
        const v = CraftBoard.run('view');
        const st = document.querySelector('#stage').getBoundingClientRect();
        const sc = Math.max(0.4, Math.min(1.2, Number(v.scale) || 1));
        const cx = Number(r.it.x || 0) + Number(r.it.w || 90) / 2;
        const cy = Number(r.it.y || 0) + Number(r.it.h || 60) / 2;
        CraftBoard.run('view', { x: Math.round(st.width / 2 - cx * sc), y: Math.round(st.height / 2 - cy * sc), scale: sc });
      } catch { /* older board */ }
      say(`Centred on ${nameOf(r.d)} · ${r.d.ip}.`);
    }

    function drawHosts() {
      const all = statusRows();
      const count = { down: 0, failing: 0, maintenance: 0, up: 0 };
      for (const r of all) {
        r.st = r.it && r.it.maint ? 'maintenance' : stateWord(r.d);
        count[r.st] = (count[r.st] || 0) + 1;
      }
      hostCount.textContent = `${all.length} host${all.length === 1 ? '' : 's'}`
        + (count.down ? ` · ${count.down} down` : '')
        + (count.failing ? ` · ${count.failing} failing` : '')
        + (count.maintenance ? ` · ${count.maintenance} in maintenance` : '');
      const byMaker = hostGroupSel.value === 'maker';
      const groups = new Map();
      for (const r of all) {
        const key = byMaker ? (vendorOf(r.d) || 'No maker') : (ST_WORD[r.st] || r.st);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
      }
      // A state group reads Down, Failing, Maint, Up: the trouble comes first.
      // A maker group puts the most devices first.
      const order = byMaker
        ? [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length || a.localeCompare(b))
        : ['Down', 'Failing', 'Maint', 'Up'].filter((k) => groups.has(k));
      const nodes = [];
      for (const key of order) {
        const rows = groups.get(key);
        nodes.push(el('div', { class: 'nc-host-group' },
          el('h3', {}, key, el('span', {}, `${rows.length}`)),
          el('div', { class: `nc-grid${hostShowSel.value === 'icon' ? ' icons' : ''}` }, rows.map((r) => {
            const name = (r.it && r.it.title) || nameOf(r.d);
            const bits = [`${name}\n${r.d.ip || 'no address'}`, ST_WORD[r.st] || r.st];
            if (vendorOf(r.d)) bits.push(vendorOf(r.d));
            if ((r.d.ports || []).length) bits.push(`${r.d.ports.length} ports`);
            const title = bits.join(' · ');
            const iconMode = hostShowSel.value === 'icon';
            const cell = el('button', {
              type: 'button', class: `nc-cell st-${r.st}${r.it ? '' : ' off'}${iconMode ? ' icon' : ''}`,
              title, 'aria-label': title,
            });
            if (iconMode) {
              const src = iconOf(r.it, r.d);
              if (src) cell.append(el('img', { src, alt: '' }));
            }
            bindHostTip(cell, r, () => pickHost(r));
            return cell;
          }))));
      }
      if (!nodes.length) nodes.push(el('p', { class: 'nc-more' }, 'No device yet. Run a scan first.'));
      hostBody.replaceChildren(...nodes);
    }

    // The same board, as icons only: each tile keeps its place and size, and
    // the icon chosen for it sits in the middle. A hover or a hold gives the
    // details; a press selects the tile and centres the map on it.
    const iconBoardBox = el('aside', { id: 'nc-iconboard', hidden: true, 'aria-label': 'Icon board' },
      el('header', {}, el('b', {}, 'Icon board'), el('span', { id: 'nc-iconboard-count' }),
        el('span', { class: 'nc-win-sp' }),
        markify(el('button', { class: 'nc-host-view', onclick: () => drawIconBoard() }, 'Refresh'), 'refresh', 'Refresh the icon board'),
        el('button', { class: 'nc-host-close', title: 'Close', 'aria-label': 'Close the icon board',
          onclick: () => { iconBoardBox.hidden = true; hostTipHide(); } }, '×')),
      el('div', { id: 'nc-iconboard-body' }));
    document.body.append(iconBoardBox);

    function openIconBoard() {
      iconBoardBox.hidden = false;
      drawIconBoard();
    }

    function drawIconBoard() {
      const body = iconBoardBox.querySelector('#nc-iconboard-body');
      const count = iconBoardBox.querySelector('#nc-iconboard-count');
      const rows = statusRows().filter((r) => r.it);
      count.textContent = `${rows.length} tile${rows.length === 1 ? '' : 's'}`;
      if (!rows.length) {
        body.replaceChildren(el('p', { class: 'nc-more' }, 'No device tile on this board yet.'));
        return;
      }
      const minX = Math.min(...rows.map((r) => Number(r.it.x) || 0));
      const minY = Math.min(...rows.map((r) => Number(r.it.y) || 0));
      const maxX = Math.max(...rows.map((r) => (Number(r.it.x) || 0) + (Number(r.it.w) || 90)));
      const maxY = Math.max(...rows.map((r) => (Number(r.it.y) || 0) + (Number(r.it.h) || 60)));
      const W = Math.max(200, body.clientWidth - 32);
      const H = Math.max(160, body.clientHeight - 32);
      const scale = Math.min(W / Math.max(1, maxX - minX), H / Math.max(1, maxY - minY));
      const stage = el('div', { class: 'nc-ib-stage' });
      stage.style.width = `${Math.round((maxX - minX) * scale)}px`;
      stage.style.height = `${Math.round((maxY - minY) * scale)}px`;
      for (const r of rows) {
        r.st = r.it && r.it.maint ? 'maintenance' : stateWord(r.d);
        const it = r.it;
        const src = iconOf(it, r.d);
        const cell = el('button', { type: 'button', class: `nc-ib-cell st-${r.st}`,
          title: `${nameOf(r.d)} · ${r.d.ip || 'no address'}`,
          style: {
            left: `${Math.round(((Number(it.x) || 0) - minX) * scale)}px`,
            top: `${Math.round(((Number(it.y) || 0) - minY) * scale)}px`,
            width: `${Math.max(20, Math.round((Number(it.w) || 90) * scale))}px`,
            height: `${Math.max(18, Math.round((Number(it.h) || 60) * scale))}px`,
          } });
        if (src) cell.append(el('img', { src, alt: '' }));
        bindHostTip(cell, r, () => { iconBoardBox.hidden = true; hostTipHide(); pickHost(r); });
        stage.append(cell);
      }
      body.replaceChildren(stage);
    }

    // Esc closes the host map and the icon board, like the status list.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!hostsBox.hidden) closeHosts();
      else if (!iconBoardBox.hidden) { iconBoardBox.hidden = true; hostTipHide(); }
    });

    // Esc closes the screen, like the card.
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !statusBox.hidden) closeStatus();
    });

    // ------------------------------------------------------- import from a file
    // Angry IP Scanner and tools like it export a row for each address. NetCraft
    // reads the address, the name, the MAC and the ports, then joins the rows to
    // the devices it knows: by IP or by MAC, as you choose.
    const IP_RE = /^\d{1,3}(\.\d{1,3}){3}$/;
    const MAC_RE = /^[0-9a-f]{2}([:-][0-9a-f]{2}){5}$/i;
    // A MAC cell holds six pairs of hex, with a colon, a hyphen or nothing.
    const MAC_SHAPE = /^[0-9a-f]{2}(?:[:-]?[0-9a-f]{2}){5}$/i;

    // CSV with quoted fields: "name, with a comma",22
    function csvRow(line) {
      const out = [];
      let cur = '';
      let quoted = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (quoted) {
          if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; }
          else if (ch === '"') quoted = false;
          else cur += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === ',') { out.push(cur); cur = ''; }
        else cur += ch;
      }
      out.push(cur);
      return out;
    }

    // A comma row wins over a semicolon, because the ports cell itself can hold
    // semicolons: "192.168.43.10, Office Laser, aa:…, 80;631;9100" is one row.
    function splitRow(line) {
      if (line.includes('\t')) return line.split('\t');
      // Angry IP lines up its columns with two or more spaces, before any
      // comma in a ports cell. A name with one space, such as "Proxmox
      // Server", stays one cell.
      const runAt = line.search(/ {2,}/);
      const commaAt = line.indexOf(',');
      if (runAt >= 0 && (commaAt < 0 || runAt < commaAt)) return line.trim().split(/ {2,}/);
      if (commaAt >= 0) return csvRow(line);
      if (line.includes(';')) return line.split(';');
      return line.trim().split(/\s+/);
    }

    // A text export pads its columns with spaces. The header gives the start
    // of each column, so each row is cut at those starts. An empty cell stays
    // empty, and a full cell never moves into the column beside it.
    function columnStarts(headerLine) {
      const starts = [];
      const re = /\S+(?: \S+)*/g;
      let m = re.exec(headerLine);
      while (m) {
        starts.push(m.index);
        m = re.exec(headerLine);
      }
      return starts;
    }

    // Angry IP writes an empty cell as [n/a]. A cell with that word is empty.
    function cellText(v) {
      const s = String(v == null ? '' : v).trim();
      return /^\[?n\/a\]?$/i.test(s) ? '' : s;
    }

    function alignedCells(line, starts) {
      const cells = [];
      for (let i = 0; i < starts.length; i += 1) {
        const to = i + 1 < starts.length ? starts[i + 1] : line.length;
        cells.push(String(line.slice(starts[i], to) || '').trim());
      }
      return cells;
    }

    function portsFromText(text) {
      const out = new Set();
      for (const tok of String(text || '').split(/[\s,;|]+/)) {
        const m = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(tok);
        if (!m) continue;
        const a = Number(m[1]);
        const b = m[2] ? Number(m[2]) : a;
        for (let p = Math.min(a, b); p <= Math.max(a, b) && out.size < 512; p += 1) {
          if (p > 0 && p <= 65535) out.add(p);
        }
      }
      return [...out].sort((x, y) => x - y);
    }

    function parseRows(text) {
      const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return [];
      let cols = null;
      // An Angry IP export starts with a title block. The header row is the
      // first line of the first twelve that names three or more columns.
      const HEAD = /^(ip|ip address|address|host|hostname|host name|name|mac|mac address|mac vendor|nic vendor|ports|port|open ports|vendor|manufacturer|ttl|comments?|filtered ports?|packet loss|http proxy|netbios( info)?|web detect|http sender)$/;
      let headerAt = -1;
      for (let i = 0; i < Math.min(lines.length, 12); i += 1) {
        if (splitRow(lines[i]).map((c) => c.toLowerCase().trim()).filter((c) => HEAD.test(c)).length >= 3) { headerAt = i; break; }
      }
      const first = splitRow(headerAt >= 0 ? lines[headerAt] : lines[0]).map((c) => c.toLowerCase().trim());
      const header = headerAt >= 0;
      // Angry IP lines up its columns with spaces. Use the header starts when
      // the file has that layout: splitting on runs loses an empty cell and
      // pushes every cell after it one column to the left.
      const aligned = header && !/\t/.test(lines[headerAt]) && / {2,}/.test(lines[headerAt]);
      const starts = aligned ? columnStarts(lines[headerAt]) : null;
      if (header) {
        cols = {};
        first.forEach((c, i) => {
          if (/^(ip|ip address|address)$/.test(c)) cols.ip = i;
          else if (/^(host|hostname|host name|name)$/.test(c)) cols.name = i;
          else if (/^(mac|mac address)$/.test(c)) cols.mac = i;
          else if (/^(ports|port|open ports)$/.test(c)) cols.ports = i;
          else if (/^(vendor|manufacturer|maker|mac vendor|nic vendor)$/.test(c)) cols.vendor = i;
          else if (/^ttl$/.test(c)) cols.ttl = i;
          else if (/^comments?$/.test(c)) cols.comments = i;
          else if (/^(filtered ports?|filtered)$/.test(c)) cols.filtered = i;
          else if (/^(packet loss|loss)$/.test(c)) cols.loss = i;
          else if (/^(http proxy|proxy)$/.test(c)) cols.proxy = i;
          else if (/^netbios( info)?$/.test(c)) cols.netbios = i;
          else if (/^web detect$/.test(c)) cols.web = i;
          else if (/^http sender$/.test(c)) cols.http = i;
        });
        // "Hostname" is the name the machine answers to: the tile name and the
        // host name both come from it.
        if (cols.name !== undefined && /host/.test(first[cols.name])) cols.host = cols.name;
      }
      const rows = [];
      // The rows start after the header row, or after a title block without one.
      const startAt = headerAt >= 0 ? headerAt + 1 : 0;
      for (const line of lines.slice(startAt)) {
        // The title block of an Angry IP export has no device in it.
        if (!/\d{1,3}(\.\d{1,3}){3}/.test(line) && !MAC_RE.test(line)) continue;
        const cells = (aligned ? alignedCells(line, starts) : splitRow(line)).map(cellText);
        // An overlong value is not cut by Angry IP; it pushes into the cell on
        // its right. The HTTP Sender always starts with a day or "HTTP/", so
        // anything before that belongs to the Web detect cell.
        if (aligned && cols && cols.http !== undefined && cols.web !== undefined) {
          const httpCell = cells[cols.http] || '';
          const at = httpCell.search(/(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),|HTTP\//);
          if (httpCell && at > 0 && cells[cols.web]) {
            cells[cols.web] += httpCell.slice(0, at);
            cells[cols.http] = httpCell.slice(at);
          }
        }
        const row = {
          ip: '', name: '', mac: '', macBad: '', ports: [], vendor: '', extra: header ? Math.max(0, cells.length - first.length) : 0,
          host: '', ttl: '', comments: '', filtered: '', loss: '', proxy: '', netbios: '', web: '', http: '',
        };
        if (cols) {
          row.ip = cols.ip === undefined ? '' : String(cells[cols.ip] || '').trim();
          if (cols.name !== undefined) row.name = String(cells[cols.name] || '').trim();
          if (cols.mac !== undefined) {
            const mac = String(cells[cols.mac] || '').trim();
            // A value in the MAC column that is not hex pairs is a wrong value
            // (a web title, a comment). Keep it for the warning and leave the
            // device without a MAC.
            if (mac && !MAC_SHAPE.test(mac)) row.macBad = mac;
            else row.mac = mac;
          }
          if (cols.vendor !== undefined) row.vendor = String(cells[cols.vendor] || '').trim();
          if (cols.ports !== undefined) row.ports = portsFromText(cells[cols.ports]);
          for (const k of ['host', 'ttl', 'comments', 'filtered', 'loss', 'proxy', 'netbios', 'web', 'http']) {
            if (cols[k] !== undefined) row[k] = String(cells[cols[k]] || '').trim();
          }
        } else {
          for (const cell of cells) {
            if (!row.ip && IP_RE.test(cell)) { row.ip = cell; continue; }
            if (!row.mac && (MAC_RE.test(cell) || /^[0-9a-f]{12}$/i.test(cell))) { row.mac = cell; continue; }
          }
          // A plain row can have a name of two words: "192.168.43.12 Study TV".
          const plain = !line.includes('\t') && !line.includes(',') && !line.includes(';');
          const words = [];
          for (const cell of cells) {
            if (!cell || cell === row.ip || cell === row.mac) continue;
            // A cell of short numbers is the open ports: "80;631;9100".
            if (/^[0-9]{1,5}(?:[\s,;|]+[0-9]{1,5})*$/.test(cell)) {
              const p = portsFromText(cell);
              if (p.length) { row.ports = numsOf([...row.ports, ...p]); continue; }
            }
            if (!/^\d+$/.test(cell) && !/ms$/i.test(cell)) words.push(cell);
          }
          row.name = plain ? words.join(' ') : (words[0] || '');
        }
        if (IP_RE.test(row.ip)) rows.push(row);
      }
      return rows;
    }

    const macKey = (m) => String(m || '').toLowerCase().replace(/[^0-9a-f]/g, '');
    const numsOf = (arr) => [...new Set((arr || []).map((p) => Number(p))
      .filter((p) => Number.isFinite(p) && p > 0 && p <= 65535))].sort((a, b) => a - b);

    // ------------------------------------------------------------- portals
    // Dashy keeps a dashboard as sections of items with a title and a url.
    // Nginx Proxy Manager keeps proxy hosts: a domain, a forward host and a
    // port. Both give a device a better page than its address and port.
    const unquote = (v) => {
      const t = String(v == null ? '' : v).trim();
      if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
      return t;
    };

    function parseDashy(text) {
      const t = String(text || '').trim();
      if (!t) return [];
      if (t.startsWith('{') || t.startsWith('[')) {
        try {
          const out = [];
          const walk = (o) => {
            if (!o || typeof o !== 'object') return;
            if (Array.isArray(o)) { for (const v of o) walk(v); return; }
            if (o.url) out.push({ title: String(o.title || ''), url: String(o.url), icon: String(o.icon || ''), description: String(o.description || '') });
            for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v);
          };
          walk(JSON.parse(t));
          return out;
        } catch { return []; }
      }
      const out = [];
      for (const block of t.split(/\n(?=\s*-\s)/)) {
        const get = (k) => {
          const m = new RegExp(`^\\s*${k}:\\s*(.+)$`, 'm').exec(block);
          return m ? unquote(m[1].replace(/\s+#.*$/, '')) : '';
        };
        const url = get('url');
        if (!url) continue;
        out.push({ title: get('title'), url, icon: get('icon'), description: get('description') });
      }
      return out;
    }

    function parseNpm(text) {
      const t = String(text || '').trim();
      if (!t) return [];
      if (t.startsWith('{') || t.startsWith('[')) {
        try {
          const j = JSON.parse(t);
          const arr = Array.isArray(j) ? j : (Array.isArray(j.proxy_hosts) ? j.proxy_hosts : (Array.isArray(j.data) ? j.data : []));
          return arr.map((h) => ({
            domains: Array.isArray(h.domain_names) ? h.domain_names.map(String) : String(h.domain_names || h.domain || '').split(/[,; ]+/).filter(Boolean),
            host: String(h.forward_host || h.host || ''),
            port: Number(h.forward_port || h.port) || 0,
            scheme: String(h.forward_scheme || h.scheme || 'http'),
            ssl: Boolean(h.ssl_forced || h.ssl),
            enabled: h.enabled === undefined ? true : Boolean(Number(h.enabled) || h.enabled === true),
          })).filter((h) => h.domains.length && h.host);
        } catch { return []; }
      }
      const lines = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return [];
      const hasHead = /domain|host/.test(lines[0].toLowerCase());
      const cols = hasHead ? lines[0].split(',').map((s) => s.trim().toLowerCase()) : ['domain', 'host', 'port', 'scheme'];
      const rows = hasHead ? lines.slice(1) : lines;
      const at = (cells, names) => {
        for (const n of names) { const i = cols.indexOf(n); if (i >= 0) return cells[i] || ''; }
        return '';
      };
      return rows.map((line) => {
        const cells = line.split(',').map((s) => s.trim());
        const domains = (at(cells, ['domain', 'domains', 'domain_names', 'domain name']) || '').split(/[; ]+/).filter(Boolean);
        return {
          domains,
          host: at(cells, ['forward_host', 'host', 'forward host', 'ip']),
          port: Number(at(cells, ['forward_port', 'port'])) || 0,
          scheme: at(cells, ['forward_scheme', 'scheme']) || 'http',
          ssl: /^(1|true|yes)$/i.test(at(cells, ['ssl_forced', 'ssl'])),
          enabled: true,
        };
      }).filter((h) => h.domains.length && h.host);
    }

    function deviceByHost(host) {
      const h = String(host || '').trim().toLowerCase();
      if (!h) return null;
      const devs = data && data.devices ? Object.values(data.devices) : [];
      const byIp = devs.find((d) => d && String(d.ip || '').toLowerCase() === h);
      if (byIp) return byIp;
      return devs.find((d) => d && [d.host, d.hostname, d.name, d.ptr]
        .some((v) => String(v || '').toLowerCase() === h)) || null;
    }

    function deviceForPortal(item) {
      let host = '';
      try { host = new URL(item.url).hostname; } catch { /* not a URL */ }
      return deviceByHost(host) || deviceByHost(item.title);
    }

    function applyPortals(items, source) {
      let hit = 0;
      let miss = 0;
      for (const item of items) {
        // A disabled proxy host is not a live page, so it is not a portal.
        if (source === 'nginx' && item.enabled === false) { miss += 1; continue; }
        const d = source === 'nginx' ? deviceByHost(item.host) : deviceForPortal(item);
        if (!d) { miss += 1; continue; }
        const url = source === 'nginx'
          ? `${item.ssl ? 'https' : item.scheme}://${item.domains[0]}`
          : item.url;
        setPortal(d, url, item.title || (item.domains && item.domains[0]) || '', source);
        hit += 1;
      }
      return { hit, miss };
    }

    function portalLabel(url) {
      try { return new URL(url).host; } catch { return String(url || ''); }
    }

    // A Dashy config from the devices: one section per maker, one item per
    // device that has a portal or a web port.
    function dashyExport() {
      const devs = data && data.devices ? Object.values(data.devices) : [];
      const groups = new Map();
      let n = 0;
      for (const d of devs) {
        if (!d || !d.ip) continue;
        const p = portalOf(d);
        const web = (d.ports || []).map(Number).find((x) => [80, 443, 3000, 5000, 8006, 8080, 8443, 9000].includes(x));
        if (!p && !web) continue;
        const url = p ? p.url : `${web === 443 ? 'https' : 'http'}://${d.ip}${web === 80 || web === 443 ? '' : `:${web}`}`;
        const maker = vendorOf(d) || 'Devices';
        if (!groups.has(maker)) groups.set(maker, []);
        groups.get(maker).push({
          title: nameOf(d),
          url,
          description: `${d.ip}${vendorOf(d) ? ` · ${vendorOf(d)}` : ''}${(d.ports || []).length ? ` · ${(d.ports || []).length} port${(d.ports || []).length === 1 ? '' : 's'}` : ''}`,
        });
        n += 1;
      }
      if (!n) return 0;
      const q = (v) => `"${String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
      const lines = ['pageInfo:', '  title: NetCraft', 'sections:'];
      for (const [maker, items] of [...groups.entries()].sort((a, b) => b[1].length - a[1].length)) {
        lines.push(`  - name: ${q(maker)}`, '    items:');
        for (const it of items) {
          lines.push(`      - title: ${q(it.title)}`, `        url: ${q(it.url)}`,
            '        icon: fas fa-server', `        description: ${q(it.description)}`, '        target: newtab');
        }
      }
      const blob = new Blob([`${lines.join('\n')}\n`], { type: 'text/yaml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: 'dashy-conf.yml' });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return n;
    }

    // Imported rows are kept in this browser and put back after every poll: the
    // scan is the source for what answers, the import is the source for names
    // and ports the scan does not give.
    const IMPORT_KEY = 'netcraft.import';
    const readImport = () => {
      try {
        const raw = JSON.parse(localStorage.getItem(IMPORT_KEY) || '{}');
        return raw && typeof raw === 'object' ? raw : {};
      } catch { return {}; }
    };
    const saveImportMap = (map) => {
      try { localStorage.setItem(IMPORT_KEY, JSON.stringify(map)); } catch { /* blocked */ }
    };

    // The last import stays with its time and file name, so a check later is
    // quick: which file went in, and when.
    const IMPORT_LAST_KEY = 'netcraft.importLast';
    function lastImport() {
      try {
        const v = JSON.parse(localStorage.getItem(IMPORT_LAST_KEY) || 'null');
        return v && v.at ? v : null;
      } catch { return null; }
    }
    function lastImportText() {
      const v = lastImport();
      if (!v) return 'No import yet.';
      const when = new Date(v.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
      return `Last import: ${when} · ${v.file || 'Pasted rows'} · ${v.rows} row${v.rows === 1 ? '' : 's'}`;
    }

    // Put the stored rows onto the devices of the scan.
    function applyImport() {
      if (!data || !data.devices) return 0;
      const map = readImport();
      let hits = 0;
      for (const d of Object.values(data.devices)) {
        if (!d || !d.ip) continue;
        const r = map[d.ip] || (d.mac ? map[macKey(d.mac)] : null);
        if (!r) continue;
        let changed = false;
        if (r.name && r.name !== d.ptr && (r.force ? r.name !== d.name : !d.name)) {
          d.name = r.name;
          changed = true;
        }
        if (r.mac && !d.mac) {
          const before = keyOf(d);
          d.mac = r.mac;
          const after = keyOf(d);
          if (after !== before) {
            data.devices[after] = d;
            delete data.devices[before];
            for (const it of itemsOnBoard()) {
              if (it.type === 'box' && it.device === before) {
                try { CraftBoard.run('update', { id: it.id, device: after }); } catch { /* gone */ }
              }
            }
          }
          changed = true;
        }
        if (r.vendor && !d.vendor) { d.vendor = r.vendor; changed = true; }
        // The other columns: the host name, the TTL, a comment, the filtered
        // ports, the packet loss and the proxy. The scan wins when it has one.
        for (const k of ['host', 'comments', 'filtered', 'proxy', 'netbios', 'web', 'http']) {
          if (r[k] && !d[k]) { d[k] = r[k]; changed = true; }
        }
        if (r.ttl && !d.ttl) { d.ttl = Number(r.ttl) || 0; changed = true; }
        if (r.loss && !Number.isFinite(Number(d.loss))) { d.loss = Number(r.loss); changed = true; }
        if (Array.isArray(r.ports) && r.ports.length) {
          const many = numsOf([...(d.ports || []), ...r.ports]);
          if (many.length !== (d.ports || []).length) { d.ports = many; changed = true; }
        }
        if (changed) hits += 1;
      }
      return hits;
    }

    function doImport(text, by, report, replaceNames = false, sourceName = 'Pasted rows') {
      const rows = parseRows(text);
      if (!rows.length) {
        report.textContent = 'No rows found. Each row needs an IPv4 address.';
        return;
      }
      if (!data || !data.devices) {
        report.textContent = 'No scan yet. Run a scan first, then the rows join the devices it knows.';
        return;
      }
      const devs = Object.values(data.devices).filter((d) => d && d.ip);
      const byIp = new Map(devs.map((d) => [String(d.ip), d]));
      const byMac = new Map();
      for (const d of devs) if (d.mac) byMac.set(macKey(d.mac), d);
      let joined = 0;
      let fresh = 0;
      const mergeRows = [];
      const map = readImport();
      for (const row of rows) {
        let d = by === 'mac' && row.mac ? byMac.get(macKey(row.mac)) : byIp.get(row.ip);
        if (!d && by === 'mac' && row.mac) d = byIp.get(row.ip);
        if (!d && by === 'ip' && row.mac) d = byMac.get(macKey(row.mac));
        if (d) joined += 1; else fresh += 1;
        const keep = map[row.ip] || {};
        const rec = {
          name: replaceNames ? (row.name || keep.name || '') : (keep.name || row.name || ''),
          force: Boolean(keep.force || replaceNames),
          mac: keep.mac || row.mac || '',
          vendor: keep.vendor || row.vendor || '',
          ports: numsOf([...(keep.ports || []), ...row.ports]),
          host: row.host || keep.host || '',
          ttl: row.ttl || keep.ttl || '',
          comments: row.comments || keep.comments || '',
          filtered: row.filtered || keep.filtered || '',
          loss: row.loss || keep.loss || '',
          proxy: row.proxy || keep.proxy || '',
          netbios: row.netbios || keep.netbios || '',
          web: row.web || keep.web || '',
          http: row.http || keep.http || '',
        };
        map[row.ip] = rec;
        if (rec.mac) map[macKey(rec.mac)] = rec;
        // What this row did, for the confirmation and the merge table.
        const it = d ? itemsOnBoard().find((x) => x.type === 'box' && x.device === keyOf(d)) : null;
        const fields = [];
        if (rec.name && (!d || rec.name !== d.name)) fields.push('name');
        if (rec.mac && (!d || !d.mac)) fields.push('MAC');
        if (rec.vendor && (!d || !d.vendor)) fields.push('maker');
        const havePorts = new Set((d && d.ports ? d.ports : []).map(Number));
        const addPorts = rec.ports.filter((p) => !havePorts.has(Number(p)));
        if (addPorts.length) fields.push(`+${addPorts.length} port${addPorts.length === 1 ? '' : 's'}`);
        for (const k of ['host', 'ttl', 'comments', 'filtered', 'loss', 'proxy', 'netbios', 'web', 'http']) {
          if (rec[k] && (!d || !d[k])) fields.push(k);
        }
        mergeRows.push({
          ip: row.ip,
          mac: rec.mac || row.mac || '',
          name: rec.name || (d ? nameOf(d) : '') || row.ip,
          icon: iconTypeOf(it, d),
          match: d ? (row.mac && byMac.get(macKey(row.mac)) === d ? 'MAC' : 'IP') : 'new',
          fields,
        });
      }
      saveImportMap(map);
      saveMerge({ at: Date.now(), rows: mergeRows });
      try {
        localStorage.setItem(IMPORT_LAST_KEY, JSON.stringify({
          at: Date.now(), file: sourceName, rows: rows.length, joined, fresh,
        }));
      } catch { /* blocked */ }
      log('in', `Import: ${rows.length} row${rows.length === 1 ? '' : 's'} · ${joined} joined · ${fresh} kept for the next scan`);
      if (importUi && importUi.last) importUi.last.textContent = lastImportText();
      if (importUi && importUi.merge) importUi.merge();
      applyImport();
      paint({ quiet: true }).catch(() => {});
      scheduleRefreshUi();
      if (!statusBox.hidden) drawStatus();
      report.textContent = `${rows.length} row${rows.length === 1 ? '' : 's'} read · ${joined} joined · ${fresh} kept for the next scan.`
        + ' The rows stay in this browser and go back after each poll.';
      say(`Import: ${joined} joined, ${fresh} kept.`);
    }

    // The parts the ribbon reaches for: the rows, the file, the join, the run.
    function importPanel() {
      const area = el('textarea', { class: 'nc-paste', rows: '4', placeholder: 'IP, name, MAC, ports — paste the rows here' });
      const file = el('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv,text/plain', 'aria-label': 'Import a file' });
      file.style.display = 'none';
      const fileLabel = el('label', { class: 'nc-filelabel', title: 'Choose a file' },
        iconSvg('open'), el('span', {}, 'Choose a file'), file);
      // A capture file: Wireshark in WebAssembly reads it in a worker, and the
      // rows land in the box above. The same join and the same preview apply.
      const capFile = el('input', { type: 'file', accept: '.pcap,.pcapng,.cap', 'aria-label': 'Choose a capture file' });
      capFile.style.display = 'none';
      const capLabel = el('label', { class: 'nc-filelabel', title: 'Read a capture file' },
        iconSvg('probe'), el('span', {}, 'Capture file'), capFile);
      const capNote = el('p', { class: 'nc-sub-note' });
      // The pairs of the last capture, kept so one press can draw them on the
      // map where both addresses already have a tile.
      let capLinks = [];
      const capDraw = el('button', { class: 'nc-word', hidden: true,
        title: 'Draw the busiest pairs of the capture as links',
        onclick: () => drawCaptureLinks() }, iconSvg('connect'), el('span', {}, 'Draw links'));
      const capNeed = el('div', { class: 'nc-capneeds' });
      const capSize = (n) => {
        const b = Number(n) || 0;
        if (b < 1024) return `${b} B`;
        if (b < 1024 * 1024) return `${Math.round(b / 1024)} kB`;
        if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
        return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
      };
      // Two services between the same pair are one line with two ports, not two
      // arrows on top of each other.
      const capGroups = () => {
        const map = new Map();
        for (const l of capLinks) {
          const key = [String(l.a), String(l.b)].sort().join('|');
          const g = map.get(key) || { a: l.a, b: l.b, ports: new Set(), bytes: 0, protos: new Set(), convs: 0 };
          if (Number(l.port) > 0) g.ports.add(Number(l.port));
          g.bytes += Number(l.bytes) || 0;
          g.convs += 1;
          for (const p of (Array.isArray(l.protos) ? l.protos : [])) g.protos.add(String(p));
          map.set(key, g);
        }
        return [...map.values()].map((g) => ({ ...g,
          ports: [...g.ports].sort((x, y) => x - y), protos: [...g.protos] }));
      };
      const drawCaptureLinks = () => {
        if (!capLinks.length) return say('Read a capture file first.', true);
        const byIp = new Map();
        for (const x of itemsOnBoard()) {
          if (x.type !== 'box' || !followed(x)) continue;
          const dev = deviceFor(x);
          if (dev && dev.ip) byIp.set(String(dev.ip), x);
        }
        const portsOn = (x) => new Set(((deviceFor(x) || {}).ports || []).map(Number));
        const pair = (one, two) => [one.id, two.id].sort().join('|');
        const have = new Set(itemsOnBoard().filter((a) => a.type === 'arrow' && a.from && a.to)
          .map((a) => [a.from, a.to].sort().join('|')));
        let drawn = 0;
        let known = 0;
        let missed = 0;
        for (const l of capGroups()) {
          const one = byIp.get(String(l.a));
          const two = byIp.get(String(l.b));
          if (!one || !two) { missed += 1; continue; }
          if (have.has(pair(one, two))) { known += 1; continue; }
          // The head points at the side that answers on more of the ports, so
          // the tail is the side that asked for them.
          const oneServes = l.ports.filter((p) => portsOn(one).has(p)).length;
          const twoServes = l.ports.filter((p) => portsOn(two).has(p)).length;
          const from = oneServes >= twoServes ? two : one;
          const to = from === one ? two : one;
          const portText = l.ports.length ? `port ${l.ports.join(', ')} · ` : '';
          const proto = l.protos.length ? ` · ${l.protos.join('/')}` : '';
          try {
            CraftBoard.run('connect', { from: from.id, to: to.id, line: 'straight', dash: 'dotted',
              color: '#7a7974', label: `${portText}${capSize(l.bytes)}${proto}` });
            have.add(pair(from, to));
            drawn += 1;
          } catch { /* gone */ }
        }
        if (drawn) paint({ quiet: true }).catch(() => {});
        scheduleRefreshUi();
        if (drawn) log('out', `Capture: drew ${drawn} link${drawn === 1 ? '' : 's'} on the map`);
        const said = [];
        if (drawn) said.push(`Drew ${drawn} capture link${drawn === 1 ? '' : 's'}. Undo takes back one at a time.`);
        if (known) said.push(`${known} pair${known === 1 ? ' is' : 's are'} already linked.`);
        if (missed) said.push(`${missed} pair${missed === 1 ? ' has' : 's have'} no tile on the map.`);
        say(said.join(' ') || 'No pair of this capture has two tiles on the map.', !drawn && missed > 0);
      };
      // A capture shows traffic, not a need. This asks before it writes one, and
      // stores the answer as a said fact (`why: from a capture`).
      const drawCaptureNeeds = () => {
        capNeed.replaceChildren();
        if (!capLinks.length) return;
        const byIp = new Map();
        for (const x of itemsOnBoard()) {
          if (x.type !== 'box' || !followed(x)) continue;
          const dev = deviceFor(x);
          if (dev && dev.ip) byIp.set(String(dev.ip), x);
        }
        const portsOn = (x) => new Set(((deviceFor(x) || {}).ports || []).map(Number));
        const pairs = capGroups().filter((g) => byIp.has(String(g.a)) && byIp.has(String(g.b))).slice(0, 4);
        if (!pairs.length) return;
        const name = (x) => { const dev = deviceFor(x); return dev ? nameOf(dev) : 'a tile'; };
        capNeed.append(el('p', { class: 'nc-more' }, 'Make a need from a pair. A capture is one moment, so NetCraft asks before it writes one.'));
        for (const g of pairs) {
          const one = byIp.get(String(g.a));
          const two = byIp.get(String(g.b));
          const port = g.ports[0] || 0;
          const oneServes = g.ports.filter((p) => portsOn(one).has(p)).length;
          const twoServes = g.ports.filter((p) => portsOn(two).has(p)).length;
          // The tail needs; the head answers. So the tail is the side that
          // serves fewer of these ports.
          const from = oneServes >= twoServes ? two : one;
          const to = from === one ? two : one;
          const said = itemsOnBoard().some((a) => a.type === 'arrow' && a.dep
            && [a.from, a.to].sort().join('|') === [from.id, to.id].sort().join('|')
            && Number(a.port) === Number(port));
          capNeed.append(el('div', { class: 'nc-capneed' },
            el('span', {}, `${name(from)} → ${name(to)}${port ? ` · port ${port}` : ''}`),
            el('button', { class: 'nc-word', disabled: said,
              title: said ? `${name(from)} already needs this port on ${name(to)}`
                : `Say that ${name(from)} needs ${port ? `port ${port} on ` : ''}${name(to)}`,
              onclick: async () => {
                const q = `Say that ${name(from)} needs ${port ? `port ${port} on ` : ''}${name(to)}? A capture is one moment, not a need. This answer is stored as your words.`;
                if (!(await ncConfirm(q, 'It needs it'))) return;
                try {
                  CraftBoard.run('connect', { from: from.id, to: to.id, dep: true, line: 'orthogonal',
                    color: '#8a5a2b', label: `needs ${port || 'a service'}`, source: 'said',
                    ...(port ? { port } : {}), why: 'from a capture' });
                } catch (e) { return say(`Could not add the need: ${e.message}`, true); }
                paint({ quiet: true }).catch(() => {});
                scheduleRefreshUi();
                log('out', `Needs: ${name(from)} needs ${port || 'a service'} on ${name(to)} · said from a capture`);
                drawCaptureNeeds();
                say(`${name(from)} now needs ${port || 'a service'} on ${name(to)}. Undo takes it back.`);
              } }, iconSvg('connect'), el('span', {}, said ? 'Said' : 'Needs…'))));
        }
      };
      // The name of the capture that filled the box. A person typing in the box
      // clears it again, so the history names the right source.
      let sourceLabel = '';
      area.addEventListener('input', (ev) => { if (ev.isTrusted) sourceLabel = ''; });
      capFile.addEventListener('change', async () => {
        const f = capFile.files && capFile.files[0];
        if (!f) return;
        capNote.textContent = `Reading ${f.name}…`;
        try {
          const { runCapture } = await import('./capture.js');
          const res = await runCapture(f, (t) => { capNote.textContent = t; });
          capLinks = [];
          capDraw.hidden = true;
          capNeed.replaceChildren();
          if (!res.rows.length) {
            capNote.textContent = 'The capture has no TCP or UDP conversation.';
            return;
          }
          area.value = res.csv;
          area.dispatchEvent(new Event('input', { bubbles: true }));
          sourceLabel = `Capture ${f.name}`;
          const pairs = res.linksText.length
            ? ` Busiest pairs: ${res.linksText.slice(0, 3).join(' · ')}` : '';
          capNote.textContent = `${res.line}, ${res.convs} conversation${res.convs === 1 ? '' : 's'}.${pairs}`;
          log('in', `Capture: ${f.name} · ${res.line} · ${res.convs} conversation${res.convs === 1 ? '' : 's'}`);
          capLinks = Array.isArray(res.links) ? res.links : [];
          if (capLinks.length) {
            const pairs = capGroups().length;
            capDraw.hidden = false;
            capDraw.querySelector('span').textContent = `Draw ${pairs} link${pairs === 1 ? '' : 's'}`;
            capDraw.title = `Draw the ${pairs} busiest pairs as links between the tiles on the map`;
            capDraw.setAttribute('aria-label', capDraw.title);
          }
          drawCaptureNeeds();
          report.textContent = `Read ${f.name}: ${res.line}. The rows are in the box; press Import.`;
          say(`Capture read: ${res.line}.`);
        } catch (e) {
          capLinks = [];
          capDraw.hidden = true;
          capNeed.replaceChildren();
          log('err', `Capture: ${e.message}`);
          capNote.textContent = `Could not read the capture: ${e.message}`;
        } finally { capFile.value = ''; }
      });
      const bySel = el('select', { 'aria-label': 'Which field finds a device' },
        el('option', { value: 'ip' }, 'Match on IP address'),
        el('option', { value: 'mac' }, 'Match on MAC address'));
      const report = el('p', { class: 'nc-more' }, 'The report shows here after an import.');
      const forceIn = el('input', { type: 'checkbox' });
      // The preview shows what NetCraft read, before any row joins a device.
      const preview = el('div', { class: 'nc-imp-preview' });
      const last = el('p', { class: 'nc-more nc-last' }, lastImportText());
      let previewTimer = 0;
      let importButton = null;
      // The device a row would join, by the same rule the import uses.
      const deviceForRow = (row) => {
        const devs = data && data.devices ? Object.values(data.devices).filter((x) => x && x.ip) : [];
        const byIp = new Map(devs.map((x) => [String(x.ip), x]));
        const byMac = new Map();
        for (const x of devs) if (x.mac) byMac.set(macKey(x.mac), x);
        const by = bySel.value;
        let dev = by === 'mac' && row.mac ? byMac.get(macKey(row.mac)) : byIp.get(row.ip);
        if (!dev && by === 'mac' && row.mac) dev = byIp.get(row.ip);
        if (!dev && by === 'ip' && row.mac) dev = byMac.get(macKey(row.mac));
        return dev || null;
      };
      // What the row would change on that device. Nothing joins here.
      const changeOf = (row) => {
        const dev = deviceForRow(row);
        if (!dev) return { text: 'Not on the map', name: 0, mac: 0, ports: 0 };
        const bits = [];
        let name = 0;
        let mac = 0;
        let ports = 0;
        const current = String(dev.name || '');
        if (row.name && row.name !== current && (forceIn.checked || !current)) {
          bits.push(`Name → ${row.name}`);
          name = 1;
        }
        if (row.mac && !dev.mac) { bits.push('MAC added'); mac = 1; }
        const have = new Set((dev.ports || []).map(Number));
        const add = (row.ports || []).filter((p) => !have.has(Number(p)));
        if (add.length) { bits.push(`+${add.length} port${add.length === 1 ? '' : 's'}`); ports = add.length; }
        return { text: bits.join(' · ') || 'No change', name, mac, ports };
      };
      const drawPreview = () => {
        const rows = parseRows(area.value);
        const withIp = rows.filter((r) => r.ip).length;
        let names = 0;
        let macs = 0;
        let ports = 0;
        const changes = rows.map((r) => {
          const c = changeOf(r);
          names += c.name;
          macs += c.mac;
          ports += c.ports;
          return { r, c };
        });
        const extraRows = changes.filter(({ r }) => r.extra).length;
        const badMacs = changes.filter(({ r }) => r.macBad).length;
        // The button says how many rows it will read.
        if (importButton) {
          // The button is a mark, so the count sits in its corner and the name
          // of the press goes to the hover.
          const label = rows.length
            ? `Import ${rows.length} row${rows.length === 1 ? '' : 's'}`
            : 'Import rows';
          importButton.title = label;
          importButton.setAttribute('aria-label', label);
          let nEl = importButton.querySelector('.nc-n');
          if (rows.length) {
            if (!nEl) { nEl = el('i', { class: 'nc-n' }); importButton.append(nEl); }
            nEl.textContent = String(rows.length);
          } else if (nEl) nEl.remove();
        }
        const notes = [];
        if (extraRows) notes.push(`${extraRows} with extra cell${extraRows === 1 ? '' : 's'}`);
        if (badMacs) notes.push(`${badMacs} MAC value${badMacs === 1 ? '' : 's'} rejected`);
        const nodes = [
          el('div', { class: 'nc-imp-line' },
            `${rows.length} row${rows.length === 1 ? '' : 's'} read, ${withIp} with an address · `
            + `${names} name change${names === 1 ? '' : 's'}, ${macs} MAC add${macs === 1 ? '' : 's'}, ${ports} port add${ports === 1 ? '' : 's'}`,
            notes.length ? el('span', { class: 'warn-count' }, ` · ${notes.join(' · ')}`) : ''),
          el('div', { class: 'nc-imp-row nc-imp-head' }, el('span', {}, 'Address'), el('span', {}, 'Name'),
            el('span', {}, 'MAC'), el('span', {}, 'Ports'), el('span', {}, 'Change'), el('span', {})),
        ];
        for (const { r, c } of changes.slice(0, 8)) {
          const warn = [];
          if (r.extra) warn.push(`This row has ${r.extra} more cell${r.extra === 1 ? '' : 's'} than the header.`);
          if (r.macBad) warn.push(`Not a MAC: “${r.macBad}”. It is left out.`);
          nodes.push(el('div', { class: `nc-imp-row${warn.length ? ' has-warn' : ''}` },
            el('span', {}, r.ip || 'no address'),
            el('span', {}, r.name || '—'),
            el('span', {}, r.mac || '—'),
            el('span', {}, (r.ports || []).slice(0, 5).join(' ') || '—'),
            el('span', { class: 'chg', title: c.text }, c.text),
            el('span', { class: 'warn', title: warn.join(' '), 'aria-label': warn.join(' ') }, warn.length ? '⚠' : '')));
        }
        // The preview is a card of its own: a line, a corner and padding, so the
        // rows do not run to the edge of the window.
        preview.replaceChildren(el('div', { class: 'nc-imp-box' }, ...nodes));
      };
      const queuePreview = () => {
        clearTimeout(previewTimer);
        previewTimer = setTimeout(drawPreview, 250);
      };
      const go = markify(el('button', { onclick: () => doImport(area.value, bySel.value, report, forceIn.checked,
        sourceLabel || 'Pasted rows') }, 'Import rows'), 'import', 'Import rows');
      importButton = go;
      area.addEventListener('input', queuePreview);
      bySel.addEventListener('change', drawPreview);
      forceIn.addEventListener('change', drawPreview);
      drawPreview();
      const clearBtn = el('button', { onclick: () => {
        saveImportMap({});
        report.textContent = 'The imported rows are gone. The next poll shows the scan alone.';
        paint({ quiet: true }).catch(() => {});
      } }, 'Clear imported rows');
      markify(clearBtn, 'clear', 'Clear the imported rows');
      // The confirmation of the merge: the first rows, then the full table.
      const mergeBox = el('div', { class: 'nc-merge-box' });
      const drawMergeBox = () => {
        const m = readMerge();
        const rows = (m.rows || []).slice(0, 6);
        if (!rows.length) { mergeBox.replaceChildren(); return; }
        mergeBox.replaceChildren(
          el('h5', {}, 'What merged'),
          ...rows.map((r) => el('div', { class: 'nc-merge-line' },
            el('span', { class: 'nc-mt-ico' }, iconUrl(r.icon) ? el('img', { src: iconUrl(r.icon), alt: '' }) : el('i', {})),
            el('b', {}, r.name || r.ip),
            el('span', {}, `${r.ip} · ${r.match}`),
            el('i', {}, (r.fields || []).map(fieldWord).join(', ') || 'no change'))),
          markify(el('button', { onclick: () => { drawMerge(); openWindow('merge'); } }, 'Open the merge table'),
            'merge', 'Open the merge table'));
      };
      drawMergeBox();
      importUi = { area, file, bySel, report, last, go, forceIn, clear: clearBtn, merge: drawMergeBox };
      file.addEventListener('change', () => {
        const f = file.files && file.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          area.value = String(reader.result || '').slice(0, 400000);
          drawPreview();
          doImport(area.value, bySel.value, report, forceIn.checked, f.name);
        };
        reader.onerror = () => { report.textContent = 'Could not read that file.'; };
        reader.readAsText(f);
      });
      return el('details', { class: 'nc-disp' },
        el('summary', {}, 'Import from another scanner'),
        el('p', { class: 'nc-more' }, 'Paste the export of Angry IP Scanner or another tool, or choose the file. NetCraft reads the address, the host name, the MAC, the maker, the open ports, the TTL, a comment, the filtered ports, the packet loss and the HTTP proxy. CSV, tab rows and plain rows all work.'),
        last,
        area,
        preview,
        el('label', { class: 'nc-type' }, el('span', {}, 'Join by'), bySel),
        el('label', { class: 'nc-hint' }, forceIn, ' Replace the names the scan already has'),
        // The file picker is the browser's own button. A label with a mark
        // takes its place: one press opens the picker.
        el('div', { class: 'nc-row' }, go, fileLabel, capLabel),
        el('div', { class: 'nc-row' }, capDraw),
        capNeed,
        capNote,
        el('div', { class: 'nc-row' }, clearBtn),
        report,
        mergeBox);
    }

    // The app's right-click menu asks every feature for rows of its own.
    document.addEventListener('craft:menu', (e) => {
      const detail = e.detail || {};
      const { groups, items } = detail;
      if (!Array.isArray(groups) || !Array.isArray(items) || items.length !== 1) return;
      const it = items[0];
      // A connector can be split into parts, take a cable point, or snap again.
      if (it && it.type === 'arrow') {
        const bend = CraftBoard.bend;
        const bends = bend ? bend.of(it.id).length : 0;
        groups.push([
          { label: 'Add a bend here', action: () => bend && bend.add(it.id, detail.point) },
          { label: 'Route through a point…', action: () => armRoutePick(it.id) },
          ...(bends ? [{ label: `Remove the ${bends} bend${bends === 1 ? '' : 's'}`, action: () => bend.clear(it.id) }] : []),
        ]);
        return;
      }
      // A pin: a dowel a line can pass through. The pin can be picked first.
      // The flag is the truth; the title is only a fallback for older pins.
      if (it && it.type === 'box' && (it.pin === true || it.title === 'Pin')) {
        groups.push([
          { label: 'Route a line through this pin…', action: () => armLinePick(it.id) },
        ]);
        return;
      }
      if (!it || it.type !== 'box' || !it.device) return;
      const d = deviceFor(it);
      if (!d) return;
      const ip = String(d.ip || '');
      detail.title = `Device · ${it.title || nameOf(d)}`;
      // Start here: the four things a device tile is most likely to want.
      groups.unshift({ kind: 'quick', items: [
        { ico: '✎', short: 'Name', label: 'Write the name', action: () => openNameEditor(it, d) },
        { ico: '▤', short: 'Device', label: 'Open the device card', action: () => openDevice(it.id) },
        { ico: '⌕', short: 'Scan', label: 'Scan this device…', action: () => askScan(it, d) },
        { ico: '⇢', short: 'Link', label: 'Connect to a system', action: () => pickConnect(it, d) },
        { ico: '⇱', short: 'Fan', label: 'Fan out the wires…', action: () => openFan(it.id) },
      ] });
      const ports = (Array.isArray(d.ports) ? d.ports : []).slice(0, 6);
      groups.push([
        ...ports.map((port) => ({
          label: `Open ${port} · ${serviceFor(port).name}`,
          action: () => openService(it, d, port),
        })),
        { label: 'Open another port…', action: () => pickPort(it, d) },
      ]);
      groups.push([
        { label: 'Standard size…', ico: '⤢', action: () => {
          try { CraftBoard.run('select', { ids: [it.id] }); } catch { /* older board */ }
          openSize();
        } },
        { label: it.sizeLocked ? 'Unlock the size' : 'Lock the size', ico: '🔒', action: () => toggleSizeLock(it) },
        { label: 'Copy to board…', ico: '⇥', action: () => openCopyBoard([it.id]) },
        { label: 'Badges…', ico: '▦', action: () => openDevice(it.id, 'badges') },
        { label: 'Pin', ico: '⚲', action: () => addPin() },
        { label: `Copy ${ip || 'the name'}`, ico: '⧉', action: () => copyText(ip || nameOf(d)) },
        { label: 'Properties…', ico: '▤', action: () => openProps() },
        { label: 'Network status…', ico: '▥', action: () => openStatus() },
      ]);
    });

    // ------------------------------------------------------- bends and cable points
    // A line can pass through a point of its own. The person picks the line,
    // then clicks the object the line must go through: a cable tray, a bundle,
    // a patch point. The line follows that object from then on.
    let routePick = null;

    function armRoutePick(linkId) {
      endLinePick();
      routePick = linkId;
      document.body.classList.add('nc-picking');
      say('Click the object the line must go through. Escape stops.');
    }

    function endRoutePick() {
      routePick = null;
      document.body.classList.remove('nc-picking');
    }

    document.addEventListener('pointerdown', (e) => {
      if (!routePick) return;
      const target = e.target instanceof Element ? e.target.closest('.box, .note') : null;
      if (!target) return;
      const obj = itemsOnBoard().find((x) => x.id === target.dataset.id);
      if (!obj) return;
      e.preventDefault();
      e.stopPropagation();
      const link = routePick;
      endRoutePick();
      try {
        CraftBoard.bend.routeThrough(link, obj.id);
        say(`The line goes through ${obj.title || 'that point'}. Move the point and the line follows.`);
      } catch (err) {
        say(`Could not route the line: ${err.message}`, true);
      }
    }, true);

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !routePick) return;
      endRoutePick();
      say('No point picked.');
    });

    // A pin: a small dowel a line can pass through, or end on. It has the four
    // sides a connector can take (left, right, top, bottom), so a run can leave
    // it in the direction that keeps the map tidy.
    const PIN_SIZE = 22;
    function addPin(near) {
      const v = readView() || { x: 0, y: 0, scale: 1 };
      const host = stage || document.body;
      const w = host.clientWidth || 800;
      const h = host.clientHeight || 600;
      // From an object, the pin sits beside it, at the middle of its right side.
      // From the panel or a key, it lands in the middle of the view.
      const box = near && Number.isFinite(near.x)
        ? { x: near.x + (near.w || 0) + 26, y: near.y + (near.h || 0) / 2 - PIN_SIZE / 2 }
        : { x: Math.round((w / 2 - (v.x || 0)) / (v.scale || 1)) - PIN_SIZE / 2,
          y: Math.round((h / 2 - (v.y || 0)) / (v.scale || 1)) - PIN_SIZE / 2 };
      const x = box.x;
      const y = box.y;
      try {
        CraftBoard.run('add', {
          type: 'box', shape: 'pin', pin: true, x, y, w: PIN_SIZE, h: PIN_SIZE,
          fill: '#f6f1e4', stroke: '#6b5a3e', strokeWidth: 2, title: 'Pin', label: '',
        });
      } catch (e) {
        say(`Could not add the pin: ${e.message}`, true);
        return;
      }
      // The new pin takes the selection; put it back so the properties stay.
      if (near) { try { CraftBoard.run('select', { ids: [near.id] }); } catch { /* older board */ } }
      say('Pin added. Right-click a line and choose Route through a point…, or right-click the pin and choose Route a line through this pin…');
      scheduleRefreshUi();
    }

    // The other way round: pick the pin first, then the line.
    let linePick = null;
    function armLinePick(pinId) {
      endRoutePick();
      linePick = pinId;
      document.body.classList.add('nc-picking');
      say('Click the line that must pass through this pin. Escape stops.');
    }
    function endLinePick() {
      linePick = null;
      document.body.classList.remove('nc-picking');
    }
    document.addEventListener('pointerdown', (e) => {
      if (!linePick) return;
      const hit = e.target instanceof Element ? e.target.closest('[data-link]') : null;
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      const pin = linePick;
      endLinePick();
      try {
        CraftBoard.bend.routeThrough(hit.dataset.link, pin);
        say('The line passes through the pin. Move the pin and the line follows.');
      } catch (err) {
        say(`Could not route the line: ${err.message}`, true);
      }
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !linePick) return;
      endLinePick();
      say('No line picked.');
    });

    // ------------------------------------------------------------- fan out
    // A switch can carry more wires than a map can show. Fan out puts one
    // device in the middle and sends every wire to the outside, so each wire is
    // easy to pick, read and disconnect. It is a view: the board does not change
    // until a person disconnects a wire.
    let fanId = '';
    let fanPick = '';
    const fan = el('div', { id: 'nc-fan', hidden: true, 'aria-label': 'Fan out the wires' });
    document.body.append(fan);

    function fanLinks(id) {
      return itemsOnBoard().filter((it) => it.type === 'arrow' && (it.from === id || it.to === id));
    }

    function openFan(id) {
      const it = itemsOnBoard().find((x) => x.id === id);
      const d = it && deviceFor(it);
      if (!it || !d) return say('Select a device tile first.', true);
      fanId = id;
      fanPick = '';
      fan.hidden = false;
      document.body.classList.add('nc-fanning');
      drawFan();
    }

    function closeFan() {
      fan.hidden = true;
      fanId = '';
      fanPick = '';
      document.body.classList.remove('nc-fanning');
    }

    function drawFan() {
      const it = itemsOnBoard().find((x) => x.id === fanId);
      const d = it && deviceFor(it);
      if (!it || !d) return closeFan();
      const links = fanLinks(fanId);
      const W = Math.max(560, Math.min(window.innerWidth - 32, 1180));
      const H = Math.max(420, Math.min(window.innerHeight - 32, 820));
      const cx = W / 2;
      const cy = H / 2;
      const cardW = 220;
      const cardH = 104;
      const radius = Math.min(W, H) / 2 - 64;
      const rows = links.map((a) => {
        const otherId = a.from === fanId ? a.to : a.from;
        const other = itemsOnBoard().find((x) => x.id === otherId);
        const od = other ? deviceFor(other) : null;
        const port = a.from === fanId ? a.fromPort : a.toPort;
        const angle = other
          ? Math.atan2((other.y + (other.h || 0) / 2) - (it.y + it.h / 2), (other.x + (other.w || 0) / 2) - (it.x + it.w / 2))
          : 0;
        return { a, other, od, port, angle, name: od ? nameOf(od) : 'not on the map' };
      }).sort((p, q) => p.angle - q.angle);
      // Even steps around the circle, in the order of the map, so the fan reads
      // like a patch panel and no two wires land on each other.
      const step = (Math.PI * 2) / Math.max(rows.length, 1);
      rows.forEach((r, i) => { r.at = -Math.PI / 2 + i * step; });

      const head = el('div', { class: 'nc-fan-head' },
        el('b', {}, it.title || nameOf(d)),
        el('span', { class: 'nc-fan-sub' }, `${d.ip} · ${links.length} wire${links.length === 1 ? '' : 's'}`),
        dbg('nc-fan'),
        el('button', { class: 'nc-fan-x', title: 'Close', onclick: closeFan }, '×'));
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'nc-fan-svg');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('width', String(W));
      svg.setAttribute('height', String(H));
      const card = el('div', { class: 'nc-fan-card', title: deviceHint(d, it), style: { width: `${cardW}px`, height: `${cardH}px` } },
        el('b', {}, it.title || nameOf(d)),
        el('span', {}, d.ip),
        el('span', { class: 'nc-fan-ports' }, (d.ports || []).length ? (d.ports || []).join(' ') : 'no open ports'));
      const labels = el('div', { class: 'nc-fan-labels' });
      for (const r of rows) {
        const ux = Math.cos(r.at);
        const uy = Math.sin(r.at);
        // The wire starts on the card edge and ends on the ring.
        const sx = cx + ux * (cardW / 2 + 6);
        const sy = cy + uy * (cardH / 2 + 6);
        const ex = cx + ux * radius;
        const ey = cy + uy * radius;
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        line.setAttribute('d', `M${Math.round(sx)} ${Math.round(sy)} L${Math.round(ex)} ${Math.round(ey)}`);
        line.setAttribute('class', 'nc-fan-wire' + (fanPick === r.a.id ? ' on' : ''));
        const hit = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        hit.setAttribute('d', line.getAttribute('d'));
        hit.setAttribute('class', 'nc-fan-hit');
        hit.addEventListener('click', () => { fanPick = r.a.id; drawFan(); });
        svg.append(line, hit);
        const label = el('button', { class: 'nc-fan-label' + (fanPick === r.a.id ? ' on' : ''),
          style: { left: `${Math.round(ex)}px`, top: `${Math.round(ey)}px` },
          title: r.od ? `${deviceHint(r.od, r.other)}\n\nPick this wire` : 'Pick this wire',
          onclick: () => { fanPick = r.a.id; drawFan(); } },
        el('b', {}, r.name),
        el('span', {}, r.port ? `port ${String(r.port).replace(/^p:/, '')}` : 'auto'));
        labels.append(label);
      }
      const picked = rows.find((r) => r.a.id === fanPick);
      const bar = el('div', { class: 'nc-fan-bar' },
        picked
          ? [
            el('span', {}, `Wire to ${picked.name}${picked.port ? ` · port ${String(picked.port).replace(/^p:/, '')}` : ''}`),
            markify(el('button', { class: 'main', onclick: () => {
              try { CraftBoard.run('rm', { ids: [picked.a.id] }); } catch (e) { return say(`Could not disconnect: ${e.message}`, true); }
              fanPick = '';
              say('Wire disconnected. Undo puts it back.');
              drawFan();
            } }, 'Disconnect'), 'forget', 'Disconnect the wire'),
            markify(el('button', { onclick: () => {
              if (picked.other) { try { CraftBoard.run('select', { ids: [picked.other.id] }); } catch { /* gone */ } }
              closeFan();
            } }, 'Open the other end'), 'external', 'Open the other end'),
            markify(el('button', { onclick: closeFan }, 'Close'), 'close', 'Close the fan'),
          ]
          : [el('span', {}, links.length ? 'Pick a wire to disconnect it or open its other end.' : 'This device has no wires yet.')]);
      fan.replaceChildren(head, el('div', { class: 'nc-fan-stage', style: { width: `${W}px`, height: `${H}px` } }, svg, card, labels), bar);
    }

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!fan.hidden) closeFan();
      if (!scanAsk.hidden) closeScanAsk();
    });

    // ---------------------------------------------------------- the scrollbars
    // A drag on the board does not always take. These two bars move the view
    // the same way, and the thumbs show how much of the map is out of sight.
    const BAR = 10;
    const PAD = 240; // world pixels you can scroll past the content
    const stage = document.querySelector('#stage');
    const thumbX = el('div', { class: 'nc-thumb' });
    const thumbY = el('div', { class: 'nc-thumb' });
    const barX = el('div', { id: 'nc-bar-x', title: 'Scroll left and right' }, thumbX);
    const barY = el('div', { id: 'nc-bar-y', title: 'Scroll up and down' }, thumbY);
    if (stage) stage.append(barX, barY);

    const readView = () => {
      try { return CraftBoard.run('view'); } catch { return null; }
    };

    function contentBounds() {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const it of itemsOnBoard()) {
        const x = Number(it.x), y = Number(it.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const w = Number(it.w) || 0, h = Number(it.h) || 0;
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h);
      }
      if (!Number.isFinite(minX)) return null;
      return { minX, minY, maxX, maxY };
    }

    function syncBars() {
      if (!stage) return;
      const v = readView();
      if (!v) return;
      const b = contentBounds() || { minX: 0, minY: 0, maxX: stage.clientWidth, maxY: stage.clientHeight };
      const vpW = Math.max(60, stage.clientWidth - BAR);
      const vpH = Math.max(60, stage.clientHeight - BAR);
      const contentW = (b.maxX - b.minX + PAD * 2) * v.scale;
      const contentH = (b.maxY - b.minY + PAD * 2) * v.scale;
      const scrollW = Math.max(0, contentW - vpW);
      const scrollH = Math.max(0, contentH - vpH);
      // The bars move the map even when it all fits: a panel or the shapes dock
      // can sit over the middle, and the map must still move aside.
      const extraW = Math.max(140, vpW * 0.5);
      const extraH = Math.max(140, vpH * 0.5);
      const loW = -extraW, hiW = Math.max(0, contentW - vpW) + extraW;
      const loH = -extraH, hiH = Math.max(0, contentH - vpH) + extraH;
      const travelW = hiW - loW;
      const travelH = hiH - loH;
      const offX = Math.min(hiW, Math.max(loW, -v.x - (b.minX - PAD) * v.scale));
      const offY = Math.min(hiH, Math.max(loH, -v.y - (b.minY - PAD) * v.scale));
      for (const [bar, lo, hi, off, min, vp] of [[barX, loW, hiW, offX, b.minX, vpW], [barY, loH, hiH, offY, b.minY, vpH]]) {
        bar.dataset.lo = lo;
        bar.dataset.hi = hi;
        bar.dataset.scroll = hi - lo;
        bar.dataset.offset = off;
        bar.dataset.min = min;
        bar.dataset.scale = v.scale;
        bar.dataset.vp = vp;
      }
      const trackX = barX.clientWidth;
      const trackY = barY.clientHeight;
      const sizeX = Math.max(28, (trackX * vpW) / (travelW + vpW));
      const sizeY = Math.max(28, (trackY * vpH) / (travelH + vpH));
      thumbX.style.width = `${Math.round(sizeX)}px`;
      thumbX.style.transform = `translateX(${Math.round((trackX - sizeX) * ((offX - loW) / travelW))}px)`;
      thumbY.style.height = `${Math.round(sizeY)}px`;
      thumbY.style.transform = `translateY(${Math.round((trackY - sizeY) * ((offY - loH) / travelH))}px)`;
    }

    // Put the view so that `offset` screen pixels of the content are out of sight.
    function setOffset(axis, offset) {
      const bar = axis === 'x' ? barX : barY;
      const lo = Number(bar.dataset.lo) || 0;
      const hi = Number(bar.dataset.hi) || 0;
      const scale = Number(bar.dataset.scale) || 1;
      const min = Number(bar.dataset.min) || 0;
      const v = readView();
      if (!v) return;
      const off = Math.min(hi, Math.max(lo, offset));
      const next = -off - (min - PAD) * scale;
      try { CraftBoard.run('view', axis === 'x' ? { x: next } : { y: next }); } catch { /* not ready */ }
      syncBars();
    }

    let barDrag = null;
    function barMove(e) {
      if (!barDrag) return;
      e.preventDefault();
      const pos = barDrag.axis === 'x' ? e.clientX : e.clientY;
      setOffset(barDrag.axis, barDrag.offset + (pos - barDrag.start) * barDrag.ratio);
    }
    function barUp() {
      barDrag = null;
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', barMove, true);
      window.removeEventListener('pointerup', barUp, true);
    }

    function barDown(axis) {
      return (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const bar = axis === 'x' ? barX : barY;
        const thumb = axis === 'x' ? thumbX : thumbY;
        const scroll = Number(bar.dataset.scroll) || 1;
        const lo = Number(bar.dataset.lo) || 0;
        const track = axis === 'x' ? bar.clientWidth : bar.clientHeight;
        const size = axis === 'x' ? thumb.offsetWidth : thumb.offsetHeight;
        const offset = Number(bar.dataset.offset) || 0;
        if (e.target !== thumb) {
          // A press on the track moves most of one screen, toward the press.
          const rect = bar.getBoundingClientRect();
          const at = (axis === 'x' ? e.clientX - rect.left : e.clientY - rect.top);
          const thumbPos = (track - size) * ((offset - lo) / scroll);
          const page = (Number(bar.dataset.vp) || track) * 0.75;
          setOffset(axis, offset + (at < thumbPos ? -page : page));
          return;
        }
        barDrag = { axis, start: axis === 'x' ? e.clientX : e.clientY, offset, ratio: scroll / Math.max(1, track - size) };
        document.body.style.cursor = 'grabbing';
        window.addEventListener('pointermove', barMove, true);
        window.addEventListener('pointerup', barUp, true);
      };
    }

    barX.addEventListener('pointerdown', barDown('x'));
    barY.addEventListener('pointerdown', barDown('y'));
    // The bars sit on the stage; the stage must not start a pan or a marquee.
    for (const bar of [barX, barY]) bar.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.addEventListener('wbcraft:change', syncBars);
    window.addEventListener('resize', syncBars);
    setInterval(syncBars, 400);

    let spokeAt = 0;
    const say = (text, bad = false) => {
      spokeAt = Date.now();
      state.textContent = text;
      state.className = 'nc-state' + (bad ? ' nc-bad' : '');
    };
    const setDot = (kind) => { dot.style.background = (SKIN[kind] || SKIN.stale).stroke; };

    const boardId = () => {
      try { return CraftBoard.run('info').board.id; } catch { return 'board'; }
    };
    const itemsOnBoard = () => {
      try { return CraftBoard.run('items') || []; } catch { return []; }
    };
    const followed = (it) => (it && it.type === 'box' && typeof it.device === 'string' ? it.device : '');

  // Every tile keeps the whole record of its device, not only the key. The map
  // uses what it needs; the record stays true to the network, and stays when
  // the server is away. The scan is the source; a poll writes the record on the
  // tile through `status`, so it changes no undo step.
  function factsFor(d, old) {
    const st = stateOf(d);
    const now = Date.now();
    const f = {
      ip: d.ip,
      state: st,
      // When the state began. A poll that sees the same state keeps the time.
      since: old && old.state === st && old.since ? old.since : now,
      events: [],
      name: d.name || '',
      ptr: d.ptr || '',
      mac: d.mac || '',
      vendor: d.vendor || '',
      // The host name and the other columns a scanner can give. A name a person
      // wrote stays when the scan has none.
      host: d.host || d.hostname || (old && old.host) || '',
      ttl: Number(d.ttl) > 0 ? Math.round(Number(d.ttl)) : 0,
      comments: d.comments || '',
      filtered: d.filtered || '',
      loss: Number.isFinite(Number(d.loss)) ? Number(d.loss) : 0,
      proxy: d.proxy || '',
      netbios: d.netbios || '',
      web: d.web || '',
      http: d.http || '',
      v6: (d.v6 || []).map((v) => ({ a: String((v && v.a) || ''), eui: v && v.eui === true })).filter((v) => v.a),
      ports: Array.isArray(d.ports) ? d.ports.slice(0, 128) : [],
      alive: d.alive === true,
      last: Number(d.last) || 0,
      at: Number(data && data.at) || 0,
      range: (data && data.range) || '',
    };
    if (d.status) {
      f.status = { ok: d.status.ok !== false, up24: d.status.up24 ?? null, up7: d.status.up7 ?? null };
      if (Array.isArray(d.status.checks)) f.checks = d.status.checks.filter((c) => typeof c === 'string' && c).slice(0, 8);
      if (typeof d.status.why === 'string' && d.status.why) f.why = d.status.why.slice(0, 120);
    }
    // The last few state changes, so the card can show what happened.
    const past = (old && Array.isArray(old.events) ? old.events : []).filter((e) => e && typeof e.state === 'string');
    f.events = (old && old.state === st ? past : [...past, { state: st, at: now }]).slice(-6);
    return f;
  }

  const sameFacts = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);

  // The live device, or the record the tile carries when there is no scan.
  function deviceFor(it) {
    const key = followed(it);
    if (!key) return null;
    const live = data ? Object.values(data.devices || {}).find((x) => keyOf(x) === key) : null;
    if (live) return live;
    const f = it && it.facts;
    if (!f || !f.ip) return null;
    return { ...f, stored: true };
  }

    let job = null; // the scan the server is working on, if any
    const running = () => Boolean(job && job.state === 'run');

    // A tile is tall enough for five lines: name, IPv4, MAC, IPv6 and ports.
    // TILE_H_OLD is the height of tiles made before those lines existed.
    // 22 columns make a square-ish block: a /24 of 255 devices is 22 x 12.
    const TILE_W = TILE_STD_W, TILE_GX = 26, TILE_GY = 22, TILE_COLS = 22;
    const TILE_HEIGHTS = [104, 120, 132, 156, 196]; // every height NetCraft has used

    // One tile for a device, at a given slot below the content already drawn.
    function tileFor(d, i, top) {
      const skin = SKIN[stateOf(d)] || SKIN.stale;
      const type = stencilOf(d) || '';
      const full = labelFor(d, factsOn, portsTotal({ shape: MAIN_SHAPE[type] || 'process', portTotal: 0 }, d), type);
      const boxed = display.label === 'box';
      const label = boxed ? (full.split('\n')[0] || nameOf(d)) : full;
      // Words below a tile need room in the row, or they touch the next tile.
      const downLines = display.label === 'below'
        ? String(tplOfDisplay()).split('\n').filter((l) => l.trim()).length : 0;
      const downPad = downLines ? Math.round(downLines * TEXT_PX[display.tsize || 'm'] * 1.2) + 8 : 0;
      return {
        id: `nc${i}`,
        type: 'box',
        shape: MAIN_SHAPE[type] || 'process',
        // The default badges: the title, the icon inside, the icon outside.
        badges: badgesForNewTile(type || 'process'),
        device: keyOf(d),
        // The usual port face for the type, when it has one.
        ...(PORT_TABLE_GUESS[type] ? {
          portGrid: gridFrom(portsTotal({ shape: MAIN_SHAPE[type] || 'process', portTotal: 0 }, d),
            PORT_TABLE_GUESS[type].rows, PORT_TABLE_GUESS[type].flow),
          portRows: PORT_TABLE_GUESS[type].rows,
          portFlow: PORT_TABLE_GUESS[type].flow,
        } : {}),
        facts: factsFor(d, null),
        x: 360 + (i % TILE_COLS) * (TILE_W + TILE_GX),
        // The words in a box under the picture need room below the tile.
        y: top + Math.floor(i / TILE_COLS) * ((SIZE_H[display.size] || 156) + TILE_GY + (display.label === 'box' ? 58 : 0) + downPad),
        w: TILE_W, h: SIZE_H[display.size] || 156,
        label,
        labelOwn: label,
        texts: [{ tpl: tplOfDisplay(), at: display.label || 'inside', size: display.tsize || 'm',
          text: textOf(tplOfDisplay(), d, {}) }],
        // This tile follows the panel default until a person saves the card.
        textAuto: true,
        info: boxed ? full : '',
        badgeBig: boxed,
        fill: skin.fill,
        stroke: skin.stroke,
        strokeWidth: 2,
        fontSize: SIZE_FONT[display.size] || 11,
        align: 'center',
      };
    }

    // Where new content starts: under whatever is already on the board.
    function belowBoard() {
      const all = itemsOnBoard();
      const bottom = all.reduce((y, it) => Math.max(y, (Number(it.y) || 0) + (Number(it.h) || 0)), 0);
      return { top: all.length ? bottom + 60 : 60, count: all.length };
    }

    // Add one device from the list. One tile, one undo step.
    function addOne(key) {
      const d = data && Object.values(data.devices || {}).find((x) => keyOf(x) === key);
      if (!d) return say('That device is not in the last scan.', true);
      const { top } = belowBoard();
      try { CraftBoard.run('import', { items: [tileFor(d, 0, top)] }); }
      catch (e) { return say(`Could not add the tile: ${e.message}`, true); }
      say(`Added ${nameOf(d)} · ${d.ip}.`);
      scheduleRefreshUi();
    }

    // ------------------------------------------------------------- the scan
    // The scan runs on the PluginsCraft server in small slices. `scan.start`
    // takes the ranges and ports to try; the panel polls `scan.state` while it
    // runs, so tiles appear as the server finds devices.
    function syncScanButtons() {
      stopBtn.disabled = !running();
      scanBtn.disabled = running() || busy;
    }

    async function scanNow() {
      if (busy) return;
      busy = true;
      syncScanButtons();
      say('Asking PluginsCraft to scan…');
      try {
        const ranges = scanRanges();
        const ports = scanPorts();
        saveScan();
        await callApi({ do: 'scan.start', ranges, ports });
        const where = ranges.length ? ranges.join(', ') : 'the server networks';
        const which = ports.length ? `${ports.length} port${ports.length === 1 ? '' : 's'}` : 'the server ports';
        say(`Scan started on ${where} · ${which}. The server works through the addresses in small slices.`);
        clearTimeout(timer);
        timer = setTimeout(() => { refresh(false).catch(() => {}); }, 2000);
      } catch (e) {
        say(e.login ? 'Starting a scan needs a PluginsCraft sign-in (owner or admin).'
          : `Could not start the scan: ${e.message}`, true);
      } finally { busy = false; syncScanButtons(); }
    }

    async function scanStop() {
      try {
        await callApi({ do: 'scan.stop' });
        say('Scan stopped.');
        refresh(false).catch(() => {});
      } catch (e) {
        say(e.login ? 'Stopping a scan needs a PluginsCraft sign-in (owner or admin).'
          : `Could not stop the scan: ${e.message}`, true);
      }
    }

    // ------------------------------------------------- the facts and the list
    // The properties window follows the selection, but it does not open by
    // itself: a window that opens on a press can cover the object a person is
    // about to press again. It opens from the ribbon, the panel or the menu.
    function showPropsBox() {
      factsBox.hidden = false;
    }

    // A device has one window: its card. Properties serves a link or a plain
    // object. With nothing picked, it opens nothing.
    function openProps() {
      let it = null;
      try {
        const sel = CraftBoard.run('info').selected || [];
        if (sel.length === 1) it = itemsOnBoard().find((x) => x.id === sel[0]);
      } catch { /* not ready */ }
      if (it && it.type === 'box' && deviceFor(it)) { openDevice(it.id); return; }
      if (it && isBoardCard(it)) { showBoardCard(it); return; }
      if (!showFacts()) return say('Select one object first. A device tile opens its card.', true);
      openWindow('properties');
    }

    // The window follows the selection but does not open by itself: a window
    // that opens on a press can cover the object a person is about to press.
    function showFacts() {
      let it = null;
      try {
        const sel = CraftBoard.run('info').selected || [];
        if (sel.length === 1) it = itemsOnBoard().find((x) => x.id === sel[0]);
      } catch { /* not ready */ }
      if (it && it.type === 'box' && deviceFor(it)) {
        // The card is the device window, so this one steps aside.
        closeWindow('properties');
        return false;
      }
      if (it && isBoardCard(it)) { showBoardCard(it); return true; }
      if (it && it.type === 'arrow') { showLink(it); return true; }
      if (it) { showObject(it); return true; }
      factsBox.replaceChildren();
      closeWindow('properties');
      return false;
    }

    // A pin or a plain box: what it is, and the few moves that fit it.
    function showObject(it) {
      const pin = it.shape === 'pin';
      const kill = () => {
        try { CraftBoard.run('rm', { ids: [it.id] }); } catch { return; }
        say(`${pin ? 'Pin' : 'Object'} removed. Undo puts it back.`);
        closeWindow('properties');
      };
      factsBox.replaceChildren(
        el('h4', {}, it.title || (pin ? 'Pin' : 'Object')),
        el('div', { class: 'nc-props-acts' },
          pin ? el('button', { class: 'main', onclick: () => armLinePick(it.id) }, 'Route a line…') : null,
          el('button', { onclick: () => copyText(it.title || '') }, 'Copy title'),
          el('button', { onclick: kill }, 'Delete')),
        el('div', {}, el('span', {}, 'Kind'), el('span', {}, pin ? 'Pin' : (STENCIL_LABEL[it.shape] || 'Object'))),
        el('div', {}, el('span', {}, 'Size'), el('span', {}, `${Math.round(it.w)} × ${Math.round(it.h)}`)),
        pin ? el('p', { class: 'nc-more' }, 'A line can pass through this pin or end on it. Move the pin and the line follows.') : null,
      );
      showPropsBox();
    }

    // A board card is a placement. Its contents belong to another board, so
    // this window says what is there and offers no object editing.
    function showBoardCard(it) {
      const s = boardSums.get(it.boardRef) || null;
      const remove = () => {
        try { CraftBoard.run('rm', { ids: [it.id] }); } catch { return; }
        say('The card is gone. The board and its objects stay. Undo puts the card back.');
        closeWindow('properties');
      };
      factsBox.replaceChildren(
        el('h4', {}, s ? s.name : 'Board card'),
        el('p', { class: 'nc-more' }, 'This card is a window on another board. Its objects are edited on that board, not here. Move or resize the card to lay out the overall map.'),
        el('div', { class: 'nc-props-acts' },
          el('button', { class: 'main', onclick: () => openBoardRef(it) }, 'Open the board'),
          el('button', { onclick: () => { refreshBoardSums(true); markTiles(); showBoardCard(it); } }, 'Refresh status'),
          el('button', { onclick: remove }, 'Remove the card')),
        s ? el('div', {}, el('span', {}, 'Objects'), el('span', {}, String(s.objects)))
          : el('p', { class: 'nc-bad' }, 'That board is gone. Remove the card, or undo the change that removed it.'),
        ...(s ? problemList(s).map((r) => el('div', { class: 'nc-brow', 'data-tone': r.tone },
          el('i', {}), el('span', {}, r.text))) : []),
      );
      showPropsBox();
    }

    // A link end reads as a side, a corner, a port square or plain auto.
    function portName(id) {
      const m = /^p:(\d+)$/.exec(String(id || ''));
      return m ? `port ${m[1]}` : (id || 'auto');
    }

    // A link: its ends, their states, and its rate. An end can be a pin or a
    // plain object too, so the window does not ask for two devices.
    function showLink(a) {
      const all = itemsOnBoard();
      const byId = new Map(all.map((x) => [x.id, x]));
      const one = byId.get(a.from);
      const two = byId.get(a.to);
      const d1 = one ? deviceFor(one) : null;
      const d2 = two ? deviceFor(two) : null;
      const endText = (it, d) => (d ? `${nameOf(d)} · ${tileState(it, d)}`
        : it ? `${it.title || (it.shape === 'pin' ? 'Pin' : 'Object')} · no device` : 'missing');
      const st = d1 && d2 ? linkState(tileState(one, d1), tileState(two, d2)) : '';
      const rate = Number(a.speed) || 0;
      const speedSel = el('select', { class: 'nc-type-sel', onchange: () => setSpeed(a.id, Number(speedSel.value)) },
        ...SPEEDS.map(([v, label]) => el('option', { value: String(v), selected: rate === v }, label)));
      factsBox.replaceChildren(
        el('h4', {}, a.label ? `Link · ${a.label}` : 'Link'),
        el('div', {}, el('span', {}, 'From'), el('span', {}, endText(one, d1))),
        el('div', {}, el('span', {}, 'To'), el('span', {}, endText(two, d2))),
        el('div', {}, el('span', {}, 'Ports'), el('span', {}, `${portName(a.fromPort)} → ${portName(a.toPort)}`)),
        a.dep ? el('div', {}, el('span', {}, 'Needs'), el('span', {},
          `${a.port ? `port ${a.port}` : 'a service'}${a.why ? ` · ${a.why}` : ''} · the head is needed by the tail`)) : null,
        a.source ? el('div', {}, el('span', {}, 'Source'), el('span', {}, a.source)) : null,
        st ? el('div', {}, el('span', {}, 'Link state'), el('span', {}, st === 'maint' ? 'maintenance' : st)) : null,
        el('label', { class: 'nc-type' }, el('span', {}, 'Rate'), speedSel),
        el('label', { class: 'nc-type' }, el('span', {}, 'Label'),
          el('input', { type: 'text', class: 'nc-type-sel', value: a.label || '', placeholder: 'Yes, 3×, ✦',
            onchange: (e) => setLinkLabelOn(a.id, e.target.value) })),
        el('div', { class: 'nc-props-acts' },
          el('button', { onclick: () => {
            try { CraftBoard.run('select', { ids: [a.id] }); } catch { /* gone */ }
          } }, 'Select the line'),
          el('button', { onclick: () => {
            try { CraftBoard.run('rm', { ids: [a.id] }); } catch { return; }
            say('Link removed. Undo puts it back.');
            closeWindow('properties');
          } }, 'Delete link')),
      );
      showPropsBox();
      return true;
    }

    // The words on a link, written where the link facts are.
    function setLinkLabelOn(id, text) {
      const v = String(text || '').trim();
      try { CraftBoard.run('update', { id, label: v }); } catch (e) {
        return say(`Could not write the label: ${e.message}`, true);
      }
      say(v ? `Link label: ${v}. Undo takes it back.` : 'Link label cleared. Undo takes it back.');
      scheduleRefreshUi();
    }

    function setSpeed(id, mbps) {
      try { CraftBoard.run('update', { id, speed: mbps }); } catch { /* gone */ }
      say(mbps ? `Link rate: ${rateText(mbps)}. Undo takes it back.` : 'Link rate cleared. Undo takes it back.');
      paint({ quiet: true }).catch(() => {});
      scheduleRefreshUi();
    }

    // A quick fix for the type, without the dialog: the body takes the role
    // shape, the badge takes the picture of the type. One undo step.
    function setType(d, shape) {
      const it = itemsOnBoard().find((x) => followed(x) === keyOf(d));
      if (!it) return;
      try {
        const keep = badgesOf(it).filter((b) => b.kind !== 'type');
        CraftBoard.run('update', { id: it.id, shape: MAIN_SHAPE[shape] || 'process', badges: [typeBadge(shape), ...keep], shapePicked: true });
      } catch { /* gone */ }
      say(`Type of ${nameOf(d)}: ${STENCIL_LABEL[shape] || shape}. Undo takes it back.`);
      scheduleRefreshUi();
    }

    // --------------------------------------------- what a tile shows and how
    // The scan collects every fact; this only decides what the map shows, in
    // which order, and how big the tile is. It is kept in this browser.
    // One button for each step: S, M, L. Every size in NetCraft uses this, so
    // there is one way to make a thing small, medium or large.
    function sml(list, value, onPick, title) {
      return el('div', { class: 'nc-sml', title: title || '' }, ...list.map(([id, label]) =>
        el('button', { type: 'button', class: value === id ? 'on' : '', onclick: () => onPick(id) }, label)));
    }

    const sizeBtn = sml([['small', 'S'], ['normal', 'M'], ['large', 'L']], display.size,
      (id) => { display.size = id; setDisplay(); }, 'Tile size');
    const atBtn = sml([['inside', 'In'], ['box', 'Box'], ['above', 'Up'], ['below', 'Down']], display.label,
      (id) => { display.label = id; setDisplay(); }, 'Where the words go by default');
    const tsizeBtn = sml(TEXT_SIZE, display.tsize, (id) => { display.tsize = id; setDisplay(); }, 'Text size');
    const tplIn = el('textarea', { class: 'nc-tpl', rows: '4', spellcheck: false });
    tplIn.value = display.tpl || '';
    tplIn.placeholder = DEFAULT_TPL;
    tplIn.addEventListener('change', () => { display.tpl = tplIn.value.slice(0, 400); setDisplay(); });

    function toggleField(id, on) {
      if (on && !display.fields.includes(id)) display.fields = [...display.fields, id];
      if (!on) display.fields = display.fields.filter((f) => f !== id);
      setDisplay();
    }

    function moveField(id, dir) {
      const at = display.fields.indexOf(id);
      const to = at + dir;
      if (at < 0 || to < 0 || to >= display.fields.length) return;
      const next = [...display.fields];
      [next[at], next[to]] = [next[to], next[at]];
      display.fields = next;
      setDisplay();
    }

    function fieldList() {
      return el('ul', { class: 'nc-fields' }, ...FIELD_LIST.map(([id, label]) => el('li', {},
        el('input', { type: 'checkbox', checked: display.fields.includes(id), onchange: (e) => toggleField(id, e.target.checked) }),
        el('span', {}, label),
        el('button', { title: 'Show earlier', onclick: () => moveField(id, -1) }, '↑'),
        el('button', { title: 'Show later', onclick: () => moveField(id, 1) }, '↓'),
      )));
    }

    function setDisplay() {
      saveDisplay();
      drawDisplay();
      paint().catch(() => {});
    }

    // The size a new tile gets, from the ribbon.
    function setFitMargin(pct) {
      try { localStorage.setItem('netcraft.fitMargin', String(pct)); } catch { /* blocked */ }
      // One render moves the margin frame, which app.js draws.
      try { const v = CraftBoard.run('view'); CraftBoard.run('view', { x: v.x }); } catch { /* not ready */ }
      say(pct ? 'A fit leaves 5% of the screen free.' : 'A fit uses the whole screen.');
    }

    function setDefaultSize(size) {
      if (!SIZE_H[size]) return false;
      display.size = size;
      // The default belongs to this board, so the next board keeps its own.
      writeBoardSize(boardKey(), size);
      setDisplay();
      return size;
    }
    // At the start, the board in front of the person sets the default.
    followBoardSize();

    const dispBox = el('details', { class: 'nc-disp' });
    function drawDisplay() {
      dispBox.replaceChildren(
        el('summary', {}, 'What the tile shows'),
        el('p', { class: 'nc-more' }, 'The scan collects every fact. A tile shows only these, in this order.'),
        el('div', { class: 'nc-size' }, el('span', {}, 'Tile size'), sizeBtn),
        el('div', { class: 'nc-size' }, el('span', {}, 'Words'), atBtn),
        el('div', { class: 'nc-size' }, el('span', {}, 'Text size'), tsizeBtn),
        el('p', { class: 'nc-more' }, 'Default text layout for every tile. Tokens: '
          + TEXT_TOKENS.map(([t]) => t).join(' ')),
        tplIn,
        fieldList(),
      );
    }
    drawDisplay();
    dispSlot.append(dispBox);

    // Devices the last scan found that no tile follows yet.
    function showUnplaced() {
      const have = new Set(itemsOnBoard().map(followed).filter(Boolean));
      const all = Object.values((data && data.devices) || {});
      const missing = all.filter((d) => !have.has(keyOf(d)));
      if (!all.length) { unplacedBox.hidden = true; unplacedBox.replaceChildren(); return; }
      if (!missing.length) {
        // Say so, instead of an empty space that looks like a fault.
        unplacedBox.replaceChildren(el('p', { class: 'nc-more' },
          `All ${all.length} device${all.length === 1 ? '' : 's'} from the last scan are on this map.`));
        unplacedBox.hidden = false;
        return;
      }
      const list = el('ul', { class: 'nc-list' }, ...missing.slice(0, 40).map((d) => el('li', {},
        el('span', { title: `${nameOf(d)} · ${d.ip}` }, `${nameOf(d)} · ${d.ip}`),
        el('button', { onclick: () => addOne(keyOf(d)) }, 'Add'),
      )));
      unplacedBox.replaceChildren(
        el('p', { class: 'nc-more' }, `${missing.length} device${missing.length === 1 ? '' : 's'} not on this map`
          + (missing.length > 40 ? ' · first 40 shown' : '')),
        el('button', { class: 'nc-addall', onclick: () => place() }, `Add all ${missing.length}`),
        list,
      );
      unplacedBox.hidden = false;
    }

    // ------------------------------------------------------- the device dialog
    // Double-click a tile for every fact the scan has, and for the look of the
    // object: its shape, its colours, and how many ports it has in all.
    // ------------------------------------------------------- saved badges
    // A badge you made once can go on another tile. A placed badge is a copy:
    // change the copy and the saved badge stays as it was.
    const LIB_KEY = 'netcraft.badgeLib';
    function readBadgeLib() {
      try {
        const raw = JSON.parse(localStorage.getItem(LIB_KEY) || '[]');
        return Array.isArray(raw) ? raw.slice(0, 40).filter((b) => b && typeof b === 'object') : [];
      } catch { return []; }
    }
    function saveBadgeLib(rows) {
      try { localStorage.setItem(LIB_KEY, JSON.stringify(rows.slice(0, 40))); } catch { /* full */ }
    }

    // A saved badge can change where it is kept. A copy that is already on a
    // tile keeps its own look; only the saved badge changes.
    const TONE_INK = { up: '#2e7d4f', down: '#b23b3b', maint: '#c98a12', warn: '#d97a12', info: '#2f6fb0', stale: '#9a9a9a' };
    const libEdit = el('aside', { id: 'nc-blib', hidden: true, 'aria-label': 'Edit a saved badge' });
    document.body.append(libEdit);
    let libRedraw = () => {};

    // One editor for a badge, saved or on a tile.
    // `src` is { kind: 'lib', index } or { kind: 'tile', it, index }.
    function openLibEdit(src) {
      // Read the tile from the board, so words just typed in the small box are
      // the words this window edits.
      const live = src && src.kind === 'tile' ? itemsOnBoard().find((x) => x.id === src.it.id) : null;
      const onTile = Boolean(live && Array.isArray(live.badges) && live.badges[src.index]);
      const rows = src && src.kind === 'lib' ? readBadgeLib() : [];
      if (!onTile && !(src && rows[src.index])) return;
      const b = { ...(onTile ? live.badges[src.index] : rows[src.index]) };
      delete b.name;
      // Words typed in the small box come along as a draft: Save writes them
      // once, so one undo takes the whole change back.
      if (src && typeof src.text === 'string') b.text = src.text;
      const prev = el('span', { class: 'nc-lpic' });
      const wordsIn = el('input', { type: 'text', maxlength: '80', value: b.text || '', 'aria-label': 'Badge words' });
      const inkIn = el('input', { type: 'color', class: 'nc-ink', value: normInk(b.ink), title: 'Text colour' });
      const kindSel = el('select', {}, ...BADGE_KIND_LIST.map(([id, label]) => el('option', { value: id, selected: (b.kind || 'type') === id }, label)));
      const shapeSel = el('select', {}, ...BADGE_SHAPE_LIST.map(([id, label]) => el('option', { value: id, selected: (b.shape || 'circle') === id }, label)));
      const atParts = String(b.at || 'outside-top-right').split('-');
      const sideNow = atParts.slice(1).join('-');
      const ringNow = BADGE_RINGS.some(([id]) => id === atParts[0]) ? atParts[0] : 'outside';
      const ringSel = el('select', {}, ...BADGE_RINGS.map(([id, label]) => el('option', { value: id, selected: ringNow === id }, label)));
      const sideSel = el('select', {}, ...BADGE_SIDES.map(([id, label]) => el('option', { value: id, selected: sideNow === id }, label)));
      const sizeNow = (() => {
        const n = Math.max(BADGE_MIN, Math.round(Number(b.size) || 27));
        return n <= 18 ? 'xs' : n <= 24 ? 's' : n <= 30 ? 'sm' : n <= 36 ? 'm' : n <= 44 ? 'ml' : 'l';
      })();
      const sizeBtn = sml(BADGE_SIZES.map(([id, label]) => [id, label]), sizeNow,
        (id) => { b.size = (BADGE_SIZES.find(([x]) => x === id) || [0, 0, 27])[2]; syncLib(); }, 'Badge size');
      const picSel = el('select', {}, ...STENCIL.map((s) =>
        el('option', { value: `type:${s}`, selected: b.src === `type:${s}` }, STENCIL_LABEL[s] || s)));
      const toneSel = el('select', {}, ...['', 'up', 'down', 'maint', 'warn', 'info', 'stale']
        .map((id) => el('option', { value: id, selected: (b.tone || '') === id }, id ? id : 'no colour')));
      const textRow = el('div', { class: 'nc-lrow2' }, el('span', {}, 'Words'), wordsIn, inkIn);
      const picRow = el('div', { class: 'nc-lrow2' }, el('span', {}, 'Picture'), picSel,
        el('span', { class: 'hint' }, 'A picture of your own keeps its file.'));
      const toneRow = el('div', { class: 'nc-lrow2' }, el('span', {}, 'Colour'), toneSel);
      const close = () => { libEdit.hidden = true; };

      function syncLib() {
        const isText = b.kind === 'text' || b.kind === 'title';
        textRow.hidden = !isText;
        picRow.hidden = isText;
        toneRow.hidden = !(b.kind === 'state' || b.kind === 'mark');
        prev.className = `nc-lpic s-${b.shape || 'circle'}`;
        prev.replaceChildren();
        prev.style.background = '';
        const src = b.src ? (CraftBoard.run('badge.image', { src: b.src }).src || '') : '';
        if (isText && b.text) prev.append(el('b', {}, String(b.text).slice(0, 2)));
        else if (src) prev.append(el('img', { src, alt: '' }));
        else prev.style.background = TONE_INK[b.tone] || '#7a9a86';
      }

      kindSel.addEventListener('change', () => {
        b.kind = kindSel.value;
        if (b.kind === 'text' || b.kind === 'state' || b.kind === 'mark') b.src = '';
        if (b.kind === 'type' && !b.src) b.src = `type:${STENCIL[0]}`;
        if (b.kind === 'text' && (!b.shape || b.shape === 'circle')) b.shape = 'rounded';
        syncLib();
      });
      shapeSel.addEventListener('change', () => { b.shape = shapeSel.value; syncLib(); });
      ringSel.addEventListener('change', () => { b.at = `${ringSel.value}-${sideSel.value}`; });
      sideSel.addEventListener('change', () => { b.at = `${ringSel.value}-${sideSel.value}`; });
      picSel.addEventListener('change', () => { b.src = picSel.value; b.kind = 'type'; });
      toneSel.addEventListener('change', () => { b.tone = toneSel.value; syncLib(); });
      wordsIn.addEventListener('input', () => { b.text = wordsIn.value; });
      inkIn.addEventListener('input', () => { b.ink = inkIn.value; });

      const save = () => {
        if (onTile) {
          const it = itemsOnBoard().find((x) => x.id === src.it.id);
          if (!it) { close(); return; }
          const badges = (it.badges || []).map((x, i) => (i === src.index ? { ...b } : { ...x }));
          try { CraftBoard.run('update', { id: it.id, badges }); } catch (e) {
            return say(`Could not save the badge: ${e.message}`, true);
          }
          close();
          say('Badge saved. Undo takes it back.');
          paint({ quiet: true }).catch(() => {});
          scheduleRefreshUi();
          return;
        }
        const all = readBadgeLib();
        if (!all[src.index]) { close(); return; }
        all[src.index] = { ...b, name: badgeName(b) };
        saveBadgeLib(all);
        close();
        say(`${all[src.index].name} changed in the saved badges. A copy on a tile keeps its own look.`);
        libRedraw();
      };
      const del = () => {
        if (onTile) {
          const it = itemsOnBoard().find((x) => x.id === src.it.id);
          if (!it) { close(); return; }
          const badges = (it.badges || []).filter((x, i) => i !== src.index);
          try { CraftBoard.run('update', { id: it.id, badges }); } catch { close(); return; }
          close();
          say('Badge removed. Undo puts it back.');
          paint({ quiet: true }).catch(() => {});
          scheduleRefreshUi();
          return;
        }
        const all = readBadgeLib();
        all.splice(src.index, 1);
        saveBadgeLib(all);
        close();
        say('The saved badge is gone. A copy on a tile keeps its look.');
        libRedraw();
      };

      libEdit.replaceChildren(
        el('header', {}, el('b', {}, onTile ? 'Badge on the tile' : 'Saved badge'),
          dbg('nc-blib'),
          el('button', { class: 'x', title: 'Close', onclick: close }, '×')),
        el('div', { class: 'nc-lrow2' }, el('span', {}, 'Preview'), prev),
        el('div', { class: 'nc-lrow2' }, el('span', {}, 'Kind'), kindSel, shapeSel),
        el('div', { class: 'nc-lrow2' }, el('span', {}, 'Spot'), ringSel, sideSel, sizeBtn),
        textRow, picRow, toneRow,
        el('div', { class: 'foot' },
          el('button', { class: 'main', onclick: save }, 'Save'),
          el('button', { onclick: del }, 'Delete'),
          el('button', { onclick: close }, 'Close')));
      syncLib();
      libEdit.hidden = false;
    }
    // A short name for a badge, so a list can name it.
    function badgeName(b) {
      if (!b) return 'Badge';
      if (b.kind === 'text' || b.kind === 'title') return String(b.text || 'Text').slice(0, 24);
      if (b.kind === 'state') return 'State ring';
      if (b.kind === 'mark') return 'Alert mark';
      const src = String(b.src || '');
      if (src.startsWith('type:')) return STENCIL_LABEL[src.slice(5)] || src.slice(5);
      if (src.startsWith('data:')) return 'Your picture';
      return src ? 'Your picture' : 'Badge';
    }

    const devCard = el('aside', { id: 'nc-dev', hidden: true });
    document.body.append(devCard);

    function closeDevice() { devCard.hidden = true; syncCardPulse = null; }

    const factRow = (k, v) => el('div', {}, el('span', {}, k), el('span', {}, String(v)));

    // A need is a link with `dep`. Its head is the tile that is needed, its tail
    // the tile that needs it, so impact walks the links backwards: from this
    // tile, to every tail that points at it, then one more step.
    const needLinks = () => itemsOnBoard()
      .filter((a) => a.type === 'arrow' && a.dep && a.from && a.to);
    function impactOf(id) {
      const links = needLinks();
      const seen = new Set([id]);
      let level = [id];
      const rows = [];
      for (let hop = 1; hop <= 2 && level.length; hop += 1) {
        const next = [];
        for (const cur of level) {
          for (const a of links) {
            if (a.to !== cur || seen.has(a.from)) continue;
            seen.add(a.from);
            rows.push({ hop, link: a,
              tile: itemsOnBoard().find((x) => x.id === a.from),
              via: hop > 1 ? itemsOnBoard().find((x) => x.id === cur) : null });
            next.push(a.from);
          }
        }
        level = next;
      }
      return rows;
    }

    // A need is at risk when the port it names is not open on the tile that
    // serves it. This is the alert: the panel digest names the count, and the
    // card of the serving tile says which port is closed.
    function drawRisk() {
      const risk = needsAtRisk();
      riskLine.hidden = !risk.length;
      riskLine.textContent = risk.length
        ? `${risk.length} need${risk.length === 1 ? '' : 's'} at risk: port ${risk[0].link.port} on ${tileLabel(risk[0].link.to)} is closed${risk.length > 1 ? ' and more' : ''}. Open Path.`
        : '';
    }

    function needsAtRisk() {
      const out = [];
      for (const a of needLinks()) {
        if (!a.port) continue;
        const to = itemsOnBoard().find((x) => x.id === a.to);
        const d = to && deviceFor(to);
        if (!d) continue;
        const open = (Array.isArray(d.ports) ? d.ports : []).map(Number).includes(Number(a.port));
        if (!open) out.push({ link: a, from: itemsOnBoard().find((x) => x.id === a.from), to });
      }
      return out;
    }

    function tileLabel(id) {
      const t = itemsOnBoard().find((x) => x.id === id);
      if (!t) return 'a missing tile';
      const d = deviceFor(t);
      return nameOf(d || {}) || t.label || t.id;
    }

    // The needs of the whole board, as a file for a ticket or a graph for a
    // document. The arrows hold the words; this only reads them.
    function needsCsv() {
      const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
      const rows = [['from', 'to', 'port', 'why']];
      for (const a of needLinks()) {
        rows.push([tileLabel(a.from), tileLabel(a.to), a.port || '', a.why || '']);
      }
      return rows.map((r) => r.map(q).join(',')).join('\n');
    }

    function needsMermaid() {
      const links = needLinks();
      if (!links.length) return 'flowchart LR\n  %% no needs yet';
      const names = new Map();
      for (const a of links) {
        for (const id of [a.from, a.to]) if (!names.has(id)) names.set(id, `n${names.size + 1}`);
      }
      const lines = ['flowchart LR'];
      for (const [id, n] of names) lines.push(`  ${n}["${tileLabel(id).replace(/"/g, "'")}"]`);
      for (const a of links) {
        const word = `${a.port ? `port ${a.port}` : 'needs'}${a.why ? ` · ${a.why}` : ''}`;
        lines.push(`  ${names.get(a.from)} -->|${word}| ${names.get(a.to)}`);
      }
      return lines.join('\n');
    }

    function downloadText(name, text, type = 'text/plain') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }

    // Everything here is about the device: its address, its state, its ports,
    // its role on the network, and how the object looks on the map.
    // One pulse: an echo, then the first open port. The card and the "Pulse
    // every device" window share it, so both say the same words.
    async function runPulse(d) {
      const rows = [];
      for (const step of pulsePlan(d)) {
        let j;
        try {
          j = step.kind === 'ping'
            ? await probeCall(`/ping?host=${encodeURIComponent(d.ip)}&count=2`, 9000)
            : await probeCall(`/tcp?host=${encodeURIComponent(d.ip)}&port=${step.port}`, 6000);
        } catch { j = { ok: false, error: 'the probe did not answer' }; }
        const ack = ackFor(step, j);
        rows.push({ ...ack, label: step.kind === 'ping' ? 'Echo' : `Port ${step.port}`, at: Date.now() });
      }
      const ok = rows.filter((r) => r.ok).length;
      return { tone: ok === rows.length ? 'ok' : ok ? 'warn' : 'bad', rows };
    }

    // One row of a pulse, in the card and in the two windows. One builder keeps
    // the dot, the name and the words the same everywhere.
    function pulseRowEl(tone, label, text) {
      return el('div', { class: `nc-pulse-row ${tone || ''}` },
        el('i', {}), el('b', {}, label), el('span', {}, text));
    }

    // One pulse for every device on the board. Three run at a time, so a slow
    // address does not hold the rest. Each answer goes into the same log. The
    // rows are made once and changed in place, so Stop keeps the focus.
    function openPulseAll() {
      if (!pulseOn) return say('The pulse is off. Turn it on first.', true);
      if (!pulseAllWin) pulseAllWin = makeWindow('pulseall', 'Pulse every device', el('div', {}));
      buildPulseAll();
      openWindow('pulseall');
    }

    function buildPulseAll() {
      const body = pulseAllWin.querySelector('.nc-win-body');
      if (!body) return;
      const targets = itemsOnBoard().filter((x) => x.type === 'box' && deviceFor(x));
      pulseAllRowEls = new Map();
      pulseAllRun = { ok: 0, warn: 0, bad: 0, total: 0 };
      pulseAllCountEl = el('p', { class: 'nc-pulse-count' }, pulseCountLine());
      pulseAllRunLine = el('p', { class: 'nc-pulse-count' }, '');
      pulseAllRunBtn = el('button', { type: 'button', class: 'nc-chk-all', onclick: () => runPulseAll() }, 'Pulse all now');
      pulseAllStopBtn = el('button', { type: 'button', class: 'nc-tr-show', onclick: () => { pulseAllStop = true; } }, 'Stop');
      const list = el('div', { class: 'nc-pulse-list' }, ...targets.map((x) => {
        const d = deviceFor(x);
        const row = pulseRowEl('', nameOf(d), 'waiting');
        pulseAllRowEls.set(x.id, row);
        return row;
      }));
      body.replaceChildren(
        el('p', { class: 'nc-more' }, 'One echo and the first open port for every device on this board. Three devices run at a time. Each answer goes into the last 100 pulses.'),
        pulseAllCountEl, pulseAllRunLine,
        el('div', { class: 'nc-row' }, pulseAllRunBtn, pulseAllStopBtn),
        list);
      refreshPulseAll();
    }

    function refreshPulseAll() {
      if (pulseAllCountEl) pulseAllCountEl.textContent = pulseCountLine();
      if (pulseAllRunLine) {
        pulseAllRunLine.textContent = pulseAllRun.total
          ? `This run: ${pulseAllRun.ok} ok · ${pulseAllRun.warn} warn · ${pulseAllRun.bad} bad` : '';
      }
      if (pulseAllRunBtn) {
        pulseAllRunBtn.disabled = pulseAllBusy;
        pulseAllRunBtn.textContent = pulseAllBusy ? 'Pulsing…' : 'Pulse all now';
      }
      if (pulseAllStopBtn) pulseAllStopBtn.disabled = !pulseAllBusy;
    }

    function setPulseAllRow(id, tone, text) {
      const row = pulseAllRowEls.get(id);
      if (!row) return;
      row.className = `nc-pulse-row ${tone || ''}`;
      const span = row.querySelector('span');
      if (span) span.textContent = text;
    }

    async function runPulseAll() {
      if (pulseAllBusy) return;
      if (!pulseOn) return say('The pulse is off. Turn it on first.', true);
      if (!pulseAllWin) return;
      const targets = [...pulseAllRowEls.keys()]
        .map((id) => itemsOnBoard().find((x) => x.id === id)).filter(Boolean);
      if (!targets.length) return say('No device tile on this board.', true);
      pulseAllBusy = true;
      pulseAllStop = false;
      pulseAllRun = { ok: 0, warn: 0, bad: 0, total: 0 };
      for (const row of pulseAllRowEls.values()) {
        row.className = 'nc-pulse-row';
        const span = row.querySelector('span');
        if (span) span.textContent = 'waiting';
      }
      refreshPulseAll();
      try {
        const queue = [...targets];
        const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
          while (queue.length && !pulseAllStop) {
            const x = queue.shift();
            const d = deviceFor(x);
            if (!d.ip) {
              setPulseAllRow(x.id, 'warn', 'no address');
              pulseAllRun.warn += 1;
              pulseAllRun.total += 1;
              refreshPulseAll();
              continue;
            }
            setPulseAllRow(x.id, '', 'asking…');
            const r = await runPulse(d);
            const ok = r.rows.filter((y) => y.ok).length;
            setPulseAllRow(x.id, r.tone, `${ok} of ${r.rows.length} ack${r.rows.length === 1 ? '' : 's'}`);
            pulseAllRun[r.tone] += 1;
            pulseAllRun.total += 1;
            recordPulse({ at: Date.now(), id: x.id, name: nameOf(d), ip: d.ip, tone: r.tone,
              rows: r.rows.map(({ label, text, tone }) => ({ label, text, tone })) });
            refreshPulseAll();
          }
        });
        await Promise.all(workers);
      } finally {
        pulseAllBusy = false;
        refreshPulseAll();
      }
      say(`Pulse all done. ${pulseAllRun.ok} ok · ${pulseAllRun.warn} warn · ${pulseAllRun.bad} bad in this run.`);
    }

    // The stored 100, newest first, with a filter by tone. This is the list the
    // log exists for: what answered, when, and how it went.
    function openPulseHistory() {
      if (!pulseHistWin) pulseHistWin = makeWindow('pulsehist', 'Pulse history', el('div', {}));
      drawPulseHistory();
      openWindow('pulsehist');
    }

    function drawPulseHistory() {
      if (!pulseHistWin) return;
      const body = pulseHistWin.querySelector('.nc-win-body');
      if (!body) return;
      const c = pulseCounts(pulseLog);
      const sel = el('select', {}, ...[['all', 'All'], ['ok', 'Ok'], ['warn', 'Warn'], ['bad', 'Bad']]
        .map(([v, label]) => el('option', { value: v, selected: pulseHistFilter === v },
          `${label} (${v === 'all' ? c.total : c[v]})`)));
      sel.addEventListener('change', () => { pulseHistFilter = sel.value; drawPulseHistory(); });
      const rows = pulseLog.items.filter((e) => pulseHistFilter === 'all' || e.tone === pulseHistFilter);
      body.replaceChildren(
        el('p', { class: 'nc-more' }, 'The last 100 pulses in this browser, newest first. One row is one device at one time. The log stays when the pulse is off.'),
        el('p', { class: 'nc-pulse-count' }, pulseCountLine()),
        el('div', { class: 'nc-row' }, sel),
        el('div', { class: 'nc-pulse-list' }, ...(rows.length ? rows.map((e) => {
          const ok = e.rows.filter((r) => r.tone === 'ok').length;
          return pulseRowEl(e.tone, e.name || e.ip || 'Device',
            `${whenWords(e.at)} · ${ok} of ${e.rows.length} · ${e.tone}`);
        }) : [el('p', { class: 'nc-more' }, 'No pulse yet.')])));
    }

    function openDevice(id, want = 'facts', focusBadge = -1) {
      const it = itemsOnBoard().find((x) => x.id === id);
      const key = followed(it);
      if (!it || !key) return;
      devCard.dataset.id = id;
      const d = deviceFor(it);
      if (!d) return say('That tile has no record and the last scan does not list the device.', true);

      const inUse = Array.isArray(d.ports) ? d.ports : [];
      const total = portsTotal(it, d);
      const state = tileState(it, d);
      const nameIn = el('input', { type: 'text', value: String(it.label || '').split('\n')[0] || nameOf(d) });
      const totalIn = el('input', { type: 'number', min: '0', max: '512', step: '1', value: String(total) });
      // A pulse: an echo and the first open port, through the probe. It reads
      // only; nothing on the tile changes. The card shows the ack and its age.
      const lastPulse = lastPulseFor(pulseLog, it.id);
      const pulsePip = el('i', { class: 'nc-pulse-pip', 'data-tone': lastPulse ? lastPulse.tone : 'idle' });
      const pulseLine = el('p', { class: 'nc-pulse-line' }, lastPulse
        ? `Last pulse ${ageWords(Date.now() - lastPulse.at)} · ${lastPulse.tone}`
        : 'No pulse yet. Press Pulse this device.');
      const pulseRows = el('div', { class: 'nc-pulse-rows' },
        ...(lastPulse ? lastPulse.rows.map((r) => el('div', { class: `nc-pulse-row ${r.tone}` },
          el('i', {}), el('b', {}, r.label), el('span', {}, r.text))) : []));
      const pulseCountLineEl = el('p', { class: 'nc-pulse-count' }, pulseCountLine());
      const pulseBtn = el('button', { type: 'button', class: 'nc-pick', title: 'A live echo and port test',
        onclick: () => pulseCard() }, 'Pulse this device');
      const pulseAllBtn = el('button', { type: 'button', class: 'nc-pick', title: 'Pulse every device on this board',
        onclick: () => openPulseAll() }, 'Pulse all');
      const pulseOffNote = el('p', { class: 'nc-pulse-off' }, 'The pulse is off. Turn it on in View.');
      const pulseHistBtn = el('button', { type: 'button', class: 'nc-pick', title: 'The last 100 pulses',
        onclick: () => openPulseHistory() }, 'History');
      syncCardPulse = () => {
        pulseBtn.disabled = !pulseOn;
        pulseAllBtn.disabled = !pulseOn;
        pulseOffNote.hidden = pulseOn;
      };
      syncCardPulse();
      let pulseBusy = false;
      async function pulseCard() {
        if (pulseBusy) return;
        if (!pulseOn) { pulseLine.textContent = 'The pulse is off. Turn it on in View.'; return; }
        if (!d.ip) { pulseLine.textContent = 'This device has no address, so there is nothing to pulse.'; return; }
        pulseBusy = true;
        pulseBtn.disabled = true;
        pulsePip.dataset.tone = 'wait';
        pulsePip.classList.add('beat');
        pulseLine.textContent = 'Asking the probe…';
        pulseRows.replaceChildren();
        const t0 = Date.now();
        const r = await runPulse(d);
        const rows = r.rows;
        pulseRows.replaceChildren(...rows.map((x) => el('div', { class: `nc-pulse-row ${x.tone}` },
          el('i', {}), el('b', {}, x.label),
          el('span', {}, `${x.text} · ${ageWords(Date.now() - x.at)}`))));
        const ok = rows.filter((x) => x.ok).length;
        pulsePip.dataset.tone = r.tone;
        pulsePip.classList.remove('beat');
        pulseLine.textContent = `${ok} of ${rows.length} ack${rows.length === 1 ? '' : 's'} · ${ageWords(Date.now() - t0)}`;
        pulseBtn.disabled = !pulseOn;
        pulseBusy = false;
        recordPulse({ at: t0, id: it.id, name: nameOf(d), ip: d.ip, tone: r.tone,
          rows: rows.map(({ label, text, tone }) => ({ label, text, tone })) });
        pulseCountLineEl.textContent = pulseCountLine();
        ackPips();
        log('out', `Pulse ${nameOf(d)}: ${rows.map((x) => `${x.label} ${x.text}`).join(' · ')}`);
        say(`${nameOf(d)}: ${ok} of ${rows.length} live ack${rows.length === 1 ? '' : 's'}.`);
      }
      const typeNow = typeOf(it, d);
      const typeSel = el('select', {}, ...STENCIL.map((s) => el('option', { value: s, selected: typeNow === s }, STENCIL_LABEL[s] || s)));
      // The body of the tile: five shapes, all of which stretch to any width and
      // height. The type sets the body; you can pick another one.
      const bodySel = el('select', {}, ...BODY_SHAPES.map(([id, label]) => el('option', { value: id, selected: (it.shape || 'process') === id }, label)));
      typeSel.addEventListener('change', () => { bodySel.value = MAIN_SHAPE[typeSel.value] || 'process'; });

      // Badges: a list. One for what the thing is, one for its state, one for
      // a warning, and yours — each with its own plate shape, spot and size.
      const badgeList = badgesOf(it).map((b) => ({ ...b }));
      // A state badge that a person deletes stays deleted: paint must not put it
      // back on the next poll.
      let noState = Boolean(it.noState) && !badgeList.some((b) => b.kind === 'state');
      const badgeWrap = el('div', { class: 'nc-badges' });
      let uploadFor = null;
      const fileIn = el('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
      fileIn.addEventListener('change', () => {
        const target = uploadFor;
        pickBadge(fileIn.files && fileIn.files[0], (src) => {
          if (!target) return;
          target.src = src;
          target.kind = 'custom';
          if (target.shape === 'none') target.shape = 'rounded';
          drawBadges();
        });
        fileIn.value = '';
      });

      // The pictures a badge can show: the drawn types, the pack, your upload.
      function pictureOptions(current) {
        const out = [];
        const inPack = Object.values(ICON_PACK).some((f) => packPath(f) === current);
        if (!current) out.push(el('option', { value: '' }, 'No picture'));
        else if (current.startsWith('data:')) out.push(el('option', { value: current, selected: true }, 'Your upload'));
        else if (!current.startsWith('type:') && !inPack) out.push(el('option', { value: current, selected: true }, 'Your picture'));
        out.push(el('optgroup', { label: 'Drawn with NetCraft' },
          ...STENCIL.map((s) => el('option', { value: `type:${s}`, selected: current === `type:${s}` }, STENCIL_LABEL[s] || s))));
        const pack = Object.entries(ICON_PACK);
        if (pack.length) {
          out.push(el('optgroup', { label: 'Your icons' },
            ...pack.map(([name, file]) => el('option', { value: packPath(file), selected: current === packPath(file) }, name))));
        }
        return out;
      }

      function badgeRow(b, i) {
        const kindSel = el('select', {}, ...BADGE_KIND_LIST.map(([id, label]) => el('option', { value: id, selected: b.kind === id }, label)));
        const shapeSel = el('select', {}, ...BADGE_SHAPE_LIST.map(([id, label]) => el('option', { value: id, selected: (b.shape || 'circle') === id }, label)));
        const atParts = String(b.at || 'outside-top-right').split('-');
        const sideNow = atParts.slice(1).join('-');
        const ringNow = BADGE_RINGS.some(([id]) => id === atParts[0]) ? atParts[0] : 'outside';
        const ringSel = el('select', {}, ...BADGE_RINGS.map(([id, label]) => el('option', { value: id, selected: ringNow === id }, label)));
        const sideSel = el('select', {}, ...BADGE_SIDES.map(([id, label]) => el('option', { value: id, selected: sideNow === id }, label)));
        const now = Math.max(BADGE_MIN, Math.round(Number(b.size) || 27));
        const sizeNow = now <= 18 ? 'xs' : now <= 24 ? 's' : now <= 30 ? 'sm' : now <= 36 ? 'm' : now <= 44 ? 'ml' : 'l';
        const sizeBtn = sml(BADGE_SIZES.map(([id, label]) => [id, label]), sizeNow,
          (id) => { b.size = (BADGE_SIZES.find(([x]) => x === id) || [0, 0, 27])[2]; drawBadges(); }, 'Badge size');
        // A text badge holds words, not a picture: a pill, a plate or a bare
        // label with the name on it, on any spot and at any size.
        const isText = b.kind === 'text' || b.kind === 'title';
        const wordsIn = el('input', { class: 'nc-bwords', type: 'text', maxlength: '80',
          value: b.text || String(it.label || '').split('\n')[0] || nameOf(d) });
        wordsIn.addEventListener('input', () => { b.text = wordsIn.value; });
        // The badge words and the name of the object are often the same. These
        // two buttons copy one to the other, so a person does not type twice.
        const fromTitle = el('button', { class: 'nc-pick sm', title: 'Use the name of the object as the badge words', onclick: () => {
          b.text = String(it.label || '').split('\n')[0] || nameOf(d);
          wordsIn.value = b.text;
        } }, 'From title');
        const toTitle = el('button', { class: 'nc-pick sm', title: 'Use the badge words as the name of the object', onclick: () => {
          const words = wordsIn.value.trim();
          if (!words) return say('Write the words first.', true);
          b.text = words;
          setName(it, d, words);
        } }, 'To title');
        // The words of a text badge take a colour of your own.
        const inkIn = el('input', { type: 'color', class: 'nc-ink', value: normInk(b.ink), title: 'Text colour' });
        inkIn.addEventListener('input', () => { b.ink = inkIn.value; });
        // A badge can show the status colour, or stand as a plain icon.
        const statusBtn = sml([['on', 'Status'], ['off', 'Icon']], b.status === false ? 'off' : 'on',
          (id) => { b.status = id === 'on'; drawBadges(); }, 'Show the status colour');
        const picSel = el('select', { class: 'nc-pic' }, ...pictureOptions(b.src));
        picSel.addEventListener('change', () => {
          const v = picSel.value;
          b.src = v;
          b.kind = v.startsWith('type:') ? 'type' : 'custom';
          if (v && b.shape === 'none') b.shape = 'circle';
          drawBadges();
        });
        const pick = el('button', { class: 'nc-pick sm', onclick: () => { uploadFor = b; fileIn.click(); } }, 'Upload…');
        const del = el('button', { class: 'nc-del', title: 'Remove this badge', onclick: () => {
          if (b.kind === 'state') noState = true;
          badgeList.splice(i, 1);
          drawBadges();
        } }, '×');
        kindSel.addEventListener('change', () => {
          b.kind = kindSel.value;
          if (b.kind === 'text') {
            if (!String(b.text || '').trim()) b.text = String(it.label || '').split('\n')[0] || nameOf(d);
            if (!b.shape || b.shape === 'circle') b.shape = 'rounded';
          }
          // A ring and a mark are plain shapes in a colour, not a picture.
          if (b.kind === 'state' || b.kind === 'mark' || b.kind === 'text') b.src = '';
          if (b.kind === 'state' && !b.tone) b.tone = tileState(it, d);
          if (b.kind === 'mark' && (!b.shape || b.shape === 'circle')) b.shape = 'triangle';
          if (b.kind === 'type' && !b.src) b.src = `type:${typeNow}`;
          drawBadges();
        });
        shapeSel.addEventListener('change', () => { b.shape = shapeSel.value; });
        ringSel.addEventListener('change', () => { b.at = `${ringSel.value}-${sideSel.value}`; });
        sideSel.addEventListener('change', () => { b.at = `${ringSel.value}-${sideSel.value}`; });
        // A copy of this badge on the same tile, in a free spot. The copy is a
        // badge of its own: change it and this one stays as it was.
        const copy = el('button', { class: 'nc-pick sm', title: 'A copy of this badge on this tile', onclick: () => {
          badgeList.splice(i + 1, 0, { ...b, at: freeSpot('') });
          drawBadges();
          say('A copy of the badge is on this tile. Change the copy as you like.');
        } }, 'Copy');
        // Keep this badge for other tiles.
        const keep = el('button', { class: 'nc-pick sm', title: 'Keep this badge for other tiles', onclick: () => {
          const rows = readBadgeLib();
          rows.unshift({ ...b, name: badgeName(b) });
          saveBadgeLib(rows);
          drawLib();
          say(`${badgeName(b)} is in the saved badges.`);
        } }, 'Save');
        return el('div', { class: 'nc-brow' },
          el('div', { class: 'l1' }, kindSel, shapeSel, copy, keep, del),
          el('div', { class: 'l2' }, ringSel, sideSel, sizeBtn),
          isText
            ? el('div', {},
              el('div', { class: 'l3' }, wordsIn, inkIn),
              el('div', { class: 'l3' }, fromTitle, toTitle),
              el('div', { class: 'hint' }, 'Round is a pill. XS to L sets the text size. From title copies the name here. To title copies these words to the name.'))
            : el('div', { class: 'l3' }, picSel, pick),
          el('div', { class: 'l3' }, statusBtn,
            el('span', { class: 'hint' }, b.status === false ? 'Icon only: no status colour.' : 'Status: the colour follows the device.')))
          ;
      }

      const addBadge = el('button', { class: 'nc-pick', onclick: () => {
        badgeList.push({ kind: 'type', src: `type:${typeNow}`, shape: 'circle', at: 'outside-bottom-right', size: 30, tone: '' });
        drawBadges();
      } }, 'Add a badge');
      markify(addBadge, 'plus', 'Add a badge');

      function drawBadges() {
        badgeWrap.replaceChildren(...badgeList.map((b, i) => badgeRow(b, i)), addBadge);
      }
      drawBadges();

      // The saved badges: a small list, with the picture and the plate shape, so
      // a badge is easy to know again. Place puts a copy on this tile.
      const libWrap = el('div', { class: 'nc-lib' });
      function freeSpot(prefer) {
        const used = new Set(badgeList.map((b) => b.at));
        if (prefer && !used.has(prefer)) return prefer;
        for (const ring of BADGE_RINGS) {
          for (const [side] of BADGE_SIDES) {
            const at = `${ring[0]}-${side}`;
            if (!used.has(at)) return at;
          }
        }
        return prefer || 'outside-bottom-right';
      }
      function badgePreview(b) {
        const shape = b.shape || 'circle';
        const box = el('span', { class: `nc-lpic s-${shape}`, title: badgeName(b) });
        const src = b.src ? (CraftBoard.run('badge.image', { src: b.src }).src || '') : '';
        if (src) box.append(el('img', { src, alt: '' }));
        else if (b.kind === 'state' || b.kind === 'mark') box.style.background = b.tone || '#7a9a86';
        else if (b.text) box.append(el('b', {}, String(b.text).slice(0, 2)));
        return box;
      }
      function drawLib() {
        const rows = readBadgeLib();
        libWrap.replaceChildren(
          el('h5', {}, 'Saved badges'),
          el('p', { class: 'hint' }, rows.length
            ? 'Press Place to put a copy on this tile. Change the copy and the saved badge stays as it was.'
            : 'No saved badges yet. Press Save on a badge to keep it here for other tiles.'),
          ...rows.map((b, i) => el('div', { class: 'nc-lrow' },
            badgePreview(b),
            el('span', { class: 'nc-lname' }, b.name || badgeName(b)),
            el('button', { class: 'nc-pick sm', title: 'Change this saved badge', onclick: () => openLibEdit({ kind: 'lib', index: i }) }, 'Edit'),
            el('button', { class: 'nc-pick sm', onclick: () => {
              badgeList.push({ ...b, at: freeSpot(b.at) });
              drawBadges();
              say(`A copy of ${b.name || badgeName(b)} is on this tile. Save device keeps it.`);
            } }, 'Place'),
            el('button', { class: 'nc-del', title: 'Remove from the saved badges', onclick: () => {
              const next = readBadgeLib();
              next.splice(i, 1);
              saveBadgeLib(next);
              drawLib();
            } }, '×'))));
      }
      libRedraw = drawLib;
      drawLib();

      // Text layouts: one template each, a place and a size. They work like the
      // badges: a tile can carry several, each in a spot of its own.
      const textList = Array.isArray(it.texts) ? it.texts.map((t) => ({ ...t })) : [];
      const textWrap = el('div', { class: 'nc-texts' });
      // A tile with its own words can go back to the panel default.
      const followText = el('button', { class: 'nc-pick', onclick: () => {
        try { CraftBoard.run('update', { id, textAuto: true }); } catch { /* gone */ }
        paint({ quiet: true }).catch(() => {});
        closeDevice();
        say(`${nameOf(d)} follows the panel text default again. Undo takes it back.`);
        scheduleRefreshUi();
      } }, 'Follow the default');
      const addText = el('button', { class: 'nc-pick', onclick: () => {
        if (textList.length >= 4) return say('Four text layouts is the cap for one tile.', true);
        textList.push({
          tpl: display.tpl || DEFAULT_TPL,
          at: display.label === 'inside' ? 'inside' : 'box',
          size: display.tsize || 'm',
        });
        drawTexts();
      } }, 'Add a text layout');

      function textRow(t, i) {
        const area = el('textarea', { class: 'nc-tpl', rows: '4', spellcheck: false });
        area.value = t.tpl || '';
        area.placeholder = DEFAULT_TPL;
        area.addEventListener('input', () => { t.tpl = area.value; });
        const atSel = el('select', {}, ...TEXT_AT.map(([id, label]) => el('option', { value: id, selected: (t.at || 'box') === id }, label)));
        atSel.addEventListener('change', () => { t.at = atSel.value; });
        const size = sml(TEXT_SIZE, t.size || 'm', (id) => { t.size = id; drawTexts(); }, 'Text size');
        const del = el('button', { class: 'nc-del', title: 'Remove this layout', onclick: () => { textList.splice(i, 1); drawTexts(); } }, '×');
        const toks = el('div', { class: 'nc-toks' }, ...TEXT_TOKENS.map(([tok, label]) =>
          el('button', { type: 'button', title: `Add ${tok}`, onclick: () => {
            const at = area.selectionStart == null ? area.value.length : area.selectionStart;
            area.value = `${area.value.slice(0, at)}${tok}${area.value.slice(at)}`;
            area.selectionStart = at + tok.length;
            area.selectionEnd = at + tok.length;
            t.tpl = area.value;
            area.focus();
          } }, label)));
        return el('div', { class: 'nc-trow' },
          el('div', { class: 'l1' }, atSel, size, del), area, toks);
      }
      function drawTexts() { textWrap.replaceChildren(...textList.map((t, i) => textRow(t, i)), el('div', { class: 'row' }, addText, followText)); }
      drawTexts();

      // A port table is a count and a shape: how many ports the device has, how
      // many rows they sit in, and whether the table runs across the tile or
      // down it. The columns follow from those numbers, so 24 ports in 2 rows
      // is 2 rows of 12; the same 24 set to Down is 12 rows of 2.
      const legacyRows = (() => {
        const m = /^([1-9]\d?)x([1-9]\d?)$/.exec(String(it.portGrid || ''));
        if (m) return Number(m[1]);
        const one = /^([123])$/.exec(String(it.portGrid || ''));
        return one ? Number(one[1]) : 0;
      })();
      let portRows = Math.max(1, Math.min(PORT_ROWS_MAX, Math.round(Number(it.portRows) || legacyRows || 2)));
      let portFlow = it.portFlow === 'v' ? 'v' : 'h';
      let gridOff = !it.portGrid;
      const gridNote = el('span', { class: 'nc-grid-note' });
      const rowsIn = el('input', { type: 'number', min: '1', max: String(PORT_ROWS_MAX), step: '1', value: String(portRows) });
      const flowBtn = sml([['h', 'Across'], ['v', 'Down']], portFlow, (id) => {
        portFlow = id;
        writeGrid();
      }, 'Which way the port table runs');
      const offBtn = el('button', { type: 'button' }, 'Off');
      const portsOnCard = () => Math.max(1, Math.round(Number(totalIn.value) || inUse.length || 1));
      function drawFlow() {
        [...flowBtn.children].forEach((b, k) => b.classList.toggle('on', (k === 0 ? 'h' : 'v') === portFlow));
      }
      function writeGrid() {
        const ports = portsOnCard();
        const grid = gridFrom(ports, portRows, portFlow);
        const [r, c] = grid.split('x').map(Number);
        gridNote.textContent = gridOff
          ? 'No table'
          : `${ports} port${ports === 1 ? '' : 's'} · ${r} row${r === 1 ? '' : 's'} × ${c} column${c === 1 ? '' : 's'}`;
        offBtn.classList.toggle('on', gridOff);
        drawFlow();
      }
      rowsIn.addEventListener('change', () => {
        portRows = Math.max(1, Math.min(PORT_ROWS_MAX, Math.round(Number(rowsIn.value) || 1)));
        rowsIn.value = String(portRows);
        writeGrid();
      });
      totalIn.addEventListener('input', writeGrid);
      offBtn.addEventListener('click', () => { gridOff = !gridOff; writeGrid(); });
      writeGrid();
      // Where the table sits: the same spots as a badge, so a port table can be
      // inside the body, on the line or outside it.
      const portAtParts = String(it.portAt || 'inside-bottom').split('-');
      let portRing = BADGE_RINGS.some(([id]) => id === portAtParts[0]) ? portAtParts[0] : 'inside';
      let portSide = BADGE_SIDES.some(([id]) => id === portAtParts[1]) ? portAtParts[1] : 'bottom';
      const portAt = () => `${portRing}-${portSide}`;
      const portRingSel = el('select', {}, ...BADGE_RINGS.map(([id, label]) =>
        el('option', { value: id, selected: portRing === id }, label)));
      const portSideSel = el('select', {}, ...BADGE_SIDES.map(([id, label]) =>
        el('option', { value: id, selected: portSide === id }, label)));
      portRingSel.addEventListener('change', () => { portRing = portRingSel.value; });
      portSideSel.addEventListener('change', () => { portSide = portSideSel.value; });
      // The square size: S, M or L. M is the size of a tile that never chose
      // one, so a map made before this rule keeps its look.
      let portSizeNow = ['s', 'm', 'l'].includes(it.portSize) ? it.portSize : 'm';
      const sizeBtn = sml([['s', 'S'], ['m', 'M'], ['l', 'L']], portSizeNow,
        (id) => { portSizeNow = id; markSize(); }, 'Size of the port squares');
      function markSize() {
        ['s', 'm', 'l'].forEach((k, i) => sizeBtn.children[i]?.classList.toggle('on', k === portSizeNow));
      }
      markSize();
      const gridWrap = el('div', { class: 'nc-grid-box' },
        el('div', { class: 'nc-grid-head' }, gridNote, offBtn),
        el('div', { class: 'nc-grid-nums' },
          el('label', {}, 'Rows', rowsIn),
          el('span', { class: 'nc-grid-lbl' }, 'Runs'),
          flowBtn),
        el('div', { class: 'nc-grid-nums' },
          el('span', { class: 'nc-grid-lbl' }, 'Size'),
          sizeBtn),
        el('div', { class: 'nc-grid-nums' },
          el('span', { class: 'nc-grid-lbl' }, 'Place'),
          portRingSel, portSideSel));

      // A port can take one or more speeds, a plug and a duplex: 1 Gbit/s and
      // 10 Gbit/s on SFP+, full duplex. The scan has no idea, so a person says
      // it, port by port.
      const speedsOf = (v) => (Array.isArray(v) ? v : Number(v) ? [Number(v)] : [])
        .map((n) => Math.round(Number(n))).filter((n) => n > 0);
      const speedMap = {};
      for (const [k, v] of Object.entries(it.portSpeeds || {})) {
        const s = speedsOf(v);
        if (s.length) speedMap[String(k)] = s;
      }
      const mediaMap = { ...(it.portMedia || {}) };
      const duplexMap = { ...(it.portDuplex || {}) };
      const MEDIA = [['', '—'], ['rj45', 'RJ45'], ['sfp', 'SFP'], ['sfp+', 'SFP+'], ['sfp28', 'SFP28'], ['qsfp', 'QSFP+']];
      const DUPLEX = [['', 'Auto'], ['full', 'Full'], ['half', 'Half']];
      // A speed chip is a press that turns the speed on or off: a port can take
      // more than one, so the row is a set of marks, not one choice.
      const SPEED_CHIPS = [[10, '10M'], [100, '100M'], [1000, '1G'], [2500, '2.5G'],
        [10000, '10G'], [25000, '25G'], [40000, '40G'], [100000, '100G']];
      const speedWrap = el('div', { class: 'nc-speeds' });
      const drawSpeeds = () => {
        const list = (Array.isArray(d.ports) ? d.ports : []).slice(0, 24);
        if (!list.length) {
          speedWrap.replaceChildren(el('p', { class: 'hint' }, 'The scan found no open port, so there is no port to name here.'));
          return;
        }
        speedWrap.replaceChildren(...list.map((port) => {
          const num = String(port);
          const chips = el('div', { class: 'nc-speed-chips' });
          const drawChips = () => {
            const have = speedMap[num] || [];
            chips.replaceChildren(...SPEED_CHIPS.map(([v, label]) => {
              const on = have.includes(v);
              return el('button', { type: 'button', class: `nc-speed-chip${on ? ' on' : ''}`,
                'aria-pressed': on ? 'true' : 'false', title: `${label}bit/s on port ${num}`,
                onclick: () => {
                  const now = new Set(speedMap[num] || []);
                  if (now.has(v)) now.delete(v); else now.add(v);
                  const next = [...now].sort((a, b) => a - b);
                  if (next.length) speedMap[num] = next;
                  else delete speedMap[num];
                  drawChips();
                } }, label);
            }));
          };
          drawChips();
          const md = el('select', { 'aria-label': `Plug in port ${num}` },
            ...MEDIA.map(([v, label]) => el('option', { value: v, selected: (mediaMap[num] || '') === v }, label)));
          md.addEventListener('change', () => {
            if (md.value) mediaMap[num] = md.value; else delete mediaMap[num];
          });
          const dp = el('select', { 'aria-label': `Duplex of port ${num}` },
            ...DUPLEX.map(([v, label]) => el('option', { value: v, selected: (duplexMap[num] || '') === v }, label)));
          dp.addEventListener('change', () => {
            if (dp.value) duplexMap[num] = dp.value; else delete duplexMap[num];
          });
          return el('div', { class: 'nc-speed-row' }, el('b', {}, num), chips, md, dp);
        }));
      };
      drawSpeeds();

      const fillIn = el('input', { type: 'color', value: it.fill || '#e7f6ec' });
      const strokeIn = el('input', { type: 'color', value: it.stroke || '#7fae8e' });
      const follow = el('input', { type: 'checkbox', checked: !it.tint });
      const maintIn = el('input', { type: 'checkbox', checked: Boolean(it.maint) });
      const stateText = state === 'maint' ? 'maintenance · no polling'
        : !d.alive ? (d.last ? `down · last seen ${ago(d.last)}` : 'down · not seen')
          : d.status && d.status.ok === false ? 'answering · checks failing' : 'answering';

      // The card holds a lot, so it shows one part at a time. The header stays
      // and the buttons stay; only the middle changes. Nothing can push the
      // top off the screen.
      const body = el('div', { class: 'body' });
      const tabRow = el('div', { class: 'tabs' });
      const showPart = (want) => {
        for (const [k, part] of Object.entries(parts)) part.hidden = k !== want;
        for (const b of tabRow.children) b.classList.toggle('on', b.dataset.part === want);
        body.scrollTop = 0;
      };
      // The host name is the one fact a person often knows better than the
      // scan, so it has a field of its own.
      const hostIn = el('input', { type: 'text', value: d.host || '', placeholder: 'host name, e.g. print-3.lan', 'aria-label': 'Host name' });
      // A lookup from the card: the name behind the address, and the address
      // behind that name. DNS over HTTPS, the same path the DNS window uses.
      // The answer stays for this visit, so a reopened card shows it at once.
      const dnsOut = el('div', { class: 'nc-card-dns' });
      const dnsNote = el('p', { class: 'hint' });
      const drawCardDns = (rec) => {
        const rows = [];
        for (const a of rec.ptr || []) rows.push(['PTR', String(a.data).replace(/\.$/, ''), `${a.TTL}s`]);
        for (const a of rec.fwd || []) rows.push(['A', String(a.data), `${a.TTL}s`]);
        dnsOut.replaceChildren(...rows.map(([t, v, ttl]) => dnsRow(t, v, ttl)));
        dnsNote.textContent = rows.length ? (rec.name || '') : 'No name for this address.';
      };
      const dnsBtn = el('button', { class: 'nc-pick sm', onclick: async () => {
        const ip = String(d.ip || '');
        if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return say('Only an IPv4 address has a PTR lookup here.', true);
        if (privateV4(ip)) {
          dnsOut.replaceChildren();
          dnsNote.textContent = (d.host || d.ptr)
            ? `A private address has no public PTR. The scan calls it ${d.host || d.ptr}.`
            : 'A private address has no public PTR. The probe can ask the local DNS; write the host name above meanwhile.';
          return;
        }
        if (dnsCache.has(ip)) { drawCardDns(dnsCache.get(ip)); return; }
        dnsBtn.disabled = true;
        dnsNote.textContent = 'Looking up…';
        try {
          const ptr = await dohResolve(`${ip.split('.').reverse().join('.')}.in-addr.arpa`, 'PTR');
          const name = ptr.length ? String(ptr[0].data).replace(/\.$/, '') : '';
          const fwd = name ? await dohResolve(name, 'A') : [];
          const rec = { ptr, fwd, name };
          dnsCache.set(ip, rec);
          drawCardDns(rec);
        } catch {
          dnsNote.textContent = 'The lookup failed. This page needs a network connection.';
        } finally { dnsBtn.disabled = false; }
      } }, 'Look up the name');
      markify(dnsBtn, 'dns', 'Look up the name');
      const cachedDns = dnsCache.get(String(d.ip || ''));
      if (cachedDns) drawCardDns(cachedDns);
      // Closed ports come from the record, not from this scan: a hollow square
      // with the day it stopped answering, and a press to clear the history of
      // this device alone.
      const closedWrap = el('div', { class: 'nc-closed', hidden: true });
      const dayText = (iso) => {
        const t = Date.parse(iso);
        return Number.isFinite(t) ? new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';
      };
      const drawClosed = () => {
        const ip = String(d.ip || '');
        const list = closedByIp.get(ip) || [];
        closedWrap.replaceChildren();
        if (!list.length) { closedWrap.hidden = true; return; }
        closedWrap.hidden = false;
        closedWrap.append(el('span', { class: 'k' }, 'Closed'));
        for (const r of list.slice(0, 20)) {
          closedWrap.append(el('span', { class: 'nc-closed-p', role: 'img',
            'aria-label': `port ${r.port} closed ${dayText(r.last)}`,
            title: `port ${r.port} · closed ${dayText(r.last)}` }, String(r.port)));
        }
        if (list.length > 20) closedWrap.append(el('span', { class: 'k' }, `+${list.length - 20}`));
        closedWrap.append(el('button', { class: 'nc-closed-clear', title: 'Clear the port history of this device',
          onclick: async () => {
            if (!(await ncConfirm(`Clear the port history of ${ip}?`, 'Clear'))) return;
            await records.forgetPorts(ip);
            closedByIp.delete(ip);
            drawClosed();
            drawDigest().catch(() => {});
            say('The port history of this device is empty.');
          } }, 'Clear'));
      };
      drawClosed();
      if (!closedLoaded) loadClosed().then(() => drawClosed()).catch(() => {});
      // What needs this device, one and two hops away, and the port each one
      // needs. A port that is open now, or closed, says what a fault would hit.
      const impact = impactOf(it.id);
      const tileName = (x) => {
        const dd = x && deviceFor(x);
        return dd ? nameOf(dd) : (x && (x.title || 'a tile')) || 'a missing tile';
      };
      const portWord = (port) => {
        const n = Number(port);
        if (!n) return 'no port set';
        if ((d.ports || []).map(Number).includes(n)) return 'open now';
        if ((closedByIp.get(String(d.ip || '')) || []).some((r) => Number(r.port) === n)) return 'closed';
        return 'not open now';
      };
      const parts = {
        facts: el('div', { class: 'part' },
          el('div', { class: 'state' }, `${d.ip} · ${stateText}` + (d.stored ? ' · saved on the tile' : '')),
          // The size of this tile, in pixels, with the standard size it is on
          // or the one it is nearest. A press opens the Size window.
          el('button', { type: 'button', class: 'nc-size-line', title: 'Open the Size window',
            onclick: () => {
              try { CraftBoard.run('select', { ids: [it.id] }); } catch { /* older board */ }
              openSize();
            } },
          el('b', {}, `${Math.round(Number(it.w) || 0)} × ${Math.round(Number(it.h) || 0)}`),
          el('span', {}, ' · '),
          el('span', {}, nearestSizeName(it.w, it.h)),
          it.sizeLocked ? el('span', { class: 'nc-size-lock' }, ' · locked') : null),

          el('h5', {}, 'Identity'),
          el('div', { class: 'facts' },
            factRow('IPv4', d.ip),
            factRow('Host name', d.host || d.hostname || 'none'),
            factRow('IPv6', (d.v6 || []).length ? (d.v6 || []).map((v) => v.a).join(', ') : 'none'),
            factRow('MAC', d.mac || 'unknown'),
            factRow('Maker', vendorOf(d) ? vendorOf(d) + (d.vendor ? '' : ' · from MAC') : 'unknown'),
            factRow('PTR', d.ptr || 'none'),
            d.ttl ? factRow('TTL', d.ttl) : null,
            d.comments ? factRow('Comments', d.comments) : null,
            d.loss ? factRow('Packet loss', `${d.loss}%`) : null,
            d.proxy ? factRow('HTTP proxy', d.proxy) : null,
            d.netbios ? factRow('NetBIOS', d.netbios) : null,
            d.web ? factRow('Web detect', d.web) : null,
            d.http ? factRow('HTTP sender', d.http) : null,
            d.filtered ? factRow('Filtered ports', d.filtered) : null,
            factRow('Device key', key)),
          el('label', { class: 'f' }, 'Host name'),
          hostIn,
          el('p', { class: 'hint' }, 'The name this machine answers to. The scan fills it when it can; your words stay.'),

          el('h5', {}, 'Name lookup'),
          dnsOut,
          el('div', { class: 'row' }, dnsBtn),
          dnsNote,

          el('h5', {}, 'Status'),
          el('div', { class: 'facts' },
            factRow('State', stateText),
            factRow('Fault score', Number.isFinite(Number(it.score))
              ? `${Math.round(Number(it.score))} / 100 · 0 is best · ${pingsOf(it).length} ping${pingsOf(it).length === 1 ? '' : 's'}`
              : 'no pings yet'),
            factRow('Since', it.facts && it.facts.since ? ago(it.facts.since) : 'not known'),
            factRow('Last poll', d.at ? ago(d.at) : 'not known'),
            pingsOf(it).length
              ? el('div', { class: 'nc-pings', title: `The last ${pingsOf(it).length} polls · ${[...pingsOf(it)].filter((c) => c === '1').length} answered` },
                [...pingsOf(it)].map((c) => el('i', { class: c === '1' ? 'ok' : 'bad' })))
              : null,
            d.status && (d.status.up24 != null || d.status.up7 != null)
              ? factRow('Up 24 h / 7 d', `${d.status.up24 ?? '—'}% / ${d.status.up7 ?? '—'}%`) : null,
            factRow('Last seen', d.last ? ago(d.last) : (d.alive ? 'now' : 'never'))),
          (d.status && Array.isArray(d.status.checks) && d.status.checks.length)
            ? el('div', { class: 'facts' }, factRow('Failed checks', d.status.checks.join(', '))) : null,
          (it.facts && Array.isArray(it.facts.events) && it.facts.events.length > 1)
            ? el('div', { class: 'facts' }, factRow('Changes',
              it.facts.events.slice(-4).map((e) => `${e.state} ${ago(e.at)}`).join(' · '))) : null,
          el('label', { class: 'hint' }, maintIn, ' Maintenance mode: no polling, amber tile'),

          el('h5', {}, 'Pulse'),
          el('p', { class: 'hint' }, 'A live echo and the first open port, through the probe. This reads only; the tile stays as it is. The last 100 pulses are kept in this browser.'),
          el('div', { class: 'nc-pulse' }, pulsePip, el('div', { class: 'nc-pulse-main' }, pulseLine, pulseRows)),
          pulseCountLineEl,
          pulseOffNote,
          el('div', { class: 'row' }, pulseBtn, pulseAllBtn, pulseHistBtn),

          el('h5', {}, 'Ports'),
          el('div', { class: 'facts' }, factRow('Open now', inUse.length ? inUse.join(' ') : 'none')),
          closedWrap,
          (() => {
            const seen = it.portSeen || {};
            const openNow = new Set(inUse.map((p) => Number(p)));
            const fresh = Object.entries(seen)
              .filter(([p, at]) => openNow.has(Number(p)) && Number.isFinite(Date.parse(at))
                && Date.now() - Date.parse(at) < 86400000);
            const gone = Object.entries(seen).filter(([p]) => !openNow.has(Number(p)));
            const lines = [];
            if (fresh.length) {
              lines.push(`New: ${fresh.map(([p, at]) => `${p} (${ago(Date.parse(at))})`).join(', ')}`);
            }
            if (gone.length) {
              lines.push(`Seen before, now closed: ${gone.slice(0, 8).map(([p]) => p).join(' ')}${gone.length > 8 ? ' …' : ''}`);
            }
            return lines.length ? el('p', { class: 'nc-seen' }, lines.join(' · ')) : null;
          })(),

          el('h5', {}, 'Impact'),
          el('p', { class: 'hint' }, impact.length
            ? 'What needs this device. The count of hops is how far a fault here travels before it shows.'
            : 'Nothing on the map needs this device yet. In Connect…, pick Needs, then set the port.'),
          impact.length
            ? el('div', { class: 'facts' }, ...impact.map((r) => factRow(r.hop === 1 ? 'Needed by' : 'Then',
              `${tileName(r.tile)} · ${r.link.port ? `port ${r.link.port}` : 'a service'}`
              + (r.hop === 1 ? ` · ${portWord(r.link.port)}` : ` · via ${tileName(r.via)}`)
              + (r.hop === 1 && r.link.port && !inUse.map(Number).includes(Number(r.link.port))
                ? ' · port closed, so this need is at risk' : ''))))
            : null,

          el('h5', {}, 'Service checks'),
          (() => {
            const c = cleanChecks(it.checks);
            const ids = Object.keys(c);
            return [
              el('p', { class: 'hint' }, ids.length
                ? `${checksSummary(c)}. These come from the probe, and the tile keeps them.`
                : 'Six checks through the probe: ping, HTTP, the TLS endpoint, the SSH banner, one port and /metrics.'),
              ids.length ? el('div', { class: 'facts' }, ...ids.map((k) => {
                const row = c[k];
                const kind = CHECK_KINDS.find(([id]) => id === k);
                return factRow(kind ? kind[1] : k, `${row.text}${row.at ? ` · ${ago(row.at)}` : ''}`);
              })) : null,
              el('div', { class: 'row' },
                markify(el('button', { onclick: () => openChecks(it.id) }, 'Run the checks…'), 'check', 'Run the service checks')),
            ];
          })(),

          el('label', { class: 'f' }, 'Ports on the device'), totalIn,
          el('p', { class: 'hint' }, `The scan found ${inUse.length} open port${inUse.length === 1 ? '' : 's'}.`
            + ' The total is a guess from the device type; set the real number if you know it.'),
          el('div', { class: 'nc-size top' }, el('span', {}, 'Port grid'), gridWrap),
          el('h5', {}, 'Port speed and plug'),
          el('p', { class: 'hint' }, 'One speed for a port, and the plug in it. SFP+ is the usual 10 Gbit/s fibre port; a port with two speeds takes the faster one.'),
          speedWrap,

          el('h5', {}, 'Role on the map'),
          el('label', { class: 'f' }, 'Device type'), typeSel,
          el('label', { class: 'f' }, 'Body shape'), bodySel,
          el('label', { class: 'f' }, 'Name on the map'), nameIn,
          el('p', { class: 'hint' }, (() => {
            const g = guessType(d);
            return g.shape ? `Guessed from ${g.why}. A type you pick here stays.` : 'The scan has no guess for this device. Pick a type.';
          })()),

                  ),
        badges: el('div', { class: 'part', hidden: true },
          el('h5', {}, 'Badges'),
          el('p', { class: 'hint' }, 'One or more small pictures and marks. The body of the tile says the role; a badge says what it is, how it is, or a warning.'),
          badgeWrap,
          libWrap,
          fileIn),
        text: el('div', { class: 'part', hidden: true },
          el('h5', {}, 'Text'),
          el('p', { class: 'hint' }, 'A layout is a template of words for this object, with its own place and size. Add more than one to put words in more than one spot. Four is the cap. Save keeps them on this object; until then the tile follows the panel default.'),
          textWrap),
        look: el('div', { class: 'part', hidden: true },
          el('h5', {}, 'Look'),
          el('div', { class: 'row' },
            el('div', { class: 'col' }, el('span', {}, 'Fill'), fillIn),
            el('div', { class: 'col' }, el('span', {}, 'Line'), strokeIn)),
          el('label', { class: 'hint' }, follow, ' Follow the state colour')),
      };
      for (const [k, label] of [['facts', 'Facts'], ['badges', 'Badges'], ['text', 'Text'], ['look', 'Look']]) {
        tabRow.append(el('button', { class: 'tab', 'data-part': k, onclick: () => showPart(k) }, label));
      }
      tabRow.firstChild.classList.add('on');
      body.append(parts.facts, parts.badges, parts.text, parts.look);
      // The moves that are true for this device, one press away.
      const portal = portalOf(d);
      const quick = el('div', { class: 'nc-card-quick' },
        iconBtn('rename', 'Rename the device', () => openNameEditor(it, d), { sm: true }),
        iconBtn('size', 'Size…', () => {
          try { CraftBoard.run('select', { ids: [it.id] }); } catch { /* older board */ }
          openSize();
        }, { sm: true }),
        iconBtn(it.sizeLocked ? 'unlock' : 'lock', it.sizeLocked ? 'Unlock the size' : 'Lock the size',
          () => toggleSizeLock(it), { sm: true }),
        iconBtn('scan', 'Scan this device…', () => askScan(it, d), { sm: true }),
        iconBtn('connect', 'Link to another system…', () => pickConnect(it, d), { sm: true }),
        iconBtn('fan', 'Fan out the wires…', () => openFan(it.id), { sm: true }),
        iconBtn('pin', 'Pin — a point a line can pass through', () => addPin(it), { sm: true }),
        iconBtn('copy', 'Copy the address', () => copyText(d.ip || nameOf(d)), { sm: true }),
        portal ? iconBtn('external', 'Open the portal', () => window.open(portal.url, '_blank', 'noopener'), { sm: true }) : null,
        iconBtn('status', 'Status…', () => openStatus(), { sm: true }),
        iconBtn('live', 'Pulse — a live echo and port test', () => pulseCard(), { sm: true }),
        iconBtn('check', 'Checks…', () => openChecks(it.id), { sm: true }));
      devCard.replaceChildren(
        el('header', {}, el('span', { class: 'dot', style: { background: (SKIN[state] || SKIN.stale).stroke } }),
          el('b', {}, nameOf(d)),
          dbg('nc-dev'),
          el('button', { class: 'x', title: 'Close', onclick: closeDevice }, '×'),
          el('span', { class: 'nc-dev-meta' }, `${d.ip || 'no address'} · ${state === 'maint' ? 'maintenance' : state}`
            + ` · ${(d.ports || []).length} open`)),
        quick,
        tabRow,
        body,
        el('div', { class: 'acts' },
            markify(el('button', { class: 'main', onclick: () => saveDevice(id, d, {
              nameIn, hostIn, totalIn, shapeSel: typeSel, bodySel, fillIn, strokeIn, follow, maintIn,
              badges: () => orderBadges(badgeList.map((b) => ({ ...b }))),
              texts: () => textList.filter((t) => String(t.tpl || '').trim())
                .map((t) => ({ tpl: t.tpl, at: t.at, size: t.size })),
              grid: () => (gridOff ? 'off' : gridFrom(portsOnCard(), portRows, portFlow)),
              rows: () => portRows,
              flow: () => portFlow,
              size: () => portSizeNow,
              speeds: () => speedMap,
              media: () => mediaMap,
              duplex: () => duplexMap,
              portAt: () => portAt(),
              noState: () => noState && !badgeList.some((b) => b.kind === 'state'),
            }) }, 'Save device'), 'save', 'Save device'),
            markify(el('button', { onclick: closeDevice }, 'Close'), 'close', 'Close the card')));
      devCard.hidden = false;
      // A badge can ask for its own part of the card, so two presses on a badge
      // land on the row that badge owns.
      if (want && parts[want]) showPart(want);
      if (focusBadge >= 0) {
        const row = badgeWrap.children[focusBadge];
        if (row) {
          row.classList.add('focus');
          row.scrollIntoView({ block: 'center' });
          setTimeout(() => row.classList.remove('focus'), 2200);
        }
      }
    }

    // A picture from your disk, made small enough for a badge.
    function pickBadge(file, done) {
      if (!file || !file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 96;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * scale));
          c.height = Math.max(1, Math.round(img.height * scale));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          try { done(c.toDataURL('image/png')); } catch { /* the picture is too big */ }
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    }

    function saveDevice(id, d, f) {
      const name = f.nameIn.value.trim() || nameOf(d);
      const type = f.shapeSel.value;
      const open = Array.isArray(d.ports) ? d.ports.length : 0;
      const total = Math.max(open, Math.min(512, Math.round(Number(f.totalIn.value) || 0)));
      const patch = {
        id,
        portTotal: total,
        shape: f.bodySel.value,
        badges: f.badges().filter((b) => b.src || b.kind !== 'type'),
        badge: '',
        shapePicked: true,
        titlePicked: name !== nameOf(d),
        texts: f.texts(),
        // The card is a per-object choice, so the panel default stops here.
        textAuto: false,
        portGrid: f.grid(),
        portRows: f.rows(),
        portFlow: f.flow(),
        portAt: f.portAt(),
        portSize: f.size(),
        portSpeeds: f.speeds(),
        portMedia: f.media(),
        portDuplex: f.duplex(),
        noState: Boolean(f.noState()),
      };
      // With own layouts the words come from them; without, the name stays first.
      if (!patch.texts.length) {
        const lines = labelFor(d, factsOn, total, type).split('\n');
        lines[0] = name;
        patch.label = lines.join('\n');
      } else {
        const inside = patch.texts.find((t) => t.at === 'inside');
        const full = inside ? textOf(inside.tpl, { ...d, name }, { portTotal: total, shape: type }) : '';
        patch.label = full ? full.split('\n')[0] : name;
      }
      // The words we just wrote are ours: a poll may put the layout back
      // over the first line without mistaking it for a person's typing.
      patch.labelOwn = patch.label;
      // A name a person gave lives on the title badge, so the body can hold
      // the text layout. The scan name shows when there is no such name.
      patch.title = name !== nameOf(d) ? name : '';
      patch.maint = Boolean(f.maintIn && f.maintIn.checked);
      // The host name is kept in the record on the tile, so it stays with the
      // board when the scan is gone.
      const host = String((f.hostIn && f.hostIn.value) || '').trim().slice(0, 120);
      const it = itemsOnBoard().find((x) => x.id === id);
      const base = it && it.facts && typeof it.facts === 'object' ? { ...it.facts } : { ip: d.ip };
      if (host) base.host = host; else delete base.host;
      patch.facts = base;
      if (f.follow.checked) {
        const skin = SKIN[patch.maint ? 'maint' : stateOf(d)] || SKIN.stale;
        patch.fill = skin.fill;
        patch.stroke = skin.stroke;
        patch.tint = false;
      } else {
        patch.fill = f.fillIn.value;
        patch.stroke = f.strokeIn.value;
        patch.tint = true;
      }
      try { CraftBoard.run('update', patch); } catch (e) { return say(`Could not save the tile: ${e.message}`, true); }
      // The look follows at once: a maintenance tile goes amber, its ring too.
      paint({ quiet: true }).catch(() => {});
      closeDevice();
      say(`Saved ${name} · ${total ? `${open} of ${total} ports` : 'no port total'}. Undo takes it back.`);
      scheduleRefreshUi();
    }

    // Two quick presses on one device tile open the dialog. The board starts an
    // inline edit on the first press, so the browser's own double-click never
    // arrives; this reads the presses itself. Everywhere else the board keeps
    // its own double-click.
    let lastTap = { id: '', at: 0, badge: -1 };
    if (stage) {
      stage.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const boxEl = e.target instanceof Element ? e.target.closest('.box') : null;
        const id = boxEl && boxEl.dataset.id;
        if (!id) return;
        const it = itemsOnBoard().find((x) => x.id === id);
        // A board card opens its board on the second press, as a device tile
        // opens its card.
        if (isBoardCard(it)) {
          const now = Date.now();
          if (lastTap.id === id && now - lastTap.at < 450) {
            lastTap = { id: '', at: 0, badge: -1 };
            e.preventDefault();
            e.stopPropagation();
            openBoardRef(it);
          } else {
            lastTap = { id, at: now, badge: -1 };
          }
          return;
        }
        if (!followed(it)) return;
        // A press on a badge counts as a press on that badge, so two presses
        // open the badge's own row and not just the card.
        const badgeEl = e.target instanceof Element ? e.target.closest('.box-badge') : null;
        const badge = badgeEl ? [...boxEl.querySelectorAll('.box-badge')].indexOf(badgeEl) : -1;
        const now = Date.now();
        if (lastTap.id === id && lastTap.badge === badge && now - lastTap.at < 450) {
          lastTap = { id: '', at: 0, badge: -1 };
          e.preventDefault();
          e.stopPropagation();
          // The words count too: the name box waits, so it never opens first.
          cancelNameWait();
          const label = boxEl.querySelector('.box-label');
          if (label && label.contentEditable === 'true') label.blur();
          if (badge >= 0) {
            closeBadgeEditor();
            openDevice(id, 'badges', badge);
          } else {
            openDevice(id);
          }
          return;
        }
        lastTap = { id, at: now, badge };
      }, true);
      // The board's own double-click on the words opens its editor. A device
      // tile takes the card instead, so that editor never starts.
      stage.addEventListener('dblclick', (e) => {
        const boxEl = e.target instanceof Element ? e.target.closest('.box') : null;
        if (!boxEl) return;
        const it = itemsOnBoard().find((x) => x.id === boxEl.dataset.id);
        if (isBoardCard(it)) {
          e.preventDefault();
          e.stopPropagation();
          openBoardRef(it);
          return;
        }
        if (!followed(it)) return;
        e.preventDefault();
        e.stopPropagation();
      }, true);
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !devCard.hidden) closeDevice();
    });

    // One key for the moves a person repeats: N name, S scan, D card, P
    // properties, F fan out, L link. Only when one object is picked and no
    // field has the keys.
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const t = e.target;
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]')) return;
      let sel = [];
      try { sel = CraftBoard.run('info').selected || []; } catch { return; }
      if (sel.length !== 1) return;
      const it = itemsOnBoard().find((x) => x.id === sel[0]);
      if (!it) return;
      const d = deviceFor(it);
      const k = e.key.toLowerCase();
      if (k === 'n' && d) { e.preventDefault(); openNameEditor(it, d); }
      else if (k === 's' && d) { e.preventDefault(); askScan(it, d); }
      else if (k === 'd' && d) { e.preventDefault(); openDevice(it.id); }
      else if (k === 'p') { e.preventDefault(); openProps(); }
      else if (k === 'f' && d) { e.preventDefault(); openFan(it.id); }
      else if (k === 'l' && d) { e.preventDefault(); pickConnect(it, d); }
    });

    let uiTimer = 0;
    function scheduleRefreshUi() {
      clearTimeout(uiTimer);
      uiTimer = setTimeout(() => {
        showFacts(); showUnplaced(); drawSection(); updateCounts(); drawRisk();
        // A board card and a pip follow the board, not only a scan. A switch or
        // an edit paints them at once.
        markTiles();
        // The host map is a snapshot of the same poll: redraw it while it is open.
        const hb = document.getElementById('nc-hosts');
        if (hb && !hb.hidden) drawHosts();
      }, 150);
    }

    // Boards made before the device field: move their links onto the boxes, once.
    function migrate() {
      const m = readLegacy();
      if (!m) return 0;
      const id = boardId();
      const old = m.boards[id];
      if (!old) return 0;
      const all = itemsOnBoard();
      let moved = 0;
      for (const [itemId, key] of Object.entries(old)) {
        const it = all.find((x) => x.id === itemId);
        if (!it || it.device || typeof key !== 'string') continue;
        try { CraftBoard.run('update', { id: itemId, device: key }); moved += 1; } catch { /* gone */ }
      }
      delete m.boards[id];
      writeLegacy(m);
      return moved;
    }

    // One sentence about where the data came from.
    function sourceLine() {
      const n = data ? Object.keys(data.devices || {}).length : 0;
      if (!data) return 'No device data yet.';
      if (sample) return `Sample data: ${n} made-up devices. Press Refresh to try PluginsCraft.`;
      const up = Object.values(data.devices || {}).filter((d) => d.alive).length;
      return `${n} devices, ${up} answering. From ${data.range || 'the scan'}.`;
    }

    async function refresh(show) {
      if (busy) return;
      busy = true;
      if (show) say('Asking PluginsCraft…');
      log('in', 'Scan: asking the server for scan.state');
      try {
        const j = await callApi({ do: 'scan.state' });
        const wasRunning = running();
        data = j.devices || { devices: {} };
        // The poll time, in milliseconds. The answer may name it in seconds or
        // as an ISO string. When the same time comes twice, one millisecond
        // keeps the two polls apart, so each read gets its own line.
        const seen = stamp(data.at);
        log('in', `Scan: ${Object.keys(data.devices || {}).length} devices from ${data.range || 'the scan'} · scan ${seen ? logTime(seen) : 'no time'}`);
        applyImport();
        job = (j.state && j.state.job) || null;
        sample = false;
        await paint({ quiet: true });
        if (running()) say(`Scanning ${job.i} of ${job.total} · ${job.found} answered.`);
        else if (wasRunning && job) say(job.state === 'stopped'
          ? `Scan stopped: ${job.found} of ${job.total} answered.`
          : `Scan finished: ${job.found} of ${job.total} answered.`);
        else say(sourceLine());
        if (scanRes.on) drawScanRes();
        syncScanButtons();
        scheduleRefreshUi();
        clearTimeout(timer);
        timer = setTimeout(() => { refresh(false).catch(() => {}); }, running() ? 4000 : POLL_MS);
      } catch (e) {
        // Keep whatever is on the board, and do not talk over an action the user
        // just took; only the footnote changes, and only after a pause.
        if (Date.now() - spokeAt > 6000) {
          const where = API_BASE ? ` at ${API_BASE}` : '';
          if (e.login) say(`PluginsCraft${where} wants a sign-in. Sign in to PluginsCraft in this browser, then press Refresh.`, true);
          else if (data) say(`${sourceLine()} PluginsCraft${where} is not answering now (${e.message}).`);
          else say(`PluginsCraft${where} is not reachable from here (${e.message}). Press “Use sample” to try the map.`, true);
        }
        log('err', `Scan failed: ${e.message}`);
        setDot('stale');
      } finally { busy = false; syncScanButtons(); }
    }

    function useSample() {
      data = JSON.parse(JSON.stringify(SAMPLE));
      applyImport();
      sample = true;
      log('warn', 'Sample data: it is never written to the record');
      job = null;
      clearTimeout(timer);
      say(sourceLine());
      paint({ quiet: true }).catch(() => {});
      syncScanButtons();
      scheduleRefreshUi();
    }

    // Recolour the objects whose state changed. Only those, and through
    // `status`, so a poll never fills the undo history. `quiet` keeps a message
    // the caller set, such as a scan that is running.
    async function paint({ quiet = false } = {}) {
      drawSection();
      const all = itemsOnBoard();
      const byKey = new Map();
      for (const it of all) {
        const key = followed(it);
        if (key && !byKey.has(key)) byKey.set(key, it.id);
      }
      // The scan when there is one; the record on the tile when there is not.
      const pairs = [];
      if (data) {
        for (const d of Object.values(data.devices || {})) {
          const id = byKey.get(keyOf(d));
          if (!id) continue;
          const it = all.find((x) => x.id === id);
          if (it) pairs.push([it, d]);
        }
      } else {
        for (const it of all) {
          const d = deviceFor(it);
          if (d) pairs.push([it, d]);
        }
      }
      let changed = 0;
      // A board from before badges, with no scan to read: the drawing on the
      // tile is the type. Move it to the badge and give the body its role shape.
      for (const it of all) {
        if (!followed(it) || it.shapePicked || !SCAN_SHAPES.has(it.shape)) continue;
        const type = it.shape;
        try {
          CraftBoard.run('status', { id: it.id, shape: MAIN_SHAPE[type] || 'process', badges: [typeBadge(type)] });
          changed += 1;
        } catch { /* gone */ }
      }
      // One storage read for the whole poll, not one for each tile.
    const fmode = fillBy();
    const seenStamp = new Date().toISOString();
    for (const [it, d] of pairs) {
        const id = it.id;
        // Fill by: the state is the truth, but a person can colour the tiles
        // by port count, fault score or ping loss for a moment. A tile with a
        // colour of its own keeps it, so a view never eats a careful choice.
        const skin = fillSkinOf(it, d, fmode);
        const next = it.tint ? {} : { fill: skin.fill, stroke: skin.stroke };
        // The shape says the role; the badges say what the thing is and how it
        // is. A poll keeps them true to the scan until a person sets a type.
        const type = stencilOf(d);
        const main = MAIN_SHAPE[type] || 'process';
        const oldBadges = badgesOf(it);
        let wantBadges = oldBadges;
        if (SCAN_SHAPES.has(it.shape) && !it.shapePicked) {
          // A board from before badges: the device drawing was the body. Move
          // that drawing into a badge and give the body its role shape.
          if (it.shape !== main) next.shape = main;
          wantBadges = [typeBadge(it.shape)];
        } else {
          if (!it.shapePicked && it.shape !== main) next.shape = main;
          // One circle holds the icon and its colour. The old inner ring goes.
          if (!it.noState && oldBadges.some(autoRing)) next.noState = true;
          wantBadges = oldBadges.filter((b) => it.noState || !autoRing(b));
          wantBadges = wantBadges.map((b) => (b.kind === 'type' && !it.shapePicked
            ? { ...b, src: type ? `type:${type}` : '' }
            : b));
          if (!wantBadges.some((b) => b.kind === 'type')) {
            wantBadges = [typeBadge(type || 'process'), ...wantBadges];
          }
          wantBadges = wantBadges.map((b) => (b.kind === 'state' ? { ...b, tone: tileState(it, d) } : b));
        }
        // A text badge holds the words you typed. It starts with the name, then
        // stays as you left it: a poll does not write over it.
        wantBadges = wantBadges.filter((b) => b.src || b.kind !== 'type');
        if (!sameFacts(wantBadges, oldBadges)) next.badges = wantBadges;
        // A label stays ours until a person types on the tile: then it is
        // frozen. labelOwn is the exact text NetCraft wrote last time.
        const ours = it.labelOwn ? it.label === it.labelOwn : labelIsOurs(it, d);
        // Text layouts: the words of each one, filled from the record now. A
        // tile with its own layouts uses them; the rest follow the default.
        const rec = { ...d, ...(it.maint ? { maint: true } : {}), ...(it.title ? { name: it.title } : {}) };
        const tsize = display.tsize || 'm';
        const ownTexts = Array.isArray(it.texts) && it.texts.length ? it.texts : null;
        // An old big-icon tile keeps the words in its info box.
        const legacy = !ownTexts && typeof it.info === 'string' && it.info.trim()
          ? [{ tpl: it.info, at: 'box' }] : null;
        // A tile that still follows the default takes the panel's layout now,
        // so a change to the default reaches it. A saved card does not.
        const useDefault = !legacy && (it.textAuto === true || (!ownTexts && it.textAuto !== false));
        const src = legacy || (useDefault ? [{ tpl: tplOfDisplay(), at: display.label || 'inside' }] : (ownTexts || []));
        const wantTexts = src.map((t) => {
          const tpl = String(t.tpl || '') || tplOfDisplay();
          return { tpl, at: t.at || 'box', size: t.size || tsize, text: textOf(tpl, rec, it) };
        });
        if (useDefault && it.textAuto !== true) next.textAuto = true;
        if (legacy && it.textAuto !== false) next.textAuto = false;
        const insideT = wantTexts.find((t) => t.at === 'inside' && t.text);
        const boxed = wantTexts.some((t) => t.at === 'box' && t.text);
        if (!sameFacts(wantTexts, it.texts)) next.texts = wantTexts;
        if (boxed !== Boolean(it.badgeBig)) next.badgeBig = boxed;
        // The usual port face for the type. A tile with a table, or with Off,
        // keeps what it has; only a tile that never chose one follows the type.
        // One ping sample per poll, and at most one in twenty seconds. A
        // refresh in a hurry does not count twice.
        if (!it.maint) {
          const now = Date.now();
          if (now - (Number(it.scoreAt) || 0) > 20000) {
            const sample = `${pingsOf(it)}${tileState(it, d) === 'down' ? '0' : '1'}`.slice(-PING_MAX);
            next.pings = sample;
            next.scoreAt = now;
          }
        }
        const score = scoreOf({ pings: next.pings ?? it.pings }, tileState(it, d) === 'down');
        if (score !== null && score !== it.score) next.score = score;
        const face = PORT_TABLE_GUESS[typeOf(it, d)];
        if (face && !it.portGrid) {
          next.portGrid = gridFrom(portsTotal(it, d), face.rows, face.flow);
          if (it.portRows !== face.rows) next.portRows = face.rows;
          if (it.portFlow !== face.flow) next.portFlow = face.flow;
        }
        // Words a person typed after our last write win over the layout. A poll
        // must not put the template back over them.
        const typed = it.labelOwn ? it.label !== it.labelOwn : !labelIsOurs(it, d);
        if (!typed && (it.titlePicked || ours)) {
          const full = relabel(it, d);
          // Words in a box under the picture: the body keeps the name and the
          // picture grows. Words in the body replace the name.
          const label = insideT ? insideT.text : boxed ? (full.split('\n')[0] || nameOf(d)) : full;
          if (label !== it.label) next.label = label;
          if (it.labelOwn !== label) next.labelOwn = label;
          // Room for the words, but only on a tile that never moved from a size
          // NetCraft gave it.
          const want = SIZE_H[display.size] || 156;
          if (factsOn && !it.sizePicked && it.w === TILE_W && TILE_HEIGHTS.includes(it.h) && it.h !== want) {
            next.h = want;
            next.fontSize = SIZE_FONT[display.size] || 11;
          }
        }
        // The record on the tile always matches the scan; status adds no undo.
        const facts = factsFor(d, it.facts);
        if (!sameFacts(facts, it.facts)) next.facts = facts;
        // The first time each port was seen open. A port that closes keeps its
        // date, so the card can name it after it is gone.
        const seenMap = { ...(it.portSeen || {}) };
        let seenNew = false;
        for (const p of (Array.isArray(facts.ports) ? facts.ports : [])) {
          const k = String(Math.round(Number(p)));
          if (!Number(k) || seenMap[k]) continue;
          seenMap[k] = seenStamp;
          seenNew = true;
        }
        const seenKeys = Object.keys(seenMap);
        if (seenKeys.length > 128) {
          for (const k of seenKeys.sort((a, b) => String(seenMap[a]).localeCompare(String(seenMap[b])))
            .slice(0, seenKeys.length - 128)) delete seenMap[k];
          seenNew = true;
        }
        if (seenNew) next.portSeen = seenMap;
        const sameSkin = it.tint || (it.fill === skin.fill && it.stroke === skin.stroke);
        if (sameSkin && next.h === undefined && next.facts === undefined && next.badge === undefined
          && next.badges === undefined
          && next.shape === undefined && next.label === undefined && next.badgeBig === undefined
          && next.texts === undefined && next.textAuto === undefined
          && next.portGrid === undefined && next.portRows === undefined
          && next.portFlow === undefined && next.portSeen === undefined && next.pings === undefined
          && next.score === undefined && next.scoreAt === undefined
          && next.noState === undefined) continue;
        try { CraftBoard.run('status', { id, ...next }); changed += 1; } catch { /* gone */ }
      }
      // Links: a connection between two device tiles takes the colour of its
      // worse end, and says the rate and the state, the way a network map does.
      const byId = new Map(all.map((x) => [x.id, x]));
      for (const a of all) {
        if (a.type !== 'arrow' || !a.from || !a.to) continue;
        const one = byId.get(a.from);
        const two = byId.get(a.to);
        const d1 = one && followed(one) ? deviceFor(one) : null;
        const d2 = two && followed(two) ? deviceFor(two) : null;
        if (!d1 || !d2) continue;
        const st = linkState(tileState(one, d1), tileState(two, d2));
        const skin = SKIN[st] || SKIN.up;
        const text = [rateText(a.speed), st === 'maint' ? 'maintenance' : st].filter(Boolean).join(' · ');
        const next = {};
        if (a.color !== skin.stroke) next.color = skin.stroke;
        // A label a person typed stays; ours follows the network.
        if (!a.label || a.label === a.labelOwn) {
          if (a.label !== text) next.label = text;
          if (a.labelOwn !== text) next.labelOwn = text;
        }
        if (!Object.keys(next).length) continue;
        try { CraftBoard.run('status', { id: a.id, ...next }); changed += 1; } catch { /* gone */ }
      }

      if (data) recordScan();
      markTiles();
      keepHoverPin();
      if (!quiet) {
        if (changed) say(`${sourceLine()} ${changed} tile${changed === 1 ? '' : 's'} recoloured.`);
        else say(sourceLine());
      }
      scheduleRefreshUi();
      return changed;
    }

    // Add one device object for each device not yet on this board. One undo step.
    async function place() {
      if (!data) return say('No device data yet.', true);
      const devices = Object.values(data.devices || {});
      if (!devices.length) return say('The scan found no devices.', true);

      const all = itemsOnBoard();
      const have = new Set(all.map(followed).filter(Boolean));
      const missing = devices.filter((d) => !have.has(keyOf(d)));
      if (!missing.length) return say('Every device in the scan is already on this board.');

      // A box that is already drawn but not linked is adopted by its label, not
      // doubled. The first two lines are the name and the address; a facts line
      // below them does not stop the match. Adoption writes a key and changes no
      // pixels, so it is not an undo step; the Add itself is one step.
      const stem = (text) => String(text || '').split('\n').slice(0, 2).join('\n');
      const loose = new Map();
      for (const it of all) {
        if (it.type !== 'box' || followed(it)) continue;
        const key = stem(it.label);
        if (key.trim() && !loose.has(key)) loose.set(key, it.id);
      }

      const toAdd = [];
      let adopted = 0;
      for (const d of missing) {
        const lab = `${nameOf(d)}\n${d.ip}`;
        const found = loose.get(lab);
        if (found) {
          try { CraftBoard.run('status', { id: found, device: keyOf(d) }); adopted += 1; } catch { /* gone */ }
          loose.delete(lab);
        } else toAdd.push(d);
      }

      // Below whatever is already on the board, so nothing lands on top.
      const { top } = belowBoard();
      const tiles = toAdd.map((d, i) => tileFor(d, i, top));

      let added = 0;
      if (tiles.length) {
        let res;
        try { res = CraftBoard.run('import', { items: tiles }); }
        catch (e) { return say(`Could not add the tiles: ${e.message}`, true); }
        added = (res.ids || []).length;
      }
      setDot('up');
      log('map', `Map: ${added} tile${added === 1 ? '' : 's'} added, ${adopted} linked to a device`);
      const said = [];
      if (added) said.push(`Added ${added} tile${added === 1 ? '' : 's'} in one step.`);
      if (adopted) said.push(`Linked ${adopted} tile${adopted === 1 ? '' : 's'} that ${adopted === 1 ? 'was' : 'were'} already drawn.`);
      if (added) say(`${said.join(' ')} Undo takes back the add.`);
      else if (adopted) say(said.join(' '));
      else say('Nothing to add.');
      scheduleRefreshUi();
    }

    // The tiles stay; they stop following devices.
    function forget() {
      const all = itemsOnBoard().filter((it) => followed(it));
      let n = 0;
      for (const it of all) {
        try { CraftBoard.run('status', { id: it.id, device: '' }); n += 1; } catch { /* gone */ }
      }
      say(n ? `${n} tile${n === 1 ? '' : 's'} no longer follow a device. The tiles stay where they are.`
        : 'No tile on this board follows a device.');
      scheduleRefreshUi();
    }

    // Facts and lean view are display choices. They are kept for the next visit
    // and change no layout of yours.
    function setFacts(on) {
      factsOn = Boolean(on);
      writeFlag('netcraft.facts', factsOn);
      paint().catch(() => {});
      scheduleRefreshUi();
      return factsOn;
    }

    function setLean(on) {
      leanOn = Boolean(on);
      writeFlag(LEAN_KEY, leanOn);
      applyLean();
      return leanOn;
    }

    // The title plate above every tile. A dense map reads better without it;
    // the plates stay on the objects, so one press brings them back.
    function setPlates(on) {
      platesOn = Boolean(on);
      writeFlag('netcraft.plates', platesOn);
      document.body.classList.toggle('nc-no-plates', !platesOn);
      const label = platesOn ? 'Plates: on' : 'Plates: off';
      platesBtn.title = label;
      platesBtn.setAttribute('aria-label', label);
      platesBtn.setAttribute('aria-pressed', String(platesOn));
      refreshViewSoon();
      return platesOn;
    }

    // A small handle for scripts and the console, the same way FlowCraft offers
    // window.CraftBoard. The Network tab of the ribbon calls these.
    // ---------------------------------------------------------------- the record
    // Every scan that differs from the one before goes into a small SQLite file
    // in this browser (js/facts-db.js). The live map says what answers now; the
    // record says what happened, which is what a fault needs. The sample data is
    // made up, so it never goes in.
    // One line per poll, even when the poll changes nothing. The poll time is
    // the time this page read the scan, not the scan time: a server may answer
    // with a two-hour-old snapshot, and the read still happened now. A repaint
    // of the same snapshot writes nothing, because the snapshot object is the
    // same one. `lastReadAt` keeps two reads in one millisecond apart.
    let recordedData = null;
    let recording = false;
    let lastReadAt = 0;

    function recordScan() {
      if (!data || sample || recording || data === recordedData) return;
      const snap = data;
      const at = Math.max(Date.now(), lastReadAt + 1);
      lastReadAt = at;
      const list = Object.values(snap.devices || {}).map((d) => ({
        ip: String(d.ip || ''), name: String(d.name || ''), mac: String(d.mac || ''),
        ports: Array.isArray(d.ports) ? d.ports.map(Number).filter((p) => p > 0 && p < 65536) : [],
      })).filter((d) => d.ip);
      if (!list.length) return;
      const portCount = list.reduce((n, d) => n + d.ports.length, 0);
      log('sort', `Sort: ${list.length} device${list.length === 1 ? '' : 's'} · ${portCount} open port${portCount === 1 ? '' : 's'}`);
      recording = true;
      // The stamp is kept only when the write came back, or when the record
      // says it already has this poll. A failed write must not stop the next try.
      records.record({ at: new Date(at).toISOString(), devices: list })
        .then(async (res) => {
          recordedData = snap;
          if (res && res.same) {
            log('record', `Record: poll ${logTime(at)} was already written`);
          } else {
            const events = Number(res && res.events) || 0;
            log('record', `Record: poll ${logTime(at)} · ${events} change${events === 1 ? '' : 's'}`);
            await loadClosed();
            log('map', `Map: ${itemsOnBoard().length} object${itemsOnBoard().length === 1 ? '' : 's'} on this board`);
          }
          drawDigest().catch(() => {});
          return null;
        })
        .catch((err) => { log('err', `Record: ${err.message}`); })
        .then(() => { recording = false; });
    }
    // A page that closes writes what it has. IndexedDB may finish the write
    // after the page is gone; this is the best a page can do.
    window.addEventListener('pagehide', () => { records.flush().catch(() => {}); });

    // The closed ports, by address. The card draws them at once and the record
    // is read when a card opens or a scan changes, not on every frame.
    const closedByIp = new Map();
    let closedLoaded = false;
    async function loadClosed() {
      try {
        const rows = await records.closed(600);
        closedByIp.clear();
        for (const r of rows) {
          const key = String(r.ip);
          if (!closedByIp.has(key)) closedByIp.set(key, []);
          closedByIp.get(key).push({ port: Number(r.port), last: String(r.last_at) });
        }
        closedLoaded = true;
      } catch { /* the SQL engine is not here */ }
      return closedByIp;
    }

    const historyWin = makeWindow('history', 'History', el('div', {}));
    const hBody = historyWin.querySelector('.nc-win-body');
    const hOut = el('div', {});
    const hSQL = el('textarea', { class: 'nc-paste', rows: '2', spellcheck: 'false',
      placeholder: "SELECT ip, port, first_at FROM port WHERE ip = '192.168.43.8' AND open = 1" });
    const hRes = el('div', { class: 'nc-hist-wrap', hidden: true });

    const hWhen = (iso) => {
      if (!iso) return '—';
      const t = Date.parse(iso);
      if (!Number.isFinite(t)) return String(iso);
      const mins = Math.round((Date.now() - t) / 60000);
      if (mins < 1) return 'just now';
      if (mins < 120) return `${mins} min ago`;
      return new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    };
    const hTable = (heads, rows) => el('table', { class: 'nc-hist-table' },
      el('thead', {}, el('tr', {}, ...heads.map((h) => el('th', {}, h)))),
      el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c, i) => el('td', { class: i === 0 ? 'n' : '' }, String(c ?? '')))))));
    const hLines = (rows, text, empty = 'None.') => (rows.length
      ? el('div', { class: 'nc-hist-list' }, ...rows.map((r) => el('div', {}, text(r))))
      : el('p', { class: 'nc-more' }, empty));
    const hHead = (text) => el('p', { class: 'nc-type' }, el('b', {}, text));

    async function drawHistory() {
      hOut.replaceChildren(el('p', { class: 'nc-more' }, 'Reading the record…'));
      try {
        const [sum, changes, now, pollRows] = await Promise.all([records.summary(), records.recent(30),
          records.openNow(), records.polls(12)]);
        const count = (k, v) => el('span', {}, k, el('b', {}, String(v)));
        hOut.replaceChildren(
          el('div', { class: 'nc-hist-counts' },
            count('Polls', sum.polls), count('Devices', sum.devices), count('Open ports', sum.openPorts),
            count('Closed ports', sum.closedPorts), count('Changes 7 days', sum.changes)),
          el('p', { class: 'nc-more' }, sum.polls
            ? `First line ${hWhen(sum.first)} · last poll ${hWhen(sum.last)}`
            : 'The record is empty. The sample data is not written down; a live scan adds one line per poll. Press Refresh on the map, then press Refresh here.'),
          hHead('Poll digest'),
          el('div', { class: 'nc-hist-wrap' }, pollRows.length
            ? hTable(['When', 'Devices', 'Changes'], pollRows.map((r) => [hWhen(r.at), r.total, r.changes]))
            : el('p', { class: 'nc-more' }, 'No poll yet. A poll that finds no new device or port still adds a line here.')),
          hHead('What changed'),
          el('div', { class: 'nc-hist-wrap' }, changes.length
            ? hTable(['When', 'Device', 'What'], changes.map((r) => [hWhen(r.at), `${r.name || ''} ${r.ip}`.trim(), r.text]))
            : el('p', { class: 'nc-more' }, 'No change yet.')),
          hHead('Ports closed'),
          hLines(now.closed.slice(0, 8), (r) => `${r.ip} · port ${r.port} · ${hWhen(r.last_at)}`,
            'No port has closed in the record.'),
          hHead('Away now'),
          hLines(now.away.slice(0, 8), (r) => `${r.name || r.ip} · ${r.ip}${r.away_at ? ` · since ${hWhen(r.away_at)}` : ''}`,
            'Every device that was seen is here now.'),
          hHead('New ports, 7 days'),
          hLines(now.newPorts.slice(0, 8), (r) => `${r.ip} · port ${r.port} · ${hWhen(r.first_at)}`,
            'No new port in the last 7 days.'),
        );
      } catch (err) {
        hOut.replaceChildren(el('p', { class: 'nc-more' },
          `The record did not load: ${err.message}. A private window may block it.`));
      }
    }

    const hBtn = (label, key, onclick, extra = {}) => el('button', {
      class: `nc-word${extra.danger ? ' danger' : ''}`,
      title: extra.title || label,
      onclick,
    }, iconSvg(key), el('span', {}, label));

    async function runHistorySQL() {
      const text = hSQL.value.trim();
      if (!text) { hRes.hidden = true; return; }
      const reads = /^\s*(select|with|pragma|explain)/i.test(text);
      try {
        const out = await records.run(text);
        const set = out.find((r) => r.columns && r.columns.length);
        if (!set) {
          hRes.replaceChildren(el('p', { class: 'nc-more' }, 'Done.'));
          hRes.hidden = false;
        } else {
          const rows = set.values.slice(0, 200).map((v) => v.map((c) => (c === null ? '' : c)));
          hRes.replaceChildren(hTable(set.columns, rows), el('p', { class: 'nc-more' },
            `${set.values.length} row${set.values.length === 1 ? '' : 's'}`
            + (set.values.length > 200 ? ', first 200 shown' : '') + (out.length > 1 ? `, ${out.length} results` : '')));
          hRes.hidden = false;
        }
        if (!reads) drawHistory();
      } catch (err) {
        hRes.replaceChildren(el('p', { class: 'nc-more' }, `The query failed: ${err.message}`));
        hRes.hidden = false;
      }
    }

    function copyHistoryTable() {
      const t = hRes.querySelector('table');
      if (!t) { say('Run a query first.', true); return; }
      const text = [...t.querySelectorAll('tr')]
        .map((tr) => [...tr.children].map((c) => `"${c.textContent.replace(/"/g, '""')}"`).join(',')).join('\n');
      copyText(text);
    }

    async function saveHistoryFile() {
      try {
        const bytes = await records.bytes();
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/x-sqlite3' }));
        const a = el('a', { href: url, download: 'netcraft-history.sqlite' });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
        say('The record is saved as netcraft-history.sqlite.');
      } catch (err) { say(err.message, true); }
    }

    function openHistory() {
      openWindow('history');
      drawHistory();
      drawDigest().catch(() => {});
      if (!closedLoaded) loadClosed().catch(() => {});
    }

    // ------------------------------------------------------------------ path
    // The shortest chain of needs between two tiles. A need is a link whose
    // head is the thing that is needed, so the walk takes the link in both
    // directions: a chain answers "how is this one tied to that one".
    function pathBetween(a, b) {
      if (!a || !b) return null;
      if (a === b) return [];
      const links = needLinks();
      const prev = new Map();
      const seen = new Set([a]);
      const queue = [a];
      while (queue.length) {
        const cur = queue.shift();
        for (const l of links) {
          const next = l.from === cur ? l.to : l.to === cur ? l.from : '';
          if (!next || seen.has(next)) continue;
          seen.add(next);
          prev.set(next, { from: cur, link: l });
          if (next === b) {
            const steps = [];
            let at = b;
            while (at !== a && prev.has(at)) {
              const p = prev.get(at);
              steps.unshift({ from: p.from, to: at, link: p.link });
              at = p.from;
            }
            return steps;
          }
          queue.push(next);
        }
      }
      return null;
    }

    const pathWin = makeWindow('path', 'Path between two tiles', el('div', {}));
    function openPath() {
      const tiles = itemsOnBoard().filter((x) => x.type === 'box' && followed(x) && deviceFor(x));
      const body = pathWin.querySelector('.nc-win-body');
      if (tiles.length < 2) {
        body.replaceChildren(el('p', { class: 'nc-more' },
          'A path needs two device tiles. Add a device, then try again.'));
        openWindow('path');
        return;
      }
      let sel = [];
      try { sel = CraftBoard.run('info').selected || []; } catch { /* not ready */ }
      const picked = sel.filter((id) => tiles.some((t) => t.id === id));
      const options = (fallback) => {
        const s = el('select', { 'aria-label': 'A tile for the path' },
          ...tiles.map((t) => {
            const d = deviceFor(t);
            return el('option', { value: t.id }, `${nameOf(d)} · ${d.ip || 'no address'}`);
          }));
        s.value = fallback;
        return s;
      };
      const fromId = picked[0] || tiles[0].id;
      const other = tiles.find((t) => t.id !== fromId) || tiles[0];
      const fromSel = options(fromId);
      const toSel = options(picked[1] && picked[1] !== fromId ? picked[1] : other.id);
      fromSel.setAttribute('aria-label', 'The first tile');
      toSel.setAttribute('aria-label', 'The second tile');
      const out = el('div', { class: 'nc-path-out' });
      const note = el('p', { class: 'nc-sub-note' });
      const tileName = (id) => {
        const t = itemsOnBoard().find((x) => x.id === id);
        const d = t ? deviceFor(t) : null;
        return d ? nameOf(d) : 'a missing tile';
      };
      const draw = () => {
        const a = fromSel.value;
        const b = toSel.value;
        if (a === b) {
          out.replaceChildren(el('p', { class: 'nc-more' }, 'Pick two different tiles.'));
          note.textContent = '';
          return;
        }
        const steps = pathBetween(a, b);
        if (steps === null) {
          out.replaceChildren(el('p', { class: 'nc-more' },
            'No chain of needs joins these two tiles. In Connect…, pick Needs to add one.'));
          note.textContent = '';
          return;
        }
        out.replaceChildren(...steps.map((s) => el('div', { class: 'nc-path-step' },
          el('b', {}, tileName(s.from)),
          el('span', { class: 'nc-path-mid' }, `${s.link.port ? `port ${s.link.port}` : 'a service'}${s.link.why ? ` · ${s.link.why}` : ''}`),
          el('b', {}, tileName(s.to)))));
        note.textContent = `${steps.length} hop${steps.length === 1 ? '' : 's'} from ${tileName(a)} to ${tileName(b)}.`;
      };
      for (const s of [fromSel, toSel]) s.addEventListener('change', draw);
      draw();
      body.replaceChildren(
        el('p', { class: 'nc-more' }, 'The shortest chain of needs between two device tiles. Each step names the port and the reason on the link.'),
        el('div', { class: 'nc-grow' }, el('span', { class: 'k' }, 'From'), fromSel),
        el('div', { class: 'nc-grow' }, el('span', { class: 'k' }, 'To'), toSel),
        out,
        note,
        el('div', { class: 'nc-row' },
          hBtn('Select the chain', 'props', () => {
            const steps = pathBetween(fromSel.value, toSel.value) || [];
            const ids = [fromSel.value, ...steps.map((s) => s.to)];
            try { CraftBoard.run('select', { ids }); } catch { /* gone */ }
            log('out', `Path: ${ids.length} tiles selected between ${tileName(fromSel.value)} and ${tileName(toSel.value)}`);
            say(`${ids.length} tiles on the path are selected.`);
          }, { title: 'Select every tile on the path' }),
          hBtn('Export CSV', 'save', () => {
            const rows = needsCsv();
            downloadText('netcraft-needs.csv', rows, 'text/csv');
            log('out', `Needs exported: ${rows.split('\n').length - 1} rows`);
            say('The needs are saved as a CSV file.');
          }, { title: 'Save every need as a CSV file for a ticket' }),
          hBtn('Copy Mermaid', 'copy', async () => {
            try {
              await navigator.clipboard.writeText(needsMermaid());
              say('The needs are copied as a Mermaid graph.');
            } catch {
              say('The browser blocked the clipboard. Use Export CSV instead.', true);
            }
          }, { title: 'Copy a Mermaid graph of every need' }),
          hBtn('Close', 'close', () => closeWindow('path'))));
      openWindow('path');
    }

    // ----------------------------------------------------------------- debug
    const dFlow = makeFlow(true);
    const dDigest = el('p', { class: 'nc-more' });
    const dNew = el('div', { class: 'nc-debug-new' });
    const dFilter = el('input', { type: 'search', class: 'nc-debug-filter',
      placeholder: 'A word, an address or a kind', 'aria-label': 'Filter the log' });
    const dAll = el('div', { class: 'nc-debug-all' });
    const dCount = el('p', { class: 'nc-more' });
    const dConsole = el('input', { type: 'checkbox' });
    debugWin = makeWindow('debug', 'Debug', el('div', {}));
    const dBody = debugWin.querySelector('.nc-win-body');
    const logText = () => logLines
      .map((l) => `${new Date(l.at).toISOString()} ${String(l.kind).padEnd(6)} ${l.text}`).join('\n');
    const debugLine = (l) => el('div', { class: `nc-debug-line k-${l.kind}` },
      el('span', { class: 't' }, logTime(l.at)), el('b', {}, l.kind), el('span', {}, l.text));
    // A burst (an import, a capture and a record in one second) would redraw
    // every row for each line. One frame at a time is enough.
    let debugQueued = false;
    function drawDebugSoon() {
      if (debugQueued) return;
      debugQueued = true;
      requestAnimationFrame(() => { debugQueued = false; drawDebug(); });
    }
    function drawDebug() {
      const newest = logLines.slice(-15).reverse();
      dNew.replaceChildren(...(newest.length ? newest.map(debugLine)
        : [el('p', { class: 'nc-more' }, 'No line yet. A scan, an import or a link makes one.')]));
      const since = Date.now() - 3600000;
      const hour = logLines.filter((l) => Number(l.at) >= since);
      const count = (k) => hour.filter((l) => l.kind === k).length;
      dDigest.textContent = hour.length
        ? `Last hour: ${hour.length} line${hour.length === 1 ? '' : 's'} · in ${count('in')} · sort ${count('sort')} · record ${count('record')} · map ${count('map')} · out ${count('out')} · warn ${count('warn')} · err ${count('err')}`
        : 'No line in the last hour.';
      const q = dFilter.value.trim().toLowerCase();
      const rows = logLines.slice().reverse()
        .filter((l) => !q || String(l.text).toLowerCase().includes(q) || String(l.kind).includes(q));
      dAll.replaceChildren(...(rows.length ? rows.slice(0, 400).map(debugLine)
        : [el('p', { class: 'nc-more' }, 'No line matches.')]));
      dCount.textContent = `${logLines.length} line${logLines.length === 1 ? '' : 's'} in memory, newest first. The 15 newest are above; the rest scroll here. The last 160 stay after a reload.`;
      dConsole.checked = debugToConsole;
    }
    function saveLog() {
      const url = URL.createObjectURL(new Blob([logText()], { type: 'text/plain' }));
      const a = el('a', { href: url, download: 'netcraft-debug.log' });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      say('The debug log is saved as netcraft-debug.log.');
    }
    function openDebug() {
      openWindow('debug');
      drawDebug();
      drawDigest().catch(() => {});
    }
    dFilter.addEventListener('input', drawDebug);
    // A page that closes keeps the last lines, even in a burst.
    window.addEventListener('pagehide', () => {
      try { localStorage.setItem(LOG_KEY, JSON.stringify(logLines.slice(-160))); } catch { /* full */ }
    });
    dConsole.addEventListener('change', () => {
      debugToConsole = dConsole.checked;
      try { localStorage.setItem('netcraft.logConsole', debugToConsole ? '1' : '0'); } catch { /* blocked */ }
      log('info', `Debug: console logging ${debugToConsole ? 'on' : 'off'}`);
    });
    dBody.replaceChildren(
      el('p', { class: 'nc-more' }, 'Every step from the server to the map: the answer, the sort, the write to the record, the map, and the links a person makes. The newest 15 lines are here; the full log scrolls below. The last 160 lines stay in this browser.'),
      dFlow,
      dDigest,
      hHead('Newest 15'),
      dNew,
      hHead('The whole log'),
      dFilter,
      dAll,
      dCount,
      el('div', { class: 'nc-row' },
        hBtn('Refresh', 'refresh', () => { drawDebug(); drawDigest().catch(() => {}); }),
        hBtn('Copy', 'copy', () => { copyText(logText()); say('The log is copied.'); }),
        hBtn('Save', 'size', () => saveLog()),
        hBtn('Clear', 'forget', () => {
          logLines = [];
          try { localStorage.removeItem(LOG_KEY); } catch { /* blocked */ }
          drawDebug();
          say('The debug log is empty. The record is not touched.');
        }, { danger: true, title: 'Clear the debug log, not the record' })),
      el('label', { class: 'nc-hint' }, dConsole, ' Write each line to the browser console too'));

    hBody.replaceChildren(
      el('p', { class: 'nc-more' }, 'The record is a small SQLite file in this browser. It adds a line when a port opens or closes, or when a device comes or goes. The sample data is not recorded.'),
      hOut,
      hHead('Ask the record'),
      hSQL,
      el('div', { class: 'nc-row' },
        hBtn('Run', 'sql', () => { runHistorySQL(); }, { title: 'Run the query' }),
        hBtn('Copy', 'copy', () => copyHistoryTable(), { title: 'Copy the result as CSV' })),
      hRes,
      el('div', { class: 'nc-row' },
        hBtn('Refresh', 'refresh', () => { drawHistory(); }, { title: 'Read the record again' }),
        hBtn('Save the file', 'size', () => { saveHistoryFile(); }, { title: 'Save the record as a SQLite file' }),
        hBtn('Clear', 'forget', async () => {
          if (!(await ncConfirm('Clear the whole record? Ports and changes cannot come back.', 'Clear'))) return;
          await records.clear();
          // The record starts again: the next poll writes the first line, and
          // the closed ports of the card go with it.
          recordedData = null;
          lastReadAt = 0;
          drawDigest().catch(() => {});
          try { localStorage.removeItem('netcraft.recordSig'); } catch { /* private mode */ }
          closedByIp.clear();
          closedLoaded = false;
          hRes.hidden = true;
          hRes.replaceChildren();
          drawHistory();
          log('warn', 'Record: cleared by a person');
          say('The record is empty. The next poll starts a new one.');
        }, { danger: true, title: 'Clear the record' })));

    window.NetCraft = {
      get data() { return data; },
      openHistory,
      history: () => records,
      recordScan: () => recordScan(),
      loadClosed: () => loadClosed(),
      closedByIp: () => closedByIp,
      impact: (id) => impactOf(String(id || '')),
      polls: () => records.polls(20),
      get sample() { return sample; },
      devices: () => itemsOnBoard().filter((it) => followed(it)).map((it) => ({ id: it.id, key: it.device, label: it.label, shape: it.shape || '', facts: it.facts || null })),
      stencil: stencilOf,
      vendor: (mac) => vendorFromMac(mac),
      api: () => apiUrls()[0],
      refresh: () => refresh(true),
      scanNow,
      scanStop,
      paint,
      place,
      addOne,
      forget,
      useSample,
      facts: () => factsOn,
      toggleFacts: () => setFacts(!factsOn),
      lean: () => leanOn,
      toggleLean: () => setLean(!leanOn),
      plates: () => platesOn,
      togglePlates: () => setPlates(!platesOn),
      scroll: () => syncBars(),
      // The windows, so the ribbon can open each one.
      addCable: () => addPin(),
      fanOut: () => {
        const el = document.querySelector('.box.selected');
        if (!el) return say('Select a device tile first.', true);
        openFan(el.dataset.id);
      },
      // Small commands, so a script or the console can change one thing without
      // a trip through a window.
      rename: (id, name) => {
        const it = itemsOnBoard().find((x) => x.id === id);
        const d = it && deviceFor(it);
        if (it && d && String(name || '').trim()) setName(it, d, String(name).trim());
      },
      scan: (id, ports) => {
        const it = itemsOnBoard().find((x) => x.id === id);
        const d = it && deviceFor(it);
        if (d) return runScan(d.ip, Array.isArray(ports) ? ports.map(Number).filter(Boolean) : []);
      },
      badges: (id, list) => {
        try {
          CraftBoard.run('update', { id, badges: Array.isArray(list) ? list : [] });
          paint({ quiet: true }).catch(() => {});
          scheduleRefreshUi();
        } catch (e) { say(e.message, true); }
      },
      type: (id, shape) => {
        const it = itemsOnBoard().find((x) => x.id === id);
        const d = it && deviceFor(it);
        if (d && STENCIL.includes(shape)) setType(d, shape);
      },
      openScan: () => openWindow('scan'),
      openImport: () => openWindow('import'),
      openDefaults: () => openWindow('defaults'),
      openProps: () => openProps(),
      openStatus: () => openStatus(),
      openHosts: () => openHosts(),
      openGroup: () => openGroup(),
      openConnect: () => openConnect(),
      openPath: () => openPath(),
      openDebug: () => openDebug(),
      debugLog: () => logLines.slice(),
      openSize: () => openSize(),
      openCopyBoard: (ids) => openCopyBoard(ids),
      openProbe: () => openWindow('probe'),
      openRack: () => openRack(),
      openChecks: (id) => openChecks(id),
      openZone: () => openZone(),
      openServices: () => openServices(),
      openTraffic: () => openTraffic(),
      openView: () => openView(),
      openLibrary: (id) => openLibrary(id),
      openDiscover: () => openDiscover(),
      needsCsv: () => needsCsv(),
      needsMermaid: () => needsMermaid(),
      needsAtRisk: () => needsAtRisk(),
      // The size lock of the first selected object, and the default of this board.
      lockSize: (on) => {
        const one = selectedSizable()[0];
        if (!one) return null;
        if (Boolean(on) !== Boolean(one.sizeLocked)) toggleSizeLock(one);
        // Read the board again: the copy in hand does not change.
        const now = itemsOnBoard().find((x) => x.id === one.id);
        return Boolean(now && now.sizeLocked);
      },
      boardDefault: () => boardSizeOf(boardKey()),
      // The fill mode, so a script can set it and read it back.
      fillBy: (mode) => {
        if (mode) {
          saveFillBy(mode);
          fillSel.value = mode;
          drawFillLegend();
          paint({ quiet: true }).catch(() => {});
        }
        return fillBy();
      },
      // The import tab of the ribbon drives the import window.
      importFile: () => { openWindow('import'); importUi && importUi.file.click(); },
      importPaste: () => { openWindow('import'); importUi && importUi.area.focus(); },
      importIp: () => { if (importUi) importUi.bySel.value = 'ip'; },
      importMac: () => { if (importUi) importUi.bySel.value = 'mac'; },
      importRun: () => { if (importUi) importUi.go.click(); },
      importClear: () => { if (importUi) importUi.clear.click(); },
      // The defaults tab: the three badges back, and the size of a new tile.
      defaultReset: () => { resetDefBtn.click(); },
      defaultSmall: () => setDefaultSize('small'),
      defaultNormal: () => setDefaultSize('normal'),
      defaultLarge: () => setDefaultSize('large'),
    };

    // The board can change under us (a tile added, moved or selected), so the
    // facts and the list follow it.
    document.addEventListener('wbcraft:change', scheduleRefreshUi);
    let lastSel = '', lastCount = -1, lastZoom = -1, lastBoard = '';
    setInterval(() => {
      let sig = '', count = 0, bid = '';
      try {
        sig = (CraftBoard.run('info').selected || []).join(',');
        count = CraftBoard.run('items').length;
        bid = String(CraftBoard.run('info').board.id || '');
      } catch { /* not ready */ }
      // Another board can keep a default size of its own. The panel follows it,
      // and the Size window names it.
      if (bid && bid !== lastBoard) {
        lastBoard = bid;
        followBoardSize();
        if (!sizeWin.hidden) openSize();
        // The path and the Library follow a board switch, even when the switch
        // sends no change event.
        drawPath();
        closeWrongLibrary();
      }
      // Undo does not fire a change event, so the count brings the list back.
      // A zoom change moves the number on the section plate.
      let sc = 0;
      try { sc = Number(CraftBoard.run('view').scale) || 0; } catch { /* not ready */ }
      if (sc !== lastZoom) {
        lastZoom = sc;
        drawSection();
      }
      if (sig !== lastSel || count !== lastCount) {
        lastSel = sig; lastCount = count;
        showFacts();
        showUnplaced();
        // A window that acts on the selection follows it while it is open.
        if (!groupWin.hidden && sig !== groupSig) openGroup();
        if (!connectWin.hidden && sig !== connectSig) openConnect();
        if (!sizeWin.hidden && sig !== sizeSig) openSize();
        // The card follows a pick: open it on the new device, on the same tab.
        const cardId = devCard.hidden ? '' : devCard.dataset.id;
        const one = sig && !sig.includes(',') ? sig : '';
        if (cardId && one && one !== cardId) {
          const it = itemsOnBoard().find((x) => x.id === one);
          if (it && followed(it)) {
            const tab = devCard.querySelector('.tabs button.on')?.dataset.part || 'facts';
            openDevice(one, tab);
          }
        }
      }
    }, 700);

    migrate();
    // Badges made before this rule: put them in the one order, and give a tile
    // back its title plate when it has none. `status` writes no undo step, so
    // undo stays the work of your own moves.
    for (const it of itemsOnBoard()) {
      if (it.type !== 'box' || it.shape === 'pin' || !Array.isArray(it.badges) || !it.badges.length) continue;
      const next = orderBadges(it.badges.some(showsTitle) ? it.badges : [nameBadge(), ...it.badges]);
      if (next.length !== it.badges.length || next.some((b, i) => b !== it.badges[i])) {
        try { CraftBoard.run('status', { id: it.id, badges: next }); } catch { /* gone */ }
      }
    }
    syncBars();
    // The MAC table fills a maker the scan does not know; repaint when it lands.
    loadMacTable().then(() => { if (MAC_MAP) paint().catch(() => {}); });
    loadIconPack();

    // First look: devices already linked get their colour; no tiles are added.
    paint().catch(() => {});
    refresh(true).catch(() => {});
  }

  // CraftBoard is installed at the end of app.js, so wait for it.
  let tries = 0;
  const wait = setInterval(() => {
    if (window.CraftBoard) { clearInterval(wait); start(window.CraftBoard); }
    else if (++tries > 100) clearInterval(wait);
  }, 200);
})();
