// window.CraftBoard — the board as commands.
//
// The CLI and the REST API already speak to one model. This puts the same verbs
// in the page, so a script, another Craft app or an AI can drive a board in
// LOCAL mode, with no server at all. Every command calls the app's own actions,
// so undo, saving and the live connection behave exactly as they do after a
// click, and a command is the smallest thing a person could have done.
//
//   window.CraftBoard.run('add', { type: 'note', text: 'Ship it', x: 120, y: 90 })
//   window.CraftBoard.run('stack', { id: note.id, mode: 'back' })
//   document.addEventListener('wbcraft:change', (e) => …)

import { cleanRich } from './core/rich.js?v=1';
import { clampZoom } from './core/zoom.js?v=2';
// The primary boards and the master stay. A board file can load them; a
// person cannot remove them.
import { MASTER_NAME } from './layout.js?v=6';

const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));

const FIELDS = {
  note: ['x', 'y', 'w', 'h', 'text', 'color', 'rot', 'boxId', 'ink', 'fontSize', 'fontWeight', 'fontStyle', 'underline', 'align'],
  text: ['x', 'y', 'text', 'size', 'w', 'h', 'ink', 'fontWeight', 'fontStyle', 'underline', 'align'],
  box: ['x', 'y', 'w', 'h', 'label', 'shape', 'list', 'rich', 'color', 'angle', 'fill', 'stroke', 'strokeWidth', 'fillOpacity', 'ink', 'fontSize', 'fontWeight', 'fontStyle', 'underline', 'align', 'container', 'material', 'img', 'imgFit', 'imgW', 'imgH', 'device', 'portTotal', 'tint', 'shapePicked', 'titlePicked', 'sizePicked', 'sizeLocked', 'title', 'maint', 'labelOwn', 'info', 'badgeBig', 'badge', 'badgeAt', 'badgeSize', 'badges', 'facts', 'texts', 'textAuto', 'portGrid', 'portRows', 'portFlow',     'portAt', 'portSize', 'portSpeeds', 'portMedia', 'portDuplex', 'portSeen', 'service', 'servicePort', 'score', 'pings', 'checks',
    'scoreAt', 'noState', 'pin', 'boardRef'],
  stroke: ['points', 'color', 'width', 'opacity', 'kind', 'line'],
  image: ['x', 'y', 'w', 'h', 'src'],
  arrow: ['from', 'to', 'x1', 'y1', 'x2', 'y2', 'line', 'ends', 'dash', 'width', 'points', 'label', 'labelSize', 'color', 'speed', 'labelOwn', 'fromPort', 'toPort', 'dep', 'port', 'why', 'source'],
  trace: ['x', 'y', 'w', 'h', 'of'],
};

