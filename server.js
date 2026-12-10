#!/usr/bin/env node
'use strict';

// WBCraft server: serves the app, keeps the shared boards in one JSON file and
// exposes a small REST API (plus SSE) so the CLI, agents and browsers can work
// on the same boards at the same time.
//
//   node server.js            → http://localhost:8787
//   PORT=3000 node server.js
//
// No dependencies. Node 18+.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
// Set when the server sits behind a path prefix, e.g. WBCRAFT_BASE=/craft/wbcraft
const BASE = (process.env.WBCRAFT_BASE || '').replace(/\/+$/, '');
// Plain HTTP on port 80 by default. PORT or PORTS (comma separated) override it;
// ports below 1024 need root (sudo node server.js).
const PORT_ARG = process.env.PORTS || process.env.PORT || '';
const PORTS = (PORT_ARG ? PORT_ARG.split(',') : ['80'])
  .map((value) => Number(String(value).trim()))
  .filter((value) => Number.isInteger(value) && value > 0 && value < 65536);
const IMPLICIT_PORT = !PORT_ARG;
const DATA_FILE = process.env.WBCRAFT_DATA
  ? path.resolve(process.env.WBCRAFT_DATA)
  : path.join(ROOT, 'data', 'boards.json');
const MAX_BODY = 16 * 1024 * 1024;
const MAX_HISTORY = 40;
const NOTE_W = 190;
const NOTE_H = 150;

const TYPES = new Set(['note', 'text', 'box', 'image', 'stroke', 'arrow', 'trace']);
const PALETTE = new Set([
  'yellow', 'pink', 'blue', 'green', 'orange', 'white', 'mint',
  'lavender', 'peach', 'sky', 'rose', 'lemon', 'sage', 'grey',
]);
const SHEET_KINDS = new Set(['board', 'tracing', 'film']);

// Sheets are objects with stable ids; an old board's { tracing: { shown } }
// shape is migrated on load, and the three original ids are kept.
function normSheets(raw) {
  if (!Array.isArray(raw)) {
    const old = raw && typeof raw === 'object' ? raw : {};
    return [
      { id: 'base', name: 'Board', kind: 'board' },
      { id: 'tracing', name: 'Tracing paper', kind: 'tracing', shown: Boolean(old.tracing?.shown) },
      { id: 'film', name: 'Clear film', kind: 'film', shown: Boolean(old.film?.shown) },
    ];
  }
  const out = [];
  const seen = new Set();
  for (const s of raw) {
    if (!s || typeof s !== 'object') continue;
    const kind = SHEET_KINDS.has(s.kind) ? s.kind : 'tracing';
    const id = kind === 'board' ? 'base' : (typeof s.id === 'string' && s.id ? s.id.slice(0, 80) : newId('s'));
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: str(s.name, kind === 'board' ? 'Board' : 'Sheet').slice(0, 40),
      kind,
      ...(kind === 'board' ? {} : { shown: Boolean(s.shown) }),
    });
  }
  if (!out.some((s) => s.kind === 'board')) out.unshift({ id: 'base', name: 'Board', kind: 'board' });
  return out;
}
const SURFACES = new Set(['white', 'black', 'cork']);
const PEN_KINDS = new Set(['pen', 'marker', 'finetip', 'highlighter']);

