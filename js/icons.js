/* NetCraft icons: one small solid picture for each device type.
 *
 * Each icon is drawn on a 48 x 48 grid, with a dark ink for the body and one
 * accent colour for the family:
 *   slate  - a host that holds things (server, NAS, hypervisor)
 *   blue   - a thing with many links (router, switch, access point)
 *   teal   - an endpoint a person uses (phone, laptop, printer)
 *   amber  - storage or power (NAS, UPS, backup)
 *   red    - a guard (firewall)
 *
 * They are simple on purpose: a badge is 30 px on the map, so a shape with two
 * tones and white cut-outs reads better than detail. Replace them with your own
 * pictures in assets/icons when you have a set you like.
 */

const INK = '#2b3540';
const DARK = '#3d4a56';
const SLATE = '#4b5b6a';
const BLUE = '#3f6f9f';
const TEAL = '#2f7d6f';
const AMBER = '#b07a1f';
const RED = '#a83a3a';
const LIGHT = '#eef2f5';
const WHITE = '#ffffff';

const box = (x, y, w, h, rx, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const line = (x1, y1, x2, y2, color = INK, w = 2.4) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
const dot = (cx, cy, r, fill) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
const ring = (cx, cy, r, color, w = 2.4) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}"/>`;
const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;

// A rack unit: a body with three slot lines and a light.
const unit = (x, y, w, h, fill) => box(x, y, w, h, 3.5, fill)
  + box(x + 5, y + 6, w - 10, 2.6, 1.3, LIGHT)
  + box(x + 5, y + 12, w - 10, 2.6, 1.3, LIGHT)
  + box(x + 5, y + 18, w - 10, 2.6, 1.3, LIGHT)
  + dot(x + w - 6, y + h - 6, 2.2, '#7ddc9a');

