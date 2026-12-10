// FlowCraft Core: list markers for box and note text.
//
// The words stay plain text one line per entry; the marker is derived on the
// way out. That keeps lists editable, exportable and safe to round-trip, and
// leaves room for a rich-text editor on top without storing HTML.

export const LIST_STYLES = [
  ['', 'No list'],
  ['bullet', '• Bullets'],
  ['decimal', '1. 2. 3.'],
  ['lower-alpha', 'a. b. c.'],
  ['upper-alpha', 'A. B. C.'],
  ['lower-roman', 'i. ii. iii.'],
  ['upper-roman', 'I. II. III.'],
  ['padded', '01. 02. 03.'],
];

const ROMAN = [
  [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'],
  [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'],
  [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
];

export function romanNumeral(n) {
  let left = Math.max(1, Math.min(3999, Math.round(n)));
  let out = '';
  for (const [value, letters] of ROMAN) {
    while (left >= value) {
      out += letters;
      left -= value;
    }
  }
  return out;
}

export function alphaNumeral(n) {
  // 1 -> a, 26 -> z, 27 -> aa, 52 -> az, 53 -> ba …
  let left = Math.max(1, Math.round(n));
  let out = '';
  while (left > 0) {
    const at = (left - 1) % 26;
    out = String.fromCharCode(97 + at) + out;
    left = Math.floor((left - 1) / 26);
  }
  return out;
}

export function isListStyle(style) {
  return LIST_STYLES.some(([id]) => id === style);
}

// index is 0-based; the marker itself counts from 1 (and 01 for padded).
export function listMarker(style, index) {
  const n = Math.max(0, Math.round(index)) + 1;
  switch (style) {
    case 'bullet': return '• ';
    case 'decimal': return `${n}. `;
    case 'lower-alpha': return `${alphaNumeral(n)}. `;
    case 'upper-alpha': return `${alphaNumeral(n).toUpperCase()}. `;
    case 'lower-roman': return `${romanNumeral(n)}. `;
    case 'upper-roman': return `${romanNumeral(n).toUpperCase()}. `;
    case 'padded': return `${String(n).padStart(2, '0')}. `;
    default: return '';
  }
}

// One plain label line per entry, with the marker in front when a list is on.
export function listLines(text, style) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  if (!isListStyle(style)) return lines;
  return lines.map((line, i) => `${listMarker(style, i)}${line}`);
}