const clone = (value) => JSON.parse(JSON.stringify(value));
const newId = (prefix = 'i') => `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const clampNum = (value, min, max, fallback) => Math.min(max, Math.max(min, num(value, fallback)));
const str = (value, fallback = '') => (typeof value === 'string' ? value : fallback);

// Text formatting shared by notes, writing and shape labels.
function copyTextStyle(raw, it) {
  if (typeof raw.ink === 'string' && raw.ink) it.ink = raw.ink.slice(0, 80);
  if (raw.fontSize !== undefined) it.fontSize = clampNum(raw.fontSize, 7, 96, it.fontSize || 17);
  if (raw.fontWeight !== undefined) it.fontWeight = Number(raw.fontWeight) >= 600 ? 700 : 400;
  if (raw.fontStyle === 'italic') it.fontStyle = 'italic';
  if (raw.underline === true) it.underline = true;
  if (['left', 'center', 'right'].includes(raw.align)) it.align = raw.align;
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// --------------------------------------------------------------------- state

let state = { rev: 0, boards: [] };
const history = new Map();
const clients = new Set();
let writeTimer = 0;

function normItem(raw, layerOverride) {
  if (!raw || typeof raw !== 'object' || !TYPES.has(raw.type)) {
    throw httpError(400, `item.type must be one of ${[...TYPES].join(', ')}`);
  }
  const it = { type: raw.type };
  it.id = typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 80) : newId();
  const layer = layerOverride || raw.layer;
  if (typeof layer === 'string' && layer && layer !== 'base') it.layer = layer.slice(0, 80);

  switch (raw.type) {
    case 'note':
      it.x = num(raw.x, 0);
      it.y = num(raw.y, 0);
      it.w = clampNum(raw.w, 100, 4000, NOTE_W);
      it.h = clampNum(raw.h, 70, 4000, NOTE_H);
      it.text = str(raw.text, '');
      it.color = PALETTE.has(raw.color) ? raw.color : 'yellow';
      it.rot = clampNum(raw.rot, -30, 30, 0);
      if (raw.boxId) it.boxId = String(raw.boxId).slice(0, 80);
      copyTextStyle(raw, it);
      break;
    case 'text':
      it.x = num(raw.x, 0);
      it.y = num(raw.y, 0);
      it.text = str(raw.text, '');
      it.size = clampNum(raw.size, 8, 160, 26);
      it.w = clampNum(raw.w, 0, 20000, 0);
      it.h = clampNum(raw.h, 0, 20000, 0);
      copyTextStyle(raw, it);
      break;
    case 'box':
      it.x = num(raw.x, 0);
      it.y = num(raw.y, 0);
      it.w = clampNum(raw.w, 20, 20000, 320);
      it.h = clampNum(raw.h, 20, 20000, 240);
      it.label = str(raw.label, 'group');
      if (['process', 'decision', 'terminator', 'data', 'document', 'database', 'hexagon', 'circle', 'cloud', 'manualInput', 'delay', 'display', 'internalStorage', 'offPage', 'subprocess',
        // The network pack: a device tile keeps its stencil through the server.
        'server', 'router', 'switch', 'firewall', 'workstation', 'rack', 'loadBalancer', 'apiGateway', 'queue', 'shield',
        'nas', 'san', 'hypervisor', 'vm', 'container', 'printer', 'camera', 'phone', 'tablet', 'laptop',
        'tv', 'iot', 'accessPoint', 'modem', 'ups', 'patchPanel', 'web', 'mail', 'fileShare', 'backup', 'pin'].includes(raw.shape)) {
        it.shape = raw.shape;
      }
      // A pin is a point a line can pass through: four sides, no words.
      if (raw.pin === true) it.pin = true;
      if (typeof raw.color === 'string' && raw.color) it.color = raw.color.slice(0, 40);
      // Styling and rotation that come back from Visio or an SVG round trip.
      if (raw.angle !== undefined) it.angle = clampNum(raw.angle, -360, 360, 0);
      for (const key of ['fill', 'stroke', 'ink']) {
        if (typeof raw[key] === 'string' && raw[key]) it[key] = raw[key].slice(0, 80);
      }
      if (raw.strokeWidth !== undefined) it.strokeWidth = clampNum(raw.strokeWidth, 0.2, 24, 2.4);
      if (raw.fillOpacity !== undefined) it.fillOpacity = clampNum(raw.fillOpacity, 0.05, 1, 1);
      if (raw.fontSize !== undefined) it.fontSize = clampNum(raw.fontSize, 7, 80, 16);
      if (raw.fontWeight !== undefined) it.fontWeight = raw.fontWeight === 700 ? 700 : 400;
      if (raw.fontStyle === 'italic') it.fontStyle = 'italic';
      if (raw.underline === true) it.underline = true;
      if (['left', 'center', 'right'].includes(raw.align)) it.align = raw.align;
      if (raw.container === true) it.container = true;
      // What the box stands for, e.g. "mac:aa:00:00:00:00:08" for a device.
      if (typeof raw.device === 'string' && raw.device) it.device = raw.device.slice(0, 120);
      // How many ports the device has, and hand-picked colours.
      if (Number.isFinite(Number(raw.portTotal)) && Number(raw.portTotal) > 0) {
        it.portTotal = Math.max(0, Math.min(512, Math.round(Number(raw.portTotal))));
      }
      if (raw.tint === true) it.tint = true;
      if (raw.shapePicked === true) it.shapePicked = true;
      if (raw.titlePicked === true) it.titlePicked = true;
      if (typeof raw.title === 'string' && raw.title) it.title = raw.title.slice(0, 80);
      else delete it.title;
      if (raw.maint === true) it.maint = true;
      if (raw.info !== undefined) {
        if (typeof raw.info === 'string' && raw.info) it.info = raw.info.slice(0, 2000);
      }
      if (raw.badgeBig === true) it.badgeBig = true;
      if (raw.noState === true) it.noState = true;
      // true: the tile still follows the panel's text default.
      if (typeof raw.textAuto === 'boolean') it.textAuto = raw.textAuto;
      // A table of ports: rows x columns up to 50 each, or an old fixed id.
      const grid = typeof raw.portGrid === 'string' ? raw.portGrid : '';
      const gm = /^([1-9]\d?)x([1-9]\d?)$/.exec(grid);
      if (/^(?:off|[123](?:o[123])?)$/.test(grid)
        || (gm && Number(gm[1]) <= 50 && Number(gm[2]) <= 50)) {
        it.portGrid = grid;
      }
      if (raw.portRows !== undefined && Number.isFinite(Number(raw.portRows))) {
        it.portRows = Math.max(1, Math.min(50, Math.round(Number(raw.portRows))));
      }
      if (raw.portFlow === 'h' || raw.portFlow === 'v') it.portFlow = raw.portFlow;
      // The size of the port squares: S, M or L.
      if (raw.portSize === 's' || raw.portSize === 'm' || raw.portSize === 'l') it.portSize = raw.portSize;
      // The speeds and a plug for a port: { "80": [100, 10000] } and
      // { "80": "sfp+" }. One number is a list of one, for an old client.
      if (raw.portSpeeds && typeof raw.portSpeeds === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(raw.portSpeeds)) {
          const port = Math.round(Number(k));
          const list = (Array.isArray(v) ? v : [v]).map((n) => Math.round(Number(n)))
            .filter((n) => n > 0 && n <= 1000000);
          const uniq = [...new Set(list)].sort((a, b) => a - b).slice(0, 8);
          if (port >= 1 && port <= 65535 && uniq.length) out[String(port)] = uniq;
        }
        if (Object.keys(out).length) it.portSpeeds = out;
      }
      if (raw.portSeen && typeof raw.portSeen === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(raw.portSeen)) {
          const port = Math.round(Number(k));
          const t = Date.parse(String(v));
          if (port >= 1 && port <= 65535 && Number.isFinite(t)) out[String(port)] = new Date(t).toISOString();
        }
        if (Object.keys(out).length) it.portSeen = out;
      }
      if (raw.portDuplex && typeof raw.portDuplex === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(raw.portDuplex)) {
          const port = Math.round(Number(k));
          if (port >= 1 && port <= 65535 && ['full', 'half'].includes(String(v))) out[String(port)] = String(v);
        }
        if (Object.keys(out).length) it.portDuplex = out;
      }
      if (raw.portMedia && typeof raw.portMedia === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(raw.portMedia)) {
          const port = Math.round(Number(k));
          if (port >= 1 && port <= 65535 && ['rj45', 'sfp', 'sfp+', 'sfp28', 'qsfp'].includes(String(v))) {
            out[String(port)] = String(v);
          }
        }
        if (Object.keys(out).length) it.portMedia = out;
      }
      // The spot the port table takes: the same spots as a badge.
      if (typeof raw.portAt === 'string'
        && /^(inside|edge|outside)-(centre|top|top-right|right|bottom-right|bottom|bottom-left|left|top-left)$/.test(raw.portAt)) {
        it.portAt = raw.portAt;
      }
      // What the device serves, from the right-click menu: "web" on port 80.
      if (typeof raw.service === 'string' && raw.service) it.service = raw.service.slice(0, 24);
      if (raw.servicePort !== undefined && Number.isFinite(Number(raw.servicePort))) {
        const sp = Math.round(Number(raw.servicePort));
        if (sp >= 1 && sp <= 65535) it.servicePort = sp;
      }
      // The health score and the last 100 ping samples: 1 answered, 0 did not.
      if (raw.score !== undefined && Number.isFinite(Number(raw.score))) {
        it.score = Math.max(0, Math.min(100, Math.round(Number(raw.score))));
      }
      if (typeof raw.pings === 'string') {
        const p = raw.pings.replace(/[^01]/g, '').slice(-100);
        if (p) it.pings = p;
      }
      if (raw.scoreAt !== undefined && Number.isFinite(Number(raw.scoreAt))) it.scoreAt = Number(raw.scoreAt);
      if (Array.isArray(raw.texts)) {
        const ats = ['inside', 'box', 'above', 'below'];
        const sizes = ['s', 'm', 'l'];
        const list = [];
        for (const t of raw.texts.slice(0, 4)) {
          if (!t || typeof t !== 'object') continue;
          const tpl = typeof t.tpl === 'string' ? t.tpl.slice(0, 400) : '';
          if (!tpl) continue;
          list.push({
            tpl,
            at: ats.includes(t.at) ? t.at : 'box',
            size: sizes.includes(t.size) ? t.size : 'm',
            text: typeof t.text === 'string' ? t.text.slice(0, 2000) : '',
          });
        }
        if (list.length) it.texts = list; else delete it.texts;
      }
      if (typeof raw.labelOwn === 'string' && raw.labelOwn) it.labelOwn = raw.labelOwn.slice(0, 2000);
      // The badge: a type name ("type:router") or a picture of your own.
      if (typeof raw.badge === 'string' && raw.badge
        && (raw.badge.startsWith('type:') ? raw.badge.length <= 40 : raw.badge.length <= 200000)) {
        it.badge = raw.badge;
      }
      if (typeof raw.badgeAt === 'string' && /^(inside|edge|outside)-(centre|top|top-right|right|bottom-right|bottom|bottom-left|left|top-left)$/.test(raw.badgeAt)) {
        it.badgeAt = raw.badgeAt;
      }
      if (raw.badgeSize !== undefined) it.badgeSize = clampNum(raw.badgeSize, 12, 96, 28);
      // Badges: a list of pictures and marks, each with its own shape and spot.
      if (Array.isArray(raw.badges)) {
        const kinds = ['type', 'state', 'mark', 'custom', 'text', 'title'];
        const shapes = ['circle', 'square', 'rounded', 'diamond', 'triangle', 'none'];
        const tones = ['up', 'down', 'stale', 'warn', 'info', 'maint'];
        const spots = /^(inside|edge|outside)-(centre|top|top-right|right|bottom-right|bottom|bottom-left|left|top-left)$/;
        const list = [];
        for (const b of raw.badges.slice(0, 6)) {
          if (!b || typeof b !== 'object') continue;
          // "title" was the old name for the text badge.
          const kind = b.kind === 'title' ? 'text' : kinds.includes(b.kind) ? b.kind : 'type';
          const src = typeof b.src === 'string' && b.src.length <= 200000 ? b.src : '';
          if (!src && kind === 'type') continue;
          const row = {
            kind,
            src,
            shape: shapes.includes(b.shape) ? b.shape : 'circle',
            at: typeof b.at === 'string' && spots.test(b.at) ? b.at : 'outside-top-right',
            size: clampNum(b.size, 16, 96, 27),
            tone: tones.includes(b.tone) ? b.tone : '',
          };
          if (kind === 'text') row.text = typeof b.text === 'string' ? b.text.slice(0, 80) : '';
          if (typeof b.ink === 'string' && /^#[0-9a-f]{3,8}$/i.test(b.ink)) row.ink = b.ink.toLowerCase();
          if (b.svc === true) row.svc = true;
          if (b.status === false) row.status = false;
          list.push(row);
        }
        if (list.length) it.badges = list;
      }
      // The whole record the tile keeps for its device: the same fields the
      // browser keeps. Unknown keys and wrong types are dropped, not refused.
      if (raw.facts && typeof raw.facts === 'object' && !Array.isArray(raw.facts)) {
        const f = raw.facts;
        const t = (v, n) => (typeof v === 'string' && v ? v.slice(0, n) : '');
        const out = {};
        if (t(f.ip, 64)) {
          out.ip = t(f.ip, 64);
          for (const [k, n] of [['name', 120], ['ptr', 120], ['mac', 32], ['vendor', 120], ['range', 64],
            ['host', 120], ['comments', 200], ['filtered', 200], ['proxy', 120], ['netbios', 120], ['web', 120], ['http', 120]]) {
            const v = t(f[k], n);
            if (v) out[k] = v;
          }
          if (Number.isFinite(Number(f.ttl)) && Number(f.ttl) > 0) out.ttl = Math.max(0, Math.min(255, Math.round(Number(f.ttl))));
          if (Number.isFinite(Number(f.loss))) out.loss = Math.max(0, Math.min(100, Number(f.loss)));
          if (Array.isArray(f.v6)) {
            out.v6 = f.v6.filter((v) => v && typeof v.a === 'string' && v.a).slice(0, 8)
              .map((v) => ({ a: String(v.a).slice(0, 64), eui: v.eui === true }));
          }
          if (Array.isArray(f.ports)) {
            out.ports = f.ports.map(Number).filter((p) => Number.isFinite(p) && p >= 0 && p <= 65535)
              .map(Math.round).slice(0, 128);
          }
          out.alive = f.alive === true;
          out.last = clampNum(f.last, 0, Number.MAX_SAFE_INTEGER, 0);
          out.at = clampNum(f.at, 0, Number.MAX_SAFE_INTEGER, 0);
          if (typeof f.state === 'string' && f.state) out.state = f.state.slice(0, 20);
          if (Number.isFinite(Number(f.since))) out.since = Number(f.since);
          if (typeof f.why === 'string' && f.why) out.why = f.why.slice(0, 120);
          if (Array.isArray(f.checks)) {
            out.checks = f.checks.filter((c) => typeof c === 'string' && c).slice(0, 8).map((c) => c.slice(0, 40));
          }
          if (Array.isArray(f.events)) {
            out.events = f.events.filter((e) => e && typeof e.state === 'string').slice(-6)
              .map((e) => ({ state: e.state.slice(0, 20), at: Number.isFinite(Number(e.at)) ? Number(e.at) : 0 }));
          }
          if (f.status && typeof f.status === 'object' && !Array.isArray(f.status)) {
            out.status = {
              ok: f.status.ok !== false,
              up24: Number.isFinite(Number(f.status.up24)) ? Number(f.status.up24) : null,
              up7: Number.isFinite(Number(f.status.up7)) ? Number(f.status.up7) : null,
            };
          }
          if (JSON.stringify(out).length <= 4096) it.facts = out;
        }
      }
      break;
    case 'trace': {
      const of = raw.of && typeof raw.of === 'object' ? raw.of : {};
      if (!of.item) throw httpError(400, 'trace.of.item is required');
      it.x = num(raw.x, 0);
      it.y = num(raw.y, 0);
      it.w = clampNum(raw.w, 80, 4000, 190);
      it.h = clampNum(raw.h, 70, 4000, 150);
      it.of = { board: str(of.board, '').slice(0, 80), item: String(of.item).slice(0, 80) };
      break;
    }
    case 'image':
      if (typeof raw.src !== 'string' || !raw.src) throw httpError(400, 'image.src is required');
      it.src = raw.src.slice(0, 4000000);
      it.x = num(raw.x, 0);
      it.y = num(raw.y, 0);
      it.w = clampNum(raw.w, 40, 8000, 420);
      it.h = clampNum(raw.h, 40, 8000, 310);
      break;
    case 'stroke': {
      const points = Array.isArray(raw.points)
        ? raw.points
          .filter((p) => Array.isArray(p) && p.length >= 2)
          .map(([x, y]) => [num(x, 0), num(y, 0)])
        : [];
      if (points.length < 2) throw httpError(400, 'stroke.points needs at least two [x, y] points');
      it.points = points;
      it.color = str(raw.color, '#23262d').slice(0, 40);
      it.width = clampNum(raw.width, 0.5, 80, 3);
      it.opacity = clampNum(raw.opacity, 0.05, 1, 0.9);
      if (PEN_KINDS.has(raw.kind)) it.kind = raw.kind;
      if (raw.kind === 'line') {
        it.kind = 'line';
        it.line = ['straight', 'squiggle', 'round', 'elbow'].includes(raw.line) ? raw.line : 'straight';
      }
      break;
    }
    case 'arrow':
      if (raw.from) it.from = String(raw.from).slice(0, 80);
      if (raw.to) it.to = String(raw.to).slice(0, 80);
      for (const key of ['x1', 'y1', 'x2', 'y2']) {
        if (raw[key] !== undefined) it[key] = num(raw[key], 0);
      }
      if (!it.from && !Number.isFinite(it.x1)) {
        throw httpError(400, 'arrow needs from/to, or x1,y1,x2,y2');
      }
      if (raw.color) it.color = String(raw.color).slice(0, 40);
      it.line = ['straight', 'curve', 'routed', 'orthogonal'].includes(raw.line) ? raw.line : 'curve';
      it.ends = ['none', 'one', 'both', 'dot'].includes(raw.ends) ? raw.ends : 'one';
      it.dash = ['solid', 'dashed', 'dotted'].includes(raw.dash) ? raw.dash : 'solid';
      it.width = clampNum(raw.width, 1, 12, 2.4);
      // The glue points: four sides, four corners, or a port square as `p:7`.
      const linkPort = (v) => ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'].includes(v) || /^p:[1-9]\d{0,3}$/.test(v);
      if (typeof raw.fromPort === 'string' && linkPort(raw.fromPort)) it.fromPort = raw.fromPort;
      if (typeof raw.toPort === 'string' && linkPort(raw.toPort)) it.toPort = raw.toPort;
      // The rate on a link, in Mbit/s, and the label NetCraft wrote last.
      if (raw.speed !== undefined) {
        const mbps = clampNum(raw.speed, 0, 1000000, 0);
        if (mbps > 0) it.speed = mbps;
      }
      if (typeof raw.labelOwn === 'string' && raw.labelOwn) it.labelOwn = raw.labelOwn.slice(0, 200);
      if (Array.isArray(raw.points)) {
        // A point can be bound to an object: a cable point the line must pass.
        // The binding is small text, so it goes with the point.
        it.points = raw.points
          .filter((p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
          .slice(0, 200)
          .map((p) => {
            const at = { x: num(p.x, 0), y: num(p.y, 0) };
            if (typeof p.obj === 'string' && p.obj) at.obj = p.obj.slice(0, 80);
            return at;
          });
      }
      break;
    default:
      break;
  }
  if (raw.origin && typeof raw.origin === 'object') {
    const o = raw.origin;
    it.origin = {
      board: typeof o.board === 'string' ? o.board.slice(0, 80) : null,
      at: typeof o.at === 'string' ? o.at.slice(0, 40) : null,
      by: typeof o.by === 'string' ? o.by.slice(0, 40) : null,
    };
  }
  return it;
}

function normBoard(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const sheets = normSheets(b.sheets);
  return {
    id: typeof b.id === 'string' && b.id ? b.id.slice(0, 80) : newId('b'),
    name: str(b.name, 'Untitled board').slice(0, 120),
    surface: SURFACES.has(b.surface) ? b.surface : 'white',
    sheets,
    sheet: sheets.some((s) => s.id === b.sheet) ? b.sheet : 'base',
    items: Array.isArray(b.items) ? b.items.map((it) => normItem(it, null)) : [],
  };
}

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    if (Array.isArray(raw?.boards)) {
      state = { rev: num(raw.rev, 0), boards: raw.boards.map(normBoard) };
      history.set(state.rev, clone(state));
      return;
    }
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('wbcraft: could not read', DATA_FILE, err.message);
  }
  state = { rev: 0, boards: [] };
  history.set(0, clone(state));
}

function persist() {
  clearTimeout(writeTimer);
  writeTimer = setTimeout(flush, 120);
}

async function flush() {
  clearTimeout(writeTimer);
  try {
    await fs.promises.mkdir(path.dirname(DATA_FILE), { recursive: true });
    const tmp = `${DATA_FILE}.${process.pid}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify({ rev: state.rev, boards: state.boards }, null, 2));
    await fs.promises.rename(tmp, DATA_FILE);
  } catch (err) {
    console.error('wbcraft: could not save', DATA_FILE, err.message);
  }
}

