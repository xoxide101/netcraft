// Copy the Wiregasm engine from node_modules into assets/wiregasm, where the
// page fetches it. Run after `npm install @goodtools/wiregasm`.
//
//   npm run fetch-wiregasm
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const pkg = join(root, 'node_modules', '@goodtools', 'wiregasm');
const out = join(root, 'assets', 'wiregasm');

if (!existsSync(pkg)) {
  console.error('@goodtools/wiregasm is not installed. Run: npm install @goodtools/wiregasm');
  process.exit(1);
}
mkdirSync(out, { recursive: true });

const files = [
  ['dist/wiregasm.js', 'wiregasm.js'],
  ['dist/wiregasm.wasm', 'wiregasm.wasm'],
  ['dist/wiregasm.data', 'wiregasm.data'],
  ['LICENSE', 'LICENSE'],
];
for (const [from, to] of files) {
  const src = join(pkg, from);
  if (!existsSync(src)) {
    console.error(`missing: ${src}`);
    process.exit(1);
  }
  copyFileSync(src, join(out, to));
  const kb = Math.round(statSync(src).size / 1024);
  console.log(`${to}  ${kb} kB`);
}
console.log(`\nThe engine is in ${out}`);