const ICONS = {
  // ---- hosts
  server: unit(11, 8, 26, 32, SLATE),
  nas: box(13, 6, 22, 36, 4, AMBER)
    + box(17, 11, 14, 6, 1.5, LIGHT) + box(17, 19, 14, 6, 1.5, LIGHT)
    + box(17, 27, 14, 6, 1.5, LIGHT) + dot(30, 38, 2.2, '#7ddc9a'),
  san: box(6, 9, 36, 13, 3.5, AMBER) + box(6, 26, 36, 13, 3.5, AMBER)
    + dot(36, 15.5, 2.2, LIGHT) + dot(36, 32.5, 2.2, LIGHT)
    + box(11, 13.5, 20, 2.6, 1.3, LIGHT) + box(11, 30.5, 20, 2.6, 1.3, LIGHT),
  backup: ring(24, 25, 14, AMBER, 4)
    + dot(24, 25, 6, AMBER)
    + path('M 24 6 A 19 19 0 0 1 39 14', 'none', `stroke="${AMBER}" stroke-width="4" stroke-linecap="round"`)
    + path('M 40 8 L 40 17 L 31 17', 'none', `stroke="${AMBER}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"`),
  rack: box(13, 4, 22, 40, 3, DARK)
    + [10, 18, 26, 34].map((y) => box(17, y, 14, 5, 1.2, LIGHT)).join(''),

  // ---- many links
  router: box(5, 25, 38, 12, 5, BLUE)
    + line(15, 25, 11, 12) + line(33, 25, 37, 12)
    + dot(11, 11, 2.6, INK) + dot(37, 11, 2.6, INK)
    + [10, 18, 26, 34].map((x) => box(x, 29, 5, 4, 1, LIGHT)).join(''),
  switch: box(4, 19, 40, 15, 4, BLUE)
    + [8, 15, 22, 29, 36].map((x) => box(x, 25, 5, 4, 1, LIGHT)).join('')
    + path('M 4 12 L 12 12 L 9 8 M 44 12 L 36 12 L 39 8', 'none', `stroke="${BLUE}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"`),
  accessPoint: path('M 10 40 A 18 18 0 0 1 38 40', 'none', `stroke="${BLUE}" stroke-width="3" stroke-linecap="round"`)
    + path('M 16 40 A 11 11 0 0 1 32 40', 'none', `stroke="${BLUE}" stroke-width="3" stroke-linecap="round"`)
    + dot(24, 40, 4.2, BLUE) + box(12, 43, 24, 3, 1.5, DARK),
  modem: box(7, 22, 34, 16, 4, BLUE)
    + line(15, 22, 12, 12) + line(33, 22, 36, 12)
    + dot(14, 30, 2.2, '#7ddc9a') + dot(21, 30, 2.2, '#f2c14e') + dot(28, 30, 2.2, '#f2c14e')
    + box(12, 33, 24, 2.4, 1.2, LIGHT),
  loadBalancer: path('M 24 6 L 40 15 V 33 L 24 42 L 8 33 V 15 Z', BLUE)
    + path('M 16 24 H 32 M 24 16 V 32', 'none', `stroke="${WHITE}" stroke-width="3" stroke-linecap="round"`),
  patchPanel: box(4, 17, 40, 14, 3, BLUE)
    + [8, 14, 20, 27, 33, 39].map((x) => dot(x, 24, 2.4, LIGHT)).join('')
    + box(4, 33, 40, 3, 1.5, DARK),
  queue: box(6, 20, 36, 10, 5, BLUE) + box(6, 33, 36, 6, 3, BLUE) + box(6, 13, 36, 4, 2, BLUE),
  apiGateway: path('M 24 8 L 40 16 V 32 L 24 40 L 8 32 V 16 Z', 'none', `stroke="${BLUE}" stroke-width="3" stroke-linejoin="round"`)
    + box(15, 20, 18, 3, 1.5, BLUE) + box(15, 26, 12, 3, 1.5, BLUE),

  // ---- guards
  firewall: box(7, 15, 34, 22, 3, RED)
    + [11, 18, 25, 32].map((x) => line(x, 21, x, 31, WHITE, 2.2)).join('')
    + line(7, 26, 41, 26, WHITE, 2.2),
  ups: box(10, 12, 28, 28, 4, AMBER)
    + path('M 26 16 L 18 27 H 24 L 22 36 L 30 24 H 24 Z', WHITE)
    + line(16, 7, 16, 12, DARK, 2.6) + line(32, 7, 32, 12, DARK, 2.6),
  shield: path('M 24 6 L 38 12 V 24 C 38 33 32 39 24 42 C 16 39 10 33 10 24 V 12 Z', RED)
    + path('M 18 24 L 23 29 L 31 20', 'none', `stroke="${WHITE}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"`),

  // ---- endpoints
  workstation: box(8, 9, 26, 19, 3, TEAL) + box(11, 12, 20, 13, 1.5, LIGHT)
    + box(17, 28, 8, 3, 1.5, DARK) + box(11, 31, 20, 3, 1.5, DARK)
    + dot(37, 12, 2.6, INK),
  laptop: box(8, 10, 32, 20, 3, TEAL) + box(11, 13, 26, 14, 1.5, LIGHT)
    + path('M 4 32 H 44 L 41 38 H 7 Z', DARK),
  phone: box(16, 5, 16, 38, 4, TEAL) + box(18.5, 9, 11, 26, 2, LIGHT) + dot(24, 39, 2, WHITE),
  tablet: box(10, 7, 28, 34, 4, TEAL) + box(13, 11, 22, 24, 2, LIGHT) + dot(24, 38, 1.8, WHITE),
  tv: box(5, 9, 38, 24, 3, TEAL) + box(8, 12, 32, 18, 1.5, LIGHT)
    + path('M 18 36 H 30 L 33 42 H 15 Z', DARK),
  printer: box(14, 7, 20, 11, 2, DARK)
    + box(7, 18, 34, 17, 3.5, TEAL)
    + box(13, 30, 22, 12, 2, WHITE)
    + line(17, 34, 31, 34, INK, 2) + line(17, 38, 27, 38, INK, 2)
    + dot(36, 24, 2.2, '#7ddc9a'),
  camera: box(8, 16, 22, 14, 3, TEAL)
    + ring(36, 23, 6.5, INK, 3) + dot(36, 23, 2.6, INK)
    + box(18, 30, 6, 6, 1.5, DARK) + box(10, 36, 22, 4, 2, DARK),
  iot: box(17, 17, 14, 14, 3.5, TEAL)
    + path('M 12 24 A 12 12 0 0 1 24 12 M 36 24 A 12 12 0 0 0 24 36', 'none', `stroke="${TEAL}" stroke-width="2.6" stroke-linecap="round"`)
    + path('M 7 24 A 17 17 0 0 1 24 7 M 41 24 A 17 17 0 0 0 24 41', 'none', `stroke="${TEAL}" stroke-width="2.6" stroke-linecap="round" opacity="0.55"`),

  // ---- hosts made of software
  hypervisor: box(8, 7, 32, 20, 3, DARK)
    + box(12, 11, 10, 12, 2, LIGHT) + box(26, 11, 10, 12, 2, LIGHT)
    + line(24, 27, 24, 32, DARK, 2.4) + line(24, 32, 10, 32, DARK, 2.4) + line(24, 32, 38, 32, DARK, 2.4)
    + box(6, 32, 12, 9, 2, BLUE) + box(30, 32, 12, 9, 2, BLUE),
  vm: box(8, 10, 32, 28, 4, 'none').replace('fill="none"', `fill="none" stroke="${SLATE}" stroke-width="2.6" stroke-dasharray="5 4"`)
    + box(14, 16, 20, 12, 2, BLUE) + line(24, 28, 24, 32, SLATE, 2.4) + line(18, 32, 30, 32, SLATE, 2.4),
  container: box(7, 15, 16, 16, 2, BLUE) + box(25, 15, 16, 16, 2, BLUE)
    + box(7, 33, 16, 5, 1.5, DARK) + box(25, 33, 16, 5, 1.5, DARK)
    + line(15, 15, 15, 9, BLUE, 2) + line(33, 15, 33, 9, BLUE, 2) + line(9, 9, 39, 9, BLUE, 2),

  // ---- services
  web: ring(24, 24, 15, BLUE, 3) + line(24, 9, 24, 39, BLUE, 2.4)
    + path('M 24 9 A 15 15 0 0 1 24 39 A 15 15 0 0 1 24 9', 'none', `stroke="${BLUE}" stroke-width="2.4"`)
    + line(9, 24, 39, 24, BLUE, 2.4),
  mail: box(7, 13, 34, 22, 3, BLUE)
    + path('M 9 16 L 24 27 L 39 16', 'none', `stroke="${WHITE}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"`),
  fileShare: path('M 7 14 H 21 L 25 18 H 41 V 38 H 7 Z', AMBER)
    + path('M 7 22 H 41', 'none', `stroke="${WHITE}" stroke-width="2.4" opacity="0.8"`),
  backupDisk: ring(24, 24, 15, AMBER, 3.4) + dot(24, 24, 5, AMBER),
};

// The drawn icon for a type, or '' when there is none.
export function badgeSvg(type) {
  const inner = ICONS[type];
  if (!inner) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">${inner}</svg>`;
}