function broadcast(rev) {
  for (const res of clients) {
    try {
      res.write(`event: rev\ndata: ${JSON.stringify({ rev })}\n\n`);
    } catch {
      clients.delete(res);
    }
  }
}

function commit(boards) {
  state = { rev: state.rev + 1, boards };
  history.set(state.rev, clone(state));
  while (history.size > MAX_HISTORY) history.delete(history.keys().next().value);
  persist();
  broadcast(state.rev);
  return state;
}

// -------------------------------------------------------------- 3-way merge

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byId = (list) => new Map((list || []).map((it) => [it.id, it]));

function mergeItems(base, incoming, current) {
  const b0 = byId(base);
  const b1 = byId(incoming);
  const b2 = byId(current);
  // The client's order wins (that is how restacking persists); anything the
  // server has that the client never saw is kept at the end.
  const order = [...b1.keys(), ...[...b2.keys()].filter((id) => !b1.has(id))];
  const out = [];
  for (const id of order) {
    const i0 = b0.get(id);
    const i1 = b1.get(id);
    const i2 = b2.get(id);
    if (!i0) {
      // both sides may have added items since this base: keep every addition
      if (i1 && i2) out.push(same(i1, i2) ? i2 : i1);
      else out.push(i1 || i2);
      continue;
    }
    if (i1) {
      if (!i2) out.push(i1); // deleted on the server, edited by the client
      else out.push(same(i1, i0) ? i2 : i1); // untouched by the client → take the server's
      continue;
    }
    // the client removed it: delete unless the server changed it meanwhile
    if (i2 && !same(i2, i0)) out.push(i2);
  }
  return out;
}