const LIST_IDS = new Set(['bullet', 'decimal', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman', 'padded']);
const SHAPE_ID = /^[a-z][A-Za-z0-9]{0,23}$/;

const PALETTE = new Set([
  'yellow', 'pink', 'blue', 'green', 'orange', 'white',
  'mint', 'lavender', 'peach', 'sky', 'rose', 'lemon', 'sage', 'grey',
]);
const sheetIds = () => new Set(host.board().sheets.map((s) => s.id));
const STACK_MODES = new Set(['front', 'forward', 'backward', 'back']);

const isNum = (v) => Number.isFinite(Number(v));
const round = (v, d = 0) => Math.round(isNum(v) ? Number(v) : d);
const text = (v, d = '') => (typeof v === 'string' ? v : d);

export function installCommands(host) {
  const pick = (src, keys) => {
    const out = {};
    for (const key of keys) if (src[key] !== undefined) out[key] = src[key];
    return out;
  };

  const boardByKey = (key) => host.state.boards.find((b) => b.id === key || b.name === key);

  const itemFor = (id) => {
    const it = host.itemById(id);
    if (!it) throw new Error(`no item ${id}`);
    return it;
  };

  // Everything that changes the board goes through here: one save, one render,
  // one event, no matter which command did it.
  function changed(command) {
    host.save();
    host.render();
    document.dispatchEvent(new CustomEvent('wbcraft:change', { detail: { command } }));
  }

  function makeItem(input) {
    const type = text(input.type, 'note');
    if (!FIELDS[type]) throw new Error(`type must be one of ${Object.keys(FIELDS).join(', ')}`);
    if (type === 'image' && !text(input.src)) throw new Error('image.src is required');
    if (type === 'stroke' && (!Array.isArray(input.points) || input.points.length < 2)) {
      throw new Error('stroke.points needs at least two [x, y] points');
    }
    const it = { id: input.id ? String(input.id) : host.uid(), type };
    if (input.layer && sheetIds().has(input.layer)) it.layer = input.layer;
    Object.assign(it, pick(input, FIELDS[type]));

    if (type === 'trace') {
      it.x = round(it.x, 0);
      it.y = round(it.y, 0);
      it.w = Math.max(80, round(it.w, 190));
      it.h = Math.max(70, round(it.h, 150));
      const of = input.of && typeof input.of === 'object' ? input.of : {};
      const item = text(of.item);
      if (!item) throw new Error('trace.of.item is required');
      it.of = { board: text(of.board) || host.board().id, item };
    } else if (type === 'note') {
      it.x = round(it.x, 0);
      it.y = round(it.y, 0);
      it.w = Math.max(110, round(it.w, 190));
      it.h = Math.max(80, round(it.h, 150));
      it.text = text(it.text);
      it.color = PALETTE.has(it.color) ? it.color : 'yellow';
      it.rot = Math.max(-30, Math.min(30, isNum(it.rot) ? Number(it.rot) : 0));
      it.boxId = it.boxId ? String(it.boxId) : null;
    } else if (type === 'text') {
      it.x = round(it.x, 0);
      it.y = round(it.y, 0);
      it.text = text(it.text);
      it.size = Math.max(8, Math.min(160, round(it.size, 26)));
    } else if (type === 'box') {
      it.x = round(it.x, 0);
      it.y = round(it.y, 0);
      it.w = Math.max(20, round(it.w, 320));
      it.h = Math.max(20, round(it.h, 240));
      it.label = text(it.label, 'group');
      if (typeof it.shape !== 'string' || !SHAPE_ID.test(it.shape)) delete it.shape;
      if (!LIST_IDS.has(it.list)) delete it.list;
      if (it.rich !== undefined) {
        const rich = cleanRich(it.rich, it.label);
        if (rich.length) it.rich = rich;
        else delete it.rich;
      }
      if (it.color) it.color = text(it.color);
      cleanDevice(it);
      cleanBoardRef(it);
    } else if (type === 'stroke') {
      it.points = it.points
        .filter((p) => Array.isArray(p) && p.length >= 2)
        .map(([x, y]) => [round(x, 0), round(y, 0)]);
      it.color = text(it.color, '#23262d');
      it.width = Math.max(0.5, isNum(it.width) ? Number(it.width) : 3);
      it.opacity = Math.min(1, Math.max(0.05, isNum(it.opacity) ? Number(it.opacity) : 0.9));
      if (['pen', 'marker', 'fine', 'highlighter', 'line'].includes(it.kind)) it.kind = it.kind;
      else delete it.kind;
      if (it.kind === 'line' && ['straight', 'squiggle', 'round', 'elbow'].includes(it.line)) it.line = it.line;
      else delete it.line;
    } else if (type === 'image') {
      it.x = round(it.x, 0);
      it.y = round(it.y, 0);
      it.w = Math.max(40, round(it.w, 420));
      it.h = Math.max(40, round(it.h, 310));
      it.src = String(it.src);
    } else if (type === 'arrow') {
      if (!it.from && !it.to && !(isNum(it.x1) && isNum(it.y1) && isNum(it.x2) && isNum(it.y2))) {
        throw new Error('arrow needs from/to item ids, or x1,y1,x2,y2');
      }
      styleArrow(it);
    }
    return it;
  }

  // A box can stand for a real thing: a device on the network, keyed by MAC or
  // address. The key is plain data on the box, so it travels with the board.
  function cleanDevice(it) {
    if (typeof it.device === 'string' && it.device) it.device = it.device.slice(0, 120);
    else delete it.device;
  }

  // A box can stand for another board: a card on the overall map. The card is
  // a placement only. The objects of that board stay on that board.
  function cleanBoardRef(it) {
    if (typeof it.boardRef === 'string' && it.boardRef) it.boardRef = it.boardRef.slice(0, 120);
    else delete it.boardRef;
  }

  // The spots a badge can take: inside the object, on its line, or outside it.
  // Keep this list in step with BADGE_SPOTS in app.js.
  const BADGE_RINGS = ['inside', 'edge', 'outside'];
  const BADGE_SIDES = ['centre', 'top', 'top-right', 'right', 'bottom-right', 'bottom', 'bottom-left', 'left', 'top-left'];
  const BADGE_AT = new Set(BADGE_RINGS.flatMap((r) => BADGE_SIDES.map((s) => (s === 'centre' ? `${r}-centre` : `${r}-${s}`))));
  const BADGE_KINDS = ['type', 'state', 'mark', 'custom', 'text', 'title'];
  const BADGE_SHAPES = ['circle', 'square', 'rounded', 'diamond', 'triangle', 'none'];
  const BADGE_TONES = ['up', 'down', 'stale', 'warn', 'info', 'maint'];

  function cleanBadges(it) {
    if (!Array.isArray(it.badges)) { delete it.badges; return; }
    const out = [];
    for (const b of it.badges.slice(0, 6)) {
      if (!b || typeof b !== 'object') continue;
      // "title" was the old name for the text badge. A board made then keeps
      // its pill under the new name.
      const kind = b.kind === 'title' ? 'text' : BADGE_KINDS.includes(b.kind) ? b.kind : 'type';
      const src = typeof b.src === 'string' ? b.src : '';
      if (src && !src.startsWith('type:') && src.length > 200000) continue;
      if (!src && kind === 'type') continue;
      const row = {
        kind,
        src,
        shape: BADGE_SHAPES.includes(b.shape) ? b.shape : 'circle',
        at: BADGE_AT.has(b.at) ? b.at : 'outside-top-right',
        size: isNum(b.size) ? Math.max(16, Math.min(96, Math.round(Number(b.size)))) : 27,
        tone: BADGE_TONES.includes(b.tone) ? b.tone : '',
      };
      // A text badge holds words of its own; a plain icon stands alone.
      if (kind === 'text') row.text = typeof b.text === 'string' ? b.text.slice(0, 80) : '';
      // The words of a text badge can take a colour of their own.
      if (typeof b.ink === 'string' && /^#[0-9a-f]{3,8}$/i.test(b.ink)) row.ink = b.ink.toLowerCase();
      // A badge the right-click menu wrote: what the device serves.
      if (b.svc === true) row.svc = true;
      if (b.status === false) row.status = false;
      out.push(row);
    }
    if (out.length) it.badges = out; else delete it.badges;
  }

  // Text layouts: a template of words for the object, where it sits and how big
  // it is. Several can sit on one object, each in a spot of its own.
  const TEXT_AT = ['inside', 'box', 'above', 'below'];
  const TEXT_SIZE = ['s', 'm', 'l'];

  function cleanTexts(it) {
    if (!Array.isArray(it.texts)) { delete it.texts; return; }
    const out = [];
    for (const t of it.texts.slice(0, 4)) {
      if (!t || typeof t !== 'object') continue;
      const tpl = typeof t.tpl === 'string' ? t.tpl.slice(0, 400) : '';
      if (!tpl) continue;
      out.push({
        tpl,
        at: TEXT_AT.includes(t.at) ? t.at : 'box',
        size: TEXT_SIZE.includes(t.size) ? t.size : 'm',
        text: typeof t.text === 'string' ? t.text.slice(0, 2000) : '',
      });
    }
    if (out.length) it.texts = out; else delete it.texts;
  }

  // A table of ports: rows x columns, any size up to 50 each. The old fixed ids
  // ("1", "2o2") still pass, so a board made earlier keeps its look.
  const PORT_GRID = /^(?:off|[1-9]\d?x[1-9]\d?|[123](?:o[123])?)$/;

  // The spot the port table takes: the same spots as a badge.
  function cleanPortAt(it) {
    if (BADGE_AT.has(it.portAt)) return;
    delete it.portAt;
  }

  function cleanPortGrid(it) {
    const s = String(it.portGrid || '');
    const m = /^([1-9]\d?)x([1-9]\d?)$/.exec(s);
    const tooBig = m ? Number(m[1]) > 50 || Number(m[2]) > 50 : false;
    if (!PORT_GRID.test(s) || tooBig) delete it.portGrid;
    else it.portGrid = s;
  }

  // The whole record the scan holds for a device, kept on the object so it
  // travels with the board and survives without the server. Only known keys and
  // plain values pass. A box without an address drops the record.
  function cleanFacts(it) {
    const f = it.facts;
    if (!f || typeof f !== 'object' || Array.isArray(f)) { delete it.facts; return; }
    const out = {};
    const put = (key, max) => {
      if (typeof f[key] === 'string' && f[key]) out[key] = f[key].slice(0, max || 120);
    };
    put('ip', 64);
    if (!out.ip) { delete it.facts; return; }
    put('name');
    put('ptr');
    put('mac', 32);
    put('vendor');
    put('range', 64);
    // The other columns a scanner can give: the host name, the TTL, a comment,
    // the filtered ports, the packet loss, the proxy and the NetBIOS name.
    put('host', 120);
    put('comments', 200);
    put('filtered', 200);
    put('proxy', 120);
    put('netbios', 120);
    put('web', 120);
    put('http', 120);
    if (isNum(f.ttl) && Number(f.ttl) > 0) out.ttl = Math.max(0, Math.min(255, Math.round(Number(f.ttl))));
    if (isNum(f.loss)) out.loss = Math.max(0, Math.min(100, Math.round(Number(f.loss) * 10) / 10));
    if (Array.isArray(f.v6)) {
      out.v6 = f.v6.filter((v) => v && typeof v.a === 'string' && v.a).slice(0, 8).map((v) => ({ a: String(v.a).slice(0, 64), eui: v.eui === true }));
    }
    if (Array.isArray(f.ports)) {
      out.ports = f.ports.filter((p) => isNum(p)).map((p) => Math.round(Number(p))).filter((p) => p >= 0 && p <= 65535).slice(0, 128);
    }
    out.alive = f.alive === true;
    out.last = isNum(f.last) ? Number(f.last) : 0;
    out.at = isNum(f.at) ? Number(f.at) : 0;
    // The status detail: the state, when it began, and the last few changes.
    if (typeof f.state === 'string' && f.state) out.state = f.state.slice(0, 20);
    if (isNum(f.since)) out.since = Number(f.since);
    if (typeof f.why === 'string' && f.why) out.why = f.why.slice(0, 120);
    if (Array.isArray(f.checks)) {
      out.checks = f.checks.filter((c) => typeof c === 'string' && c).slice(0, 8).map((c) => c.slice(0, 40));
    }
    if (Array.isArray(f.events)) {
      out.events = f.events.filter((e) => e && typeof e.state === 'string').slice(-6)
        .map((e) => ({ state: e.state.slice(0, 20), at: isNum(e.at) ? Number(e.at) : 0 }));
    }
    if (f.status && typeof f.status === 'object' && !Array.isArray(f.status)) {
      out.status = {
        ok: f.status.ok !== false,
        up24: isNum(f.status.up24) ? Number(f.status.up24) : null,
        up7: isNum(f.status.up7) ? Number(f.status.up7) : null,
      };
    }
    if (JSON.stringify(out).length > 4096) { delete it.facts; return; }
    it.facts = out;
  }

  // The box fields that must always keep a known form, whether they arrive
  // through update (your work) or status (a fact).
  function cleanBoxFields(it) {
    if (it.shape !== undefined && (typeof it.shape !== 'string' || !SHAPE_ID.test(it.shape))) delete it.shape;
    // A pin is a point a line can pass through: four sides, no words.
    if (it.pin !== undefined) {
      if (it.pin === true) it.pin = true;
      else delete it.pin;
    }
    if (it.list !== undefined && !LIST_IDS.has(it.list)) delete it.list;
    // How many ports the device has in all. The scan only knows the open ones.
    if (it.portTotal !== undefined) {
      it.portTotal = isNum(it.portTotal) ? Math.max(0, Math.min(512, Math.round(Number(it.portTotal)))) : 0;
      if (!it.portTotal) delete it.portTotal;
    }
    // tint: true means the colours came from a person, so a poll leaves them.
    if (it.tint !== undefined && it.tint !== true) delete it.tint;
    // shapePicked: true means a person chose the shape; the scan keeps it.
    if (it.shapePicked !== undefined && it.shapePicked !== true) delete it.shapePicked;
    // maint: true means a person put the device into maintenance mode.
    if (it.maint !== undefined && it.maint !== true) delete it.maint;
    // info: the words under a big-icon tile, in a small box.
    if (it.info !== undefined) {
      if (typeof it.info === 'string' && it.info) it.info = it.info.slice(0, 2000);
      else delete it.info;
    }
    // badgeBig: true means the type picture sits in the middle of the body.
    if (it.badgeBig !== undefined && it.badgeBig !== true) delete it.badgeBig;
    // labelOwn: the exact label NetCraft wrote, so a poll can tell its own
    // text from words a person typed on the tile.
    if (it.labelOwn !== undefined) {
      if (typeof it.labelOwn === 'string' && it.labelOwn) it.labelOwn = it.labelOwn.slice(0, 2000);
      else delete it.labelOwn;
    }
    // titlePicked: true means a person gave the tile its first line; a poll
    // keeps that line and refreshes the facts below it.
    if (it.titlePicked !== undefined && it.titlePicked !== true) delete it.titlePicked;
    // sizePicked: true means a person chose the size; a poll keeps it. false
    // puts the tile back in step with the panel default.
    if (it.sizePicked !== undefined && it.sizePicked !== true) delete it.sizePicked;
    // sizeLocked: true means no press or poll moves the size of this object.
    if (it.sizeLocked !== undefined && it.sizeLocked !== true) delete it.sizeLocked;
    // title: the name a person gave the tile. A title badge shows it.
    if (it.title !== undefined) {
      if (typeof it.title === 'string' && it.title) it.title = it.title.slice(0, 80);
      else delete it.title;
    }
    // The badge: a small picture of what the object is. It is either a type
    // ("type:router") or a picture of your own, as a data URL.
    if (it.badge !== undefined) {
      const b = typeof it.badge === 'string' ? it.badge : '';
      if (b && (b.startsWith('type:') ? b.length <= 40 : b.length <= 200000)) it.badge = b;
      else delete it.badge;
    }
    // Badges: a list, so one object can show a picture of what it is, a ring
    // for its state, and a mark for a warning, all at the same time.
    if (it.badges !== undefined) cleanBadges(it);
    if (it.noState !== undefined && it.noState !== true) delete it.noState;
    // textAuto: true means the tile still follows the panel's text default.
    if (it.textAuto !== undefined && typeof it.textAuto !== 'boolean') delete it.textAuto;
    if (it.texts !== undefined) cleanTexts(it);
    if (it.portGrid !== undefined) cleanPortGrid(it);
    if (it.portAt !== undefined) cleanPortAt(it);
    // What the device serves, from the right-click menu: "web" on port 80.
    if (it.service !== undefined) {
      const svc = typeof it.service === 'string' ? it.service.slice(0, 24) : '';
      if (svc) it.service = svc; else delete it.service;
    }
    if (it.servicePort !== undefined) {
      it.servicePort = isNum(it.servicePort)
        ? Math.max(1, Math.min(65535, Math.round(Number(it.servicePort))))
        : 0;
      if (!it.servicePort) delete it.servicePort;
    }
    // The rows and the way the port table runs: 1 to 50 rows, across or down.
    if (it.portRows !== undefined) {
      it.portRows = isNum(it.portRows) ? Math.max(1, Math.min(50, Math.round(Number(it.portRows)))) : 1;
    }
    if (it.portFlow !== undefined && !['h', 'v'].includes(it.portFlow)) delete it.portFlow;
    // The size of the port squares: S, M or L. M is the size of a tile that
    // never chose one.
    if (it.portSize !== undefined && !['s', 'm', 'l'].includes(it.portSize)) delete it.portSize;
    // The speeds of a port, or none: { "80": [100, 1000, 10000] }. A port can
    // take more than one. An old board keeps one number, and it becomes a list
    // of one.
    if (it.portSpeeds !== undefined) {
      const out = {};
      for (const [k, v] of Object.entries(it.portSpeeds || {})) {
        const port = Math.round(Number(k));
        const list = (Array.isArray(v) ? v : [v]).map((n) => Math.round(Number(n)))
          .filter((n) => n > 0 && n <= 1000000);
        const uniq = [...new Set(list)].sort((a, b) => a - b).slice(0, 8);
        if (port >= 1 && port <= 65535 && uniq.length) out[String(port)] = uniq;
      }
      if (Object.keys(out).length) it.portSpeeds = out;
      else delete it.portSpeeds;
    }
    // The last result of each service check: { ping: { ok, text, at } }.
    if (it.checks !== undefined) {
      const out = {};
      const kinds = new Set(['ping', 'http', 'https', 'ssh', 'tcp', 'prom']);
      for (const [k, v] of Object.entries(it.checks && typeof it.checks === 'object' ? it.checks : {})) {
        if (!kinds.has(k) || !v || typeof v !== 'object') continue;
        out[k] = { ok: v.ok === true, text: String(v.text || '').slice(0, 120), at: isNum(v.at) ? Number(v.at) : 0 };
      }
      if (Object.keys(out).length) it.checks = out; else delete it.checks;
    }
    // The first time a port was seen open: { "80": "2026-12-10T18:00:00Z" }.
    // A port that closes keeps its date, so the card can name it later.
    if (it.portSeen !== undefined) {
      const out = {};
      for (const [k, v] of Object.entries(it.portSeen || {})) {
        const port = Math.round(Number(k));
        const t = Date.parse(String(v));
        if (port >= 1 && port <= 65535 && Number.isFinite(t)) out[String(port)] = new Date(t).toISOString();
      }
      const keys = Object.keys(out).sort((a, b) => out[a].localeCompare(out[b]));
      for (const k of keys.slice(0, Math.max(0, keys.length - 128))) delete out[k];
      if (Object.keys(out).length) it.portSeen = out;
      else delete it.portSeen;
    }
    // The duplex of a port: full, half, or none (the port decides).
    if (it.portDuplex !== undefined) {
      const out = {};
      for (const [k, v] of Object.entries(it.portDuplex || {})) {
        const port = Math.round(Number(k));
        if (port >= 1 && port <= 65535 && ['full', 'half'].includes(String(v))) out[String(port)] = String(v);
      }
      if (Object.keys(out).length) it.portDuplex = out;
      else delete it.portDuplex;
    }
    // The plug in that port: copper, SFP, SFP+, SFP28 or QSFP+.
    if (it.portMedia !== undefined) {
      const out = {};
      for (const [k, v] of Object.entries(it.portMedia || {})) {
        const port = Math.round(Number(k));
        if (port >= 1 && port <= 65535 && ['rj45', 'sfp', 'sfp+', 'sfp28', 'qsfp'].includes(String(v))) {
          out[String(port)] = String(v);
        }
      }
      if (Object.keys(out).length) it.portMedia = out;
      else delete it.portMedia;
    }
    // The health score and the last 100 ping samples: 1 answered, 0 did not.
    if (it.score !== undefined) {
      it.score = isNum(it.score) ? Math.max(0, Math.min(100, Math.round(Number(it.score)))) : 0;
    }
    if (it.pings !== undefined) {
      const p = typeof it.pings === 'string' ? it.pings.replace(/[^01]/g, '').slice(-100) : '';
      if (p) it.pings = p; else delete it.pings;
    }
    if (it.scoreAt !== undefined) {
      it.scoreAt = isNum(it.scoreAt) ? Number(it.scoreAt) : 0;
      if (!it.scoreAt) delete it.scoreAt;
    }
    // Where the badge sits: inside the object, on its line, or outside it.
    if (it.badgeAt !== undefined) {
      if (typeof it.badgeAt === 'string' && BADGE_AT.has(it.badgeAt)) it.badgeAt = it.badgeAt;
      else delete it.badgeAt;
    }
    if (it.badgeSize !== undefined) {
      it.badgeSize = isNum(it.badgeSize) ? Math.max(12, Math.min(96, Math.round(Number(it.badgeSize)))) : 28;
    }
    cleanDevice(it);
    if (it.facts !== undefined) cleanFacts(it);
  }

  // The points a link end can take: the four sides, the four corners, and one
  // square of the port table as `p:7`.
  const LINK_PORTS = new Set(['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw']);
  const isLinkPort = (v) => typeof v === 'string' && (LINK_PORTS.has(v) || /^p:[1-9]\d{0,3}$/.test(v));

  function styleArrow(it) {
    it.line = ['straight', 'curve', 'routed', 'orthogonal'].includes(it.line) ? it.line : 'curve';
    if (it.fromPort !== undefined && !isLinkPort(it.fromPort)) delete it.fromPort;
    if (it.toPort !== undefined && !isLinkPort(it.toPort)) delete it.toPort;
    it.ends = ['none', 'one', 'both', 'dot'].includes(it.ends) ? it.ends : 'one';
    it.dash = ['solid', 'dashed', 'dotted', 'none'].includes(it.dash) ? it.dash : 'solid';
    it.width = isNum(it.width) ? Math.max(1, Math.min(12, Number(it.width))) : 2.4;
    if (it.label !== undefined) {
      const label = text(it.label);
      if (label) it.label = label;
      else delete it.label;
    }
    if (it.labelSize !== undefined) {
      it.labelSize = isNum(it.labelSize) ? Math.max(6, Math.min(72, Number(it.labelSize))) : 11;
    }
    if (it.color !== undefined) it.color = text(it.color) || '#8a5a2b';
    // A link can carry its rate in Mbit/s, so the label can say 1 G.
    if (it.speed !== undefined) {
      it.speed = isNum(it.speed) ? Math.max(0, Math.min(1000000, Math.round(Number(it.speed)))) : 0;
      if (!it.speed) delete it.speed;
    }
    if (it.labelOwn !== undefined) {
      if (typeof it.labelOwn === 'string' && it.labelOwn) it.labelOwn = it.labelOwn.slice(0, 200);
      else delete it.labelOwn;
    }
    // A link can say a need: the arrow head is the thing that is needed, the
    // tail is the thing that needs it. `port` is the service, `why` a short
    // reason a person typed. A need draws as a dashed line.
    if (it.dep) {
      it.dep = true;
      it.dash = 'dashed';
    } else if (it.dep !== undefined) delete it.dep;
    if (it.port !== undefined) {
      it.port = isNum(it.port) ? Math.round(Number(it.port)) : 0;
      if (!(it.port > 0 && it.port < 65536)) delete it.port;
    }
    if (it.why !== undefined) {
      const why = text(it.why).slice(0, 120);
      if (why) it.why = why; else delete it.why;
    }
    // Where a need came from: the scan, a person, a capture or an import.
    if (it.source !== undefined) {
      const src = text(it.source).slice(0, 16);
      if (src) it.source = src; else delete it.source;
    }
    return it;
  }

  const commands = {
    // What is on screen right now.
    info() {
      const b = host.board();
      const counts = {};
      for (const it of b.items) counts[it.type] = (counts[it.type] || 0) + 1;
      return {
        board: { id: b.id, name: b.name, surface: b.surface, items: b.items.length },
        counts,
        sheet: b.sheet || 'base',
        sheets: b.sheets,
        boards: host.state.boards.length,
        selected: [...host.selection()],
        live: Boolean(host.isLive?.()),
      };
    },

    boards() {
      return host.state.boards.map((b) => ({
        id: b.id, name: b.name, surface: b.surface, items: b.items.length,
        active: b.id === host.board().id,
      }));
    },

    items(args = {}) {
      const b = args.board ? boardByKey(String(args.board)) : host.board();
      if (!b) throw new Error(`no board ${args.board}`);
      return b.items.map((it) => ({ ...it }));
    },

    // ------------------------------------------------------------- on a board
    add(args = {}) {
      const it = makeItem(args);
      host.pushUndo();
      host.addItem(it);
      host.select([it.id]);
      changed('add');
      return { item: { ...it } };
    },

    update(args = {}) {
      const it = itemFor(args.id);
      host.pushUndo();
      if (args.layer !== undefined) host.setLayer(it, args.layer);
      Object.assign(it, pick(args, FIELDS[it.type]));
      if (it.type === 'box') {
        cleanBoxFields(it);
        if (args.label !== undefined && args.rich === undefined) delete it.rich;
        if (it.rich !== undefined) {
          const rich = cleanRich(it.rich, it.label);
          if (rich.length) it.rich = rich;
          else delete it.rich;
        }
      }
      if (it.type === 'arrow') styleArrow(it);
      changed('update');
      return { item: { ...it } };
    },

    // The same as update, but with no undo entry. For facts that change on
    // their own, like a device going down, not for work a person did.
    status(args = {}) {
      const it = itemFor(args.id);
      Object.assign(it, pick(args, FIELDS[it.type]));
      if (it.type === 'box') cleanBoxFields(it);
      if (it.type === 'arrow') styleArrow(it);
      changed('status');
      return { item: { ...it } };
    },

    move(args = {}) {
      const it = itemFor(args.id);
      host.pushUndo();
      if (isNum(args.dx)) it.x = round(it.x + Number(args.dx), 0);
      if (isNum(args.dy)) it.y = round(it.y + Number(args.dy), 0);
      if (isNum(args.x)) it.x = round(args.x, 0);
      if (isNum(args.y)) it.y = round(args.y, 0);
      changed('move');
      return { item: { ...it } };
    },

    resize(args = {}) {
      const it = itemFor(args.id);
      if (!['note', 'box', 'image', 'trace'].includes(it.type)) throw new Error('only notes, boxes, pictures and traces resize');
      if (it.sizeLocked) throw new Error('the size of this object is locked');
      host.pushUndo();
      const factor = isNum(args.factor) ? Number(args.factor) : 1;
      const w = isNum(args.w) ? Number(args.w) : it.w * factor;
      const h = isNum(args.h) ? Number(args.h) : it.h * factor;
      it.w = Math.max(it.type === 'note' || it.type === 'trace' ? 110 : 48, Math.round(w));
      it.h = Math.max(it.type === 'note' || it.type === 'trace' ? 80 : 48, Math.round(h));
      // A hand that drags the corner chose this size, so a poll must not put the
      // panel default back over it.
      if (it.type === 'box') it.sizePicked = true;
      changed('resize');
      return { item: { ...it } };
    },

    // One size for many objects, as a single step: undo takes back the whole
    // press, not one object at a time. `follow: true` puts the objects back in
    // step with the panel default instead of keeping the size.
    size(args = {}) {
      const ids = Array.isArray(args.ids) ? args.ids : [args.id].filter(Boolean);
      if (!ids.length) throw new Error('size needs one or more ids');
      const all = ids.map((id) => host.itemById(id))
        .filter((it) => it && ['note', 'box', 'image', 'trace'].includes(it.type) && !it.sizeLocked);
      if (!all.length) throw new Error('no item to size: the size of each one is locked');
      const w = Math.max(48, round(args.w, 210));
      const h = Math.max(48, round(args.h, 156));
      const font = isNum(args.fontSize) ? Math.max(6, Math.min(32, Number(args.fontSize))) : 0;
      const follow = args.follow === true;
      host.pushUndo();
      for (const it of all) {
        // A note needs room for its words, the same floor a hand drag gives it.
        const minW = it.type === 'note' || it.type === 'trace' ? 110 : 48;
        const minH = it.type === 'note' || it.type === 'trace' ? 80 : 48;
        it.w = Math.max(minW, w);
        it.h = Math.max(minH, h);
        if (font) it.fontSize = font;
        if (it.type !== 'box') continue;
        if (follow) delete it.sizePicked;
        else it.sizePicked = true;
      }
      changed('size');
      return { sized: all.length, w, h, follow };
    },

    rm(args = {}) {
      const ids = new Set((Array.isArray(args.ids) ? args.ids : [args.id]).filter(Boolean));
      if (!ids.size) throw new Error('rm needs an id');
      const b = host.board();
      if (!b.items.some((it) => ids.has(it.id))) throw new Error('no such item');
      host.pushUndo();
      b.items = b.items.filter((it) => !ids.has(it.id) && !(it.type === 'arrow' && (ids.has(it.from) || ids.has(it.to))));
      host.select([]);
      changed('rm');
      return { removed: [...ids] };
    },

    stack(args = {}) {
      const mode = text(args.mode, 'front');
      if (!STACK_MODES.has(mode)) throw new Error('mode must be front, forward, backward or back');
      const ids = Array.isArray(args.ids) ? args.ids : [args.id].filter(Boolean);
      if (!ids.length) throw new Error('stack needs an id');
      const res = host.restackItems(ids, mode);
      document.dispatchEvent(new CustomEvent('wbcraft:change', { detail: { command: 'stack' } }));
      return { moved: res.moved, mode };
    },

    select(args = {}) {
      const ids = Array.isArray(args.ids) ? args.ids : [args.id].filter(Boolean);
      host.select(ids);
      return { selected: [...host.selection()] };
    },

    clear() {
      const before = host.board().items.length;
      host.clearBoard();
      return { cleared: before };
    },

    // ------------------------------------------------------------- the sheets
    sheet(args = {}) {
      const b = host.board();
      const wanted = text(args.sheet, b.sheet || 'base');
      const sheet = b.sheets.find((s) => s.id === wanted)
        || b.sheets.find((s) => s.name.toLowerCase() === wanted.trim().toLowerCase());
      if (!sheet) throw new Error('no sheet with that id or name');
      if (typeof args.show === 'boolean' && sheet.id !== 'base' && Boolean(sheet.shown) !== args.show) {
        host.toggleSheet(sheet.id);
      }
      // Hiding a sheet must not then make it the drawing sheet: that would show
      // it again. Hiding the one you were on sends you back to the board.
      const hidden = sheet.id !== 'base' && sheet.shown === false;
      if (args.draw !== false) host.setSheet(hidden ? 'base' : sheet.id);
      changed('sheet');
      return { sheet: host.board().sheet, sheets: host.board().sheets };
    },

    'sheet.add'(args = {}) {
      const sheet = host.addSheet(args.name);
      return { sheet: sheet.id, name: sheet.name, sheets: host.board().sheets };
    },

    // The three ways out of a sheet: move its marks to the board, merge them
    // into one picture on the board, or merge them into a toggleable overlay.
    'sheet.commit'(args = {}) {
      const b = host.board();
      const wanted = text(args.sheet, b.sheet || 'base');
      const sheet = b.sheets.find((s) => s.id === wanted)
        || b.sheets.find((s) => s.name.toLowerCase() === wanted.trim().toLowerCase());
      if (!sheet || sheet.kind === 'board') throw new Error('pick a tracing or film sheet');
      const before = b.items.filter((it) => (it.layer || 'base') === sheet.id).length;
      host.makeSheetPermanent(sheet.id);
      changed('sheet.commit');
      return { sheet: host.board().sheet, moved: before, sheets: host.board().sheets };
    },

    async 'sheet.flatten'(args = {}) {
      const b = host.board();
      const wanted = text(args.sheet, b.sheet || 'base');
      const sheet = b.sheets.find((s) => s.id === wanted)
        || b.sheets.find((s) => s.name.toLowerCase() === wanted.trim().toLowerCase());
      if (!sheet || sheet.kind === 'board') throw new Error('pick a tracing or film sheet');
      const before = b.items.filter((it) => (it.layer || 'base') === sheet.id).length;
      await host.flattenSheet(sheet.id, { toBoard: Boolean(args.toBoard) });
      changed('sheet.flatten');
      return { sheet: host.board().sheet, merged: before, toBoard: Boolean(args.toBoard) };
    },

    async 'sheet.export'(args = {}) {
      const b = host.board();
      const wanted = text(args.sheet, b.sheet || 'base');
      const sheet = b.sheets.find((s) => s.id === wanted)
        || b.sheets.find((s) => s.name.toLowerCase() === wanted.trim().toLowerCase());
      if (!sheet || sheet.kind === 'board') throw new Error('pick a tracing or film sheet');
      const items = b.items.filter((it) => (it.layer || 'base') === sheet.id);
      if (!items.length) throw new Error('nothing on that sheet to export');
      const png = await host.itemsPng(items.map((it) => it.id), { pad: 26 });
      return { format: 'png', sheet: sheet.id, width: png.width, height: png.height, dataUrl: png.dataUrl };
    },

    'merge.layers'() {
      const before = host.board().items.filter((it) => (it.layer || 'base') !== 'base').length;
      host.mergeAllSheets();
      changed('merge.layers');
      return { merged: before, sheets: host.board().sheets };
    },

    async 'merge.selection'() {
      if (!host.selection().size) throw new Error('nothing selected to merge');
      const before = host.selection().size;
      await host.flattenSelection();
      changed('merge.selection');
      return { merged: before, selection: [...host.selection()] };
    },

    // ------------------------------------------------------------ the boards
    'board.add'(args = {}) {
      const name = text(args.name, 'Untitled board');
      const b = host.addBoard({ name, surface: args.surface });
      host.render();
      changed('board.add');
      return { board: { id: b.id, name: b.name } };
    },

    'board.open'(args = {}) {
      const key = String(args.board || args.id || args.name || '');
      const b = boardByKey(key);
      if (!b) throw new Error(`no board ${key}`);
      host.openBoard(b.id);
      return { board: { id: b.id, name: b.name, items: b.items.length } };
    },

    // A board card on another board, without a switch. The overall map uses
    // this to keep one card for every board. A press from a person on the
    // board that holds the card has an undo step; a system card has none.
    'board.placeCard'(args = {}) {
      const target = args.board ? boardByKey(String(args.board)) : host.board();
      if (!target) throw new Error(`no board ${args.board}`);
      const here = host.board();
      const it = makeItem({ ...args, type: 'box' });
      if (target.id === here.id) host.pushUndo();
      target.items.push(it);
      host.save();
      if (target.id === here.id) host.render();
      document.dispatchEvent(new CustomEvent('wbcraft:change', { detail: { command: 'board.placeCard' } }));
      return { item: { ...it }, board: { id: target.id, name: target.name } };
    },

    // A system cleanup: a card for a board that is gone does not stay on the
    // master. This is not a person's edit, so it has no undo step.
    'board.pruneCards'(args = {}) {
      const target = args.board ? boardByKey(String(args.board)) : host.board();
      if (!target) throw new Error(`no board ${args.board}`);
      const live = new Set(host.state.boards.map((b) => b.id));
      const gone = target.items.filter((it) => it.type === 'box' && it.boardRef && !live.has(it.boardRef));
      if (!gone.length) return { removed: 0 };
      const ids = new Set(gone.map((it) => it.id));
      target.items = target.items.filter((it) => !ids.has(it.id));
      host.save();
      const here = host.board();
      if (target.id === here.id) host.render();
      document.dispatchEvent(new CustomEvent('wbcraft:change', { detail: { command: 'board.pruneCards' } }));
      return { removed: gone.length };
    },

    // A copy of the picked objects onto another board, in one command. The
    // press leaves one undo step on that board; the person stays where they
    // are, with their selection.
    'board.copyTo'(args = {}) {
      const key = String(args.board || args.name || '');
      const target = boardByKey(key);
      if (!target) throw new Error(`no board ${key}`);
      const src = host.board();
      if (target.id === src.id) throw new Error('that is this board');
      const ids = new Set(Array.isArray(args.ids) ? args.ids : [args.id].filter(Boolean));
      const picked = src.items.filter((it) => ids.has(it.id));
      if (!picked.length) throw new Error('nothing to copy');
      host.openBoard(target.id);
      try {
        // One undo step for the whole copy, on the board that takes it.
        host.pushUndo();
        const map = new Map(picked.filter((it) => it.type !== 'arrow').map((it) => [it.id, host.uid()]));
        for (const it of picked) {
          if (it.type === 'arrow') continue;
          const copy = clone(it);
          copy.id = map.get(it.id);
          copy.x = Math.round(Number(it.x) || 0) + 26;
          copy.y = Math.round(Number(it.y) || 0) + 26;
          if (copy.boxId) copy.boxId = map.get(copy.boxId) || null;
          delete copy.layer;
          delete copy.side;
          host.addItem(copy);
        }
        // A link comes along only when both of its ends do.
        for (const it of picked) {
          if (it.type !== 'arrow' || !map.has(it.from) || !map.has(it.to)) continue;
          const copy = clone(it);
          copy.id = host.uid();
          copy.from = map.get(it.from);
          copy.to = map.get(it.to);
          delete copy.layer;
          delete copy.side;
          host.addItem(copy);
        }
        host.save();
        host.render();
        document.dispatchEvent(new CustomEvent('wbcraft:change', { detail: { command: 'board.copyTo' } }));
      } finally {
        host.openBoard(src.id);
      }
      try { host.select([...ids]); } catch { /* older board */ }
      return { board: { id: target.id, name: target.name }, copied: picked.length };
    },

    'board.rename'(args = {}) {
      const b = host.board();
      b.name = text(args.name, b.name).slice(0, 80);
      changed('board.rename');
      return { board: { id: b.id, name: b.name } };
    },

    'board.remove'(args = {}) {
      const key = String(args.board || args.id || '');
      const b = key ? boardByKey(key) : host.board();
      if (!b) throw new Error(`no board ${key}`);
      if (host.state.boards.length <= 1) throw new Error('the last board cannot be removed');
      // The slot, not the name, is the rule. A renamed primary board stays.
      const stored = (key) => { try { return String(localStorage.getItem(key) || ''); } catch { return ''; } };
      const masterId = stored('netcraft.masterBoard') || stored('netcraft.overallBoard');
      if (b.id === masterId) throw new Error(`${b.name} is the master and stays`);
      if (b.id === stored('netcraft.primaryRoom') || b.id === stored('netcraft.primaryRack')) {
        throw new Error(`${b.name} is a primary board and stays`);
      }
      // Data from before the slots has no id to check: keep the old names safe.
      if (!stored('netcraft.primaryRoom') && !stored('netcraft.primaryRack')) {
        const fixed = new Set(['room 1', 'rack room 1', MASTER_NAME.toLowerCase()]);
        if (fixed.has(String(b.name || '').trim().toLowerCase())) {
          throw new Error(`${b.name} is a primary board and stays`);
        }
      }
      let master = '';
      try { master = localStorage.getItem('netcraft.masterBoard') || ''; } catch { /* blocked */ }
      if (b.id === master) throw new Error('this board is the master and stays');
      host.removeBoard(b.id);
      return { removed: b.id, boards: host.state.boards.length };
    },

    'board.clear'() {
      return commands.clear();
    },

    // The same JSON a board file holds, as text (no download side effects).
    'board.save'(args = {}) {
      const b = args.board ? boardByKey(String(args.board)) : host.board();
      if (!b) throw new Error(`no board ${args.board}`);
      const doc = { format: 'wbcraft.board', version: 1, savedAt: new Date().toISOString(), board: b };
      return { json: JSON.stringify(args.pretty === false ? doc : doc, null, args.pretty === false ? 0 : 2) };
    },

    // Accepts the file text, the wrapper object, a bare board, or app state.
    'board.load'(args = {}) {
      let doc = args.json ?? args.board ?? args;
      if (typeof doc === 'string') {
        try {
          doc = JSON.parse(doc);
        } catch {
          throw new Error('that string is not JSON');
        }
      }
      const raw = doc?.board || (Array.isArray(doc?.boards) ? doc.boards[0] : doc);
      if (!raw || !Array.isArray(raw.items)) throw new Error('that JSON does not hold a WBCraft board');
      const known = new Set(Object.keys(FIELDS));
      const items = raw.items.filter((it) => it && known.has(it.type) && typeof it.id === 'string');
      const b = host.addBoard({ ...raw, items });
      host.render();
      changed('board.load');
      return { board: { id: b.id, name: b.name, items: b.items.length } };
    },

    // Put a snapshot back on this board, in one undo step. A clear writes the
    // snapshot; a person restores it from the Library page.
    'board.restore'(args = {}) {
      const known = new Set(Object.keys(FIELDS));
      const seen = new Set();
      const items = (Array.isArray(args.items) ? args.items : [])
        .filter((it) => it && typeof it === 'object' && known.has(it.type)
          && typeof it.id === 'string' && !seen.has(it.id) && seen.add(it.id))
        .map((it) => clone(it));
      if (!items.length && (Array.isArray(args.items) ? args.items.length : 0) > 0) {
        throw new Error('the snapshot holds no usable object');
      }
      host.pushUndo();
      host.board().items = items;
      // An old snapshot has no sheets. Keep the sheets of this board then.
      if (Array.isArray(args.sheets) && args.sheets.length) host.board().sheets = clone(args.sheets);
      if (args.view && typeof args.view === 'object') host.board().view = clone(args.view);
      host.selection().clear();
      host.render();
      host.save();
      changed('board.restore');
      return { restored: items.length };
    },

    // A picture of the board, or the board file, without downloading anything.
    async export(args = {}) {
      const format = text(args.format, 'png');
      if (format === 'json') return commands['board.save'](args);
      if (format === 'svg') return commands.svg(args);
      if (format !== 'png') throw new Error('format must be png, svg or json');
      const ids = Array.isArray(args.ids) ? args.ids : [args.id].filter(Boolean);
      const png = await host.boardPng(ids, { includeHidden: Boolean(args.includeHidden) });
      return { format: 'png', width: png.width, height: png.height, name: png.name, dataUrl: png.dataUrl };
    },

    // The same SVG the More menu saves, without the download side effect.
    svg(args = {}) {
      const ids = Array.isArray(args.ids) ? args.ids : [args.id].filter(Boolean);
      const drawing = host.boardSvg(ids.length ? new Set(ids) : null, { includeHidden: Boolean(args.includeHidden) });
      if (!drawing) throw new Error('nothing on this board to export yet');
      return { format: 'svg', width: drawing.width, height: drawing.height, name: drawing.name, svg: drawing.svg };
    },

    // The share rules, in code: a packet is self-contained. Arrows that point
    // outside it are dropped and a note loses a box it no longer carries, so
    // whatever arrives can stand on its own in another board or another app.
    share(args = {}) {
      const ids = Array.isArray(args.ids) ? args.ids : [args.id].filter(Boolean);
      const picked = ids.length ? ids.map(itemFor) : host.board().items.map((it) => ({ ...it }));
      if (!picked.length) throw new Error('nothing to share');
      const keep = new Set(picked.map((it) => it.id));
      const items = [];
      let dropped = 0;
      for (const it of picked) {
        if (it.type === 'arrow' && ((it.from && !keep.has(it.from)) || (it.to && !keep.has(it.to)))) {
          dropped += 1;
          continue;
        }
        const copy = { ...it };
        if (copy.type === 'note' && copy.boxId && !keep.has(copy.boxId)) copy.boxId = null;
        items.push(copy);
      }
      const packet = {
        format: 'wbcraft.items',
        version: 1,
        from: { board: host.board().name, at: new Date().toISOString() },
        items,
      };
      return { packet, json: JSON.stringify(packet, null, 2), dropped };
    },

    // Ids are re-minted and references remapped, so a packet can land on a board
    // twice without the two copies being the same item.
    import(args = {}) {
      let doc = args.packet ?? args.json ?? args;
      if (typeof doc === 'string') {
        try {
          doc = JSON.parse(doc);
        } catch {
          throw new Error('that string is not JSON');
        }
      }
      const raw = doc?.board?.items || doc?.items || (Array.isArray(doc) ? doc : null);
      if (!Array.isArray(raw)) throw new Error('that JSON does not hold items');
      const known = new Set(Object.keys(FIELDS));
      const source = raw.filter((it) => it && known.has(it.type) && typeof it.id === 'string');
      if (!source.length) throw new Error('no items in that packet');
      const ids = new Map(source.map((it) => [it.id, host.uid()]));
      const made = [];
      for (const it of source) {
        const copy = { ...it, id: ids.get(it.id) };
        if (copy.type === 'arrow') {
          if (copy.from) copy.from = ids.get(copy.from);
          if (copy.to) copy.to = ids.get(copy.to);
          if (!copy.from && !copy.to && !(isNum(copy.x1) && isNum(copy.y1) && isNum(copy.x2) && isNum(copy.y2))) continue;
        }
        if (copy.type === 'note' && copy.boxId) copy.boxId = ids.get(copy.boxId) || null;
        const built = makeItem(copy);
        if (copy.origin) built.origin = { ...copy.origin };
        made.push(built);
      }
      if (!made.length) throw new Error('nothing usable in that packet');
      host.pushUndo();
      for (const it of made) host.addItem(it);
      host.select(made.map((it) => it.id));
      changed('import');
      return { imported: made.length, ids: made.map((it) => it.id) };
    },

    // ------------------------------------------------------------------- view
    fit() {
      host.fitView();
      return { zoom: Math.round((host.board().view?.scale || 1) * 100) };
    },

    // Read or set the view. x and y are screen pixels; scale is 1 = 100%.
    // No arguments reads it, so a scrollbar can work out where the board sits.
    view(args = {}) {
      const b = host.board();
      if (!b.view) b.view = { x: 0, y: 0, scale: 1 };
      if (isNum(args.x)) b.view.x = Number(args.x);
      if (isNum(args.y)) b.view.y = Number(args.y);
      if (isNum(args.scale)) b.view.scale = clampZoom(args.scale, b.view.scale);
      if (args.x !== undefined || args.y !== undefined || args.scale !== undefined) {
        host.render();
        host.save();
      }
      return { x: b.view.x, y: b.view.y, scale: b.view.scale };
    },

    // Read-only bridge to the optional Rust/WASM engine (?engine=wasm).
    engine(args = {}) {
      const status = host.engineStatus ? host.engineStatus() : { loaded: false, error: null };
      if (!status.loaded) {
        const why = status.error ? ` (${status.error})` : '';
        throw new Error(`the wasm engine is not loaded${why}; open this page with ?engine=wasm`);
      }
      const cmd = text(args.cmd, 'info');
      if (!['info', 'state', 'scene', 'geometry'].includes(cmd)) {
        throw new Error('the app bridge is read-only: info, state, scene, geometry');
      }
      if (cmd === 'geometry' && !args.args) throw new Error('geometry needs args');
      return {
        status,
        engine: host.engineRun({ cmd, args: args.args || {} }),
      };
    },

    undo() {
      host.undo();
      return commands.info();
    },

    redo() {
      host.redo();
      return commands.info();
    },

    // --------------------------------------------------- FlowCraft AI & Collab
    material(args = {}) {
      const kind = text(args.kind, 'tracing');
      host.addMaterial(kind, args.color);
      const added = host.board().items.at(-1);
      return { item: clone(added) };
    },

    connect(args = {}) {
      const from = text(args.from);
      const to = text(args.to);
      if (!from || !to) throw new Error('connect needs from and to item ids');
      host.pushUndo();
      const arrow = {
        id: host.uid(),
        type: 'arrow',
        from,
        to,
        ...(args.fromPort ? { fromPort: text(args.fromPort) } : {}),
        ...(args.toPort ? { toPort: text(args.toPort) } : {}),
        line: text(args.line, 'orthogonal'),
        ...(args.ends ? { ends: text(args.ends) } : {}),
        ...(args.label ? { label: text(args.label) } : {}),
        ...(args.color ? { color: text(args.color) } : {}),
        ...(args.dash ? { dash: text(args.dash) } : {}),
        ...(args.dep ? { dep: true, dash: 'dashed' } : {}),
        ...(args.port ? { port: Number(args.port) } : {}),
        ...(args.why ? { why: text(args.why).slice(0, 120) } : {}),
        ...(args.source ? { source: text(args.source).slice(0, 16) } : {}),
      };
      host.addItem(arrow);
      changed('connect');
      return { item: clone(arrow) };
    },

    arrange(args = {}) {
      if (Array.isArray(args.ids) && args.ids.length) host.select(args.ids);
      host.runArrange(text(args.kind, 'align'), text(args.arg, 'top'));
      return { ok: true };
    },

    fill(args = {}) {
      const it = host.itemById(text(args.id));
      if (!it) throw new Error('item not found');
      const color = text(args.color);
      if (!color) throw new Error('fill needs color');
      host.pushUndo();
      if (it.type === 'box') { it.fill = color; if (it.material) delete it.material; }
      else if (it.type === 'note') it.customBg = color;
      else if (it.type === 'text') it.ink = color;
      changed('fill');
      return { item: clone(it) };
    },

    adjust(args = {}) {
      const it = host.itemById(text(args.id));
      if (!it) throw new Error('item not found');
      host.pushUndo();
      if (isNum(args.opacity)) it.opacity = clamp(args.opacity, 0.05, 1);
      if (isNum(args.angle)) it.angle = clamp(args.angle, -360, 360);
      if (isNum(args.blur)) it.blur = clamp(args.blur, 0, 20);
      changed('adjust');
      return { item: clone(it) };
    },

    'holder.list'() {
      return { entries: host.studioDock?.getEntries?.() || [] };
    },

    'holder.copy'(args = {}) {
      if (Array.isArray(args.ids) && args.ids.length) host.select(args.ids);
      const ok = Boolean(host.studioDock?.copyToHolder?.());
      return { ok, entries: host.studioDock?.getEntries?.().length || 0 };
    },

    'holder.move'(args = {}) {
      if (Array.isArray(args.ids) && args.ids.length) host.select(args.ids);
      const ok = Boolean(host.studioDock?.moveToHolder?.());
      return { ok, entries: host.studioDock?.getEntries?.().length || 0 };
    },

    'holder.pull'(args = {}) {
      const entries = host.studioDock?.getEntries?.() || [];
      const idx = isNum(args.index) ? args.index : 0;
      const entry = entries[idx];
      if (!entry) throw new Error('no holder entry at that index');
      const at = (isNum(args.x) && isNum(args.y)) ? { x: args.x, y: args.y } : null;
      const ok = Boolean(host.studioDock?.pullFromHolder?.(entry.id, { move: Boolean(args.move), at }));
      return { ok, name: entry.name };
    },

    'sheet.copyTo'(args = {}) {
      if (Array.isArray(args.ids) && args.ids.length) host.select(args.ids);
      host.copySelectionToSheet(text(args.layer, 'base'));
      return { ok: true };
    },

    'sheet.moveTo'(args = {}) {
      if (Array.isArray(args.ids) && args.ids.length) host.select(args.ids);
      host.moveSelectionToSheet(text(args.layer, 'base'));
      return { ok: true };
    },

    'sheet.commitAll'(args = {}) {
      host.commitSheetToBoard(text(args.fromLayer, 'tracing'), Boolean(args.move));
      return { ok: true };
    },

    'sheet.carry'(args = {}) {
      host.carrySheetToHolder(text(args.layer, 'tracing'));
      return { ok: true };
    },

    // The board name: the section title on the map and the board tab read it.
    'board.rename'({ name } = {}) {
      host.setBoardName(text(name, ''));
      return { ok: true, name: host.board().name };
    },

    // The words on a link. The same small box the double click opens.
    'link.label'({ id } = {}) {
      if (host.editLinkLabel) host.editLinkLabel(text(id, ''));
      return { ok: true };
    },

    // The picture a badge shows, as a data URL. The panel draws the same picture
    // on the tile, so a saved badge looks the same in a list.
    'badge.image'({ src } = {}) {
      return { src: host.badgeImage ? host.badgeImage(text(src, '')) : '' };
    },
  };

  const board = {
    version: '0.7.1',
    commands: Object.keys(commands).sort(),
    run(name, args = {}) {
      const fn = commands[name];
      if (!fn) throw new Error(`unknown command ${name}; try ${board.commands.join(', ')}`);
      return fn(args && typeof args === 'object' ? args : {});
    },
  };

  window.CraftBoard = board;
  return board;
}