function mergeBoard(b0, b1, b2) {
  const out = { ...b2 };
  for (const key of ['name', 'surface']) {
    if (b1[key] !== undefined && (!b0 || b1[key] !== b0[key])) out[key] = b1[key];
  }
  if (b1.sheets && (!b0 || !same(b1.sheets, b0.sheets))) out.sheets = b1.sheets;
  out.items = mergeItems(b0?.items, b1.items || [], b2.items || []);
  return out;
}

function mergeBoards(baseBoards, incomingBoards, currentBoards) {
  const b0 = byId(baseBoards);
  const b1 = byId(incomingBoards);
  const b2 = byId(currentBoards);
  const out = [];
  const seen = new Set();
  for (const id of [...b2.keys(), ...[...b1.keys()].filter((x) => !b2.has(x))]) {
    if (seen.has(id)) continue;
    seen.add(id);
    const base = b0.get(id);
    const inc = b1.get(id);
    const cur = b2.get(id);
    if (!inc) {
      if (!cur) continue;
      if (!base || same(base, cur)) continue; // deliberate delete
      out.push(cur); // changed elsewhere, keep it
      continue;
    }
    if (!cur) {
      out.push(inc);
      continue;
    }
    out.push(mergeBoard(base, inc, cur));
  }
  return out;
}

// --------------------------------------------------------------------- HTTP

function sendJson(res, status, body, extra = {}) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    ...extra,
  });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(httpError(413, 'body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(httpError(400, 'body must be JSON'));
      }
    });
    req.on('error', reject);
  });
}

function boardById(id) {
  const board = state.boards.find((b) => b.id === id);
  if (!board) throw httpError(404, `no board ${id}`);
  return board;
}

function boardSummary(b) {
  return {
    id: b.id,
    name: b.name,
    surface: b.surface,
    sheet: b.sheet,
    sheets: b.sheets,
    items: b.items.length,
    notes: b.items.filter((i) => i.type === 'note').length,
    ink: b.items.filter((i) => i.type === 'stroke').length,
    sheetItems: b.items.filter((i) => i.layer).length,
  };
}

function replaceBoard(next) {
  return state.boards.map((b) => (b.id === next.id ? next : b));
}

const API_MAP = {
  name: 'wbcraft',
  version: 1,
  docs: 'docs/API.md',
  collaboration: 'Every change bumps rev and is pushed to all connected browsers over /api/events.',
  endpoints: {
    'GET /api/health': 'server status and current rev',
    'GET /api/state': 'the whole document: { rev, boards }',
    'PUT /api/state': 'merge a client document in: { baseRev, boards }',
    'GET /api/events': 'server-sent events: event "rev" on every change',
    'GET /api/boards': 'board summaries',
    'POST /api/boards': '{ name?, surface? } -> new board',
    'GET /api/boards/:id': 'one board with its items',
    'PATCH /api/boards/:id': '{ name?, surface?, sheet?, sheets? }',
    'DELETE /api/boards/:id': 'remove a board',
    'POST /api/boards/:id/items': '{ items: [...] } or one item -> created items',
    'PATCH /api/boards/:id/items/:itemId': 'change fields on one item',
    'DELETE /api/boards/:id/items/:itemId': 'remove one item',
    'POST /api/boards/:id/clear': 'empty a board',
  },
  itemTypes: [...TYPES],
  sheetKinds: [...SHEET_KINDS],
  palette: [...PALETTE],
};

async function api(req, res, url) {
  const { pathname } = url;
  const method = req.method || 'GET';

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'access-control-allow-headers': 'content-type',
      'access-control-max-age': '600',
    });
    return res.end();
  }

  if (pathname === '/api' || pathname === '/api/') return sendJson(res, 200, API_MAP);
  if (pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true, name: 'wbcraft', rev: state.rev, boards: state.boards.length, clients: clients.size,
    });
  }
  if (pathname === '/api/events') return events(req, res);

  if (pathname === '/api/state') {
    if (method === 'GET') return sendJson(res, 200, { rev: state.rev, boards: state.boards });
    if (method === 'PUT') {
      const body = await readBody(req);
      if (!Array.isArray(body.boards)) throw httpError(400, 'boards must be an array');
      const incoming = body.boards.map(normBoard);
      const baseRev = num(body.baseRev, -1);
      const base = history.get(baseRev) || clone(state);
      const merged = mergeBoards(base.boards, incoming, state.boards);
      const next = commit(merged);
      return sendJson(res, 200, { rev: next.rev, boards: next.boards });
    }
    throw httpError(405, 'GET or PUT /api/state');
  }

  if (pathname === '/api/boards') {
    if (method === 'GET') return sendJson(res, 200, { rev: state.rev, boards: state.boards.map(boardSummary) });
    if (method === 'POST') {
      const body = await readBody(req);
      const board = normBoard({ ...body, items: [] });
      board.id = newId('b');
      const next = commit([...state.boards, board]);
      return sendJson(res, 201, { rev: next.rev, board });
    }
    throw httpError(405, 'GET or POST /api/boards');
  }

  const match = pathname.match(/^\/api\/boards\/([^/]+)(?:\/(items|clear)(?:\/([^/]+))?)?$/);
  if (!match) throw httpError(404, `no route ${method} ${pathname}`);
  const board = boardById(decodeURIComponent(match[1]));
  const action = match[2];
  const itemId = match[3] ? decodeURIComponent(match[3]) : null;

  if (!action) {
    if (method === 'GET') return sendJson(res, 200, { rev: state.rev, board });
    if (method === 'PATCH') {
      const body = await readBody(req);
      const next = { ...board };
      if (typeof body.name === 'string' && body.name.trim()) next.name = body.name.trim().slice(0, 120);
      if (SURFACES.has(body.surface)) next.surface = body.surface;
      if (Array.isArray(body.sheets)) next.sheets = normSheets(body.sheets);
      else if (body.sheets && typeof body.sheets === 'object') {
        next.sheets = next.sheets.map((s) => (
          body.sheets[s.id] && typeof body.sheets[s.id].shown === 'boolean'
            ? { ...s, shown: body.sheets[s.id].shown }
            : s
        ));
      }
      if (body.sheet && next.sheets.some((s) => s.id === body.sheet)) next.sheet = body.sheet;
      const result = commit(replaceBoard(next));
      return sendJson(res, 200, { rev: result.rev, board: next });
    }
    if (method === 'DELETE') {
      let boards = state.boards.filter((b) => b.id !== board.id);
      if (!boards.length) boards = [normBoard({ name: 'Board 1', items: [] })];
      const result = commit(boards);
      return sendJson(res, 200, { rev: result.rev, boards: boards.map(boardSummary) });
    }
    throw httpError(405, 'GET, PATCH or DELETE a board');
  }

  if (action === 'clear') {
    if (method !== 'POST') throw httpError(405, 'POST /api/boards/:id/clear');
    const result = commit(replaceBoard({ ...board, items: [] }));
    return sendJson(res, 200, { rev: result.rev, board: { ...board, items: [] } });
  }

  if (action === 'items' && !itemId) {
    if (method !== 'POST') throw httpError(405, 'POST /api/boards/:id/items');
    const body = await readBody(req);
    const list = Array.isArray(body.items) ? body.items : Array.isArray(body) ? body : [body];
    if (!list.length) throw httpError(400, 'send { items: [...] } or one item');
    const layer = body.layer && board.sheets.some((s) => s.id === body.layer) ? body.layer : board.sheet;
    const created = list.map((raw) => normItem(raw, layer));
    const result = commit(replaceBoard({ ...board, items: [...board.items, ...created] }));
    return sendJson(res, 201, { rev: result.rev, board: board.id, items: created });
  }

  if (action === 'items' && itemId) {
    const existing = board.items.find((i) => i.id === itemId);
    if (!existing) throw httpError(404, `no item ${itemId}`);
    if (method === 'PATCH') {
      const body = await readBody(req);
      const merged = normItem({ ...existing, ...body, id: existing.id, type: existing.type }, existing.layer);
      const result = commit(replaceBoard({ ...board, items: board.items.map((i) => (i.id === itemId ? merged : i)) }));
      return sendJson(res, 200, { rev: result.rev, item: merged });
    }
    if (method === 'DELETE') {
      const result = commit(replaceBoard({ ...board, items: board.items.filter((i) => i.id !== itemId) }));
      return sendJson(res, 200, { rev: result.rev, board: board.id, item: itemId });
    }
    throw httpError(405, 'PATCH or DELETE an item');
  }

  throw httpError(404, `no route ${method} ${pathname}`);
}

function events(req, res) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'access-control-allow-origin': '*',
  });
  res.write('retry: 1500\n\n');
  res.write(`event: rev\ndata: ${JSON.stringify({ rev: state.rev })}\n\n`);
  clients.add(res);
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clients.delete(res);
    }
  }, 20000);
  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(res);
  });
}

// ------------------------------------------------------------------- static

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method not allowed' });
  let file;
  try {
    file = decodeURIComponent(pathname);
  } catch {
    return sendJson(res, 400, { error: 'bad path' });
  }
  if (file === '/' || file === '') file = '/index.html';
  const abs = path.resolve(ROOT, `.${file}`);
  const inside = abs === ROOT || abs.startsWith(ROOT + path.sep);
  const privatePath = /(^|[\\/])(data|node_modules|\.git)([\\/]|$)/.test(abs.slice(ROOT.length));
  if (!inside || privatePath) return sendJson(res, 404, { error: 'not found' });

  fs.stat(abs, (err, stat) => {
    if (err || !stat.isFile()) return sendJson(res, 404, { error: 'not found' });
    const type = MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache', 'content-length': stat.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(abs).on('error', () => res.destroy()).pipe(res);
  });
}

// --------------------------------------------------------------------- boot

async function handleRequest(req, res) {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    // Behind a reverse proxy that keeps its prefix (e.g. /craft/wbcraft/), strip
    // WBCRAFT_BASE so the app and its API are served as if they were at the root.
    if (BASE) {
      if (url.pathname === BASE) url.pathname = '/';
      else if (url.pathname.startsWith(`${BASE}/`)) url.pathname = url.pathname.slice(BASE.length);
    }
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    return serveStatic(req, res, url.pathname);
  } catch (err) {
    if (res.headersSent) return res.destroy();
    sendJson(res, err.status || 500, { error: err.message || 'server error' });
  }
}

const servers = [];

function startOn(port) {
  return new Promise((resolve) => {
    const server = http.createServer(handleRequest);
    const fail = (err) => {
      server.removeListener('listening', ok);
      if (err.code === 'EACCES' && port < 1024) {
        console.error(`WBCraft: port ${port} needs root — run "sudo node server.js", or set PORT=8080.`);
        if (IMPLICIT_PORT && port === 80) {
          console.error('WBCraft: starting on http://localhost:8080 instead.');
          resolve(startOn(8080));
          return;
        }
      } else if (err.code === 'EADDRINUSE') {
        console.error(`WBCraft: port ${port} is already in use — stop the other process or set PORT.`);
      } else {
        console.error(`WBCraft: could not listen on ${port}: ${err.message}`);
      }
      resolve(false);
    };
    const ok = () => {
      server.removeListener('error', fail);
      servers.push(server);
      console.log(`WBCraft on http://localhost:${port}${BASE}  (plain HTTP, data: ${DATA_FILE})`);
      resolve(true);
    };
    server.once('error', fail);
    server.once('listening', ok);
    server.listen(port, '0.0.0.0');
  });
}

process.on('SIGINT', async () => {
  await flush();
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await flush();
  process.exit(0);
});

load();
(async () => {
  for (const port of PORTS) await startOn(port);
  if (!servers.length) {
    console.error('WBCraft: no port could be opened.');
    process.exit(1);
  }
})();
