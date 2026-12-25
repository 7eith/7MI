import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
const assets = join(dist, 'assets');

// Budgets (gzip unless noted). Keep Phase 3 fast on car head units and mobile.
const BUDGETS = {
  entryJsGzip: 180 * 1024,
  entryCssGzip: 25 * 1024,
  initialTotalGzip: 200 * 1024,
  asyncChunkGzip: 60 * 1024,
  totalJsGzip: 220 * 1024,
  clipsCount: 6,
  clipsBytes: 100 * 1024,
};

function kb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function gzipSize(file) {
  return gzipSync(readFileSync(file), { level: 9 }).length;
}

const indexHtml = readFileSync(join(dist, 'index.html'), 'utf8');
const initialAssets = new Set();
for (const match of indexHtml.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)) {
  initialAssets.add(match[1]);
}

const entries = readdirSync(assets).map((name) => {
  const file = join(assets, name);
  const size = statSync(file).size;
  const gzip = name.endsWith('.js') || name.endsWith('.css') ? gzipSize(file) : 0;
  return { name: `assets/${name}`, size, gzip, isJs: name.endsWith('.js'), isCss: name.endsWith('.css') };
});

const failures = [];
const initialJs = entries.filter((entry) => entry.isJs && initialAssets.has(entry.name));
const initialCss = entries.filter((entry) => entry.isCss && initialAssets.has(entry.name));
const entryJsGzip = initialJs.reduce((sum, entry) => sum + entry.gzip, 0);
const entryCssGzip = initialCss.reduce((sum, entry) => sum + entry.gzip, 0);
const initialTotalGzip = entryJsGzip + entryCssGzip;
const asyncChunks = entries.filter((entry) => entry.isJs && !initialAssets.has(entry.name));
const maxAsync = asyncChunks.reduce((max, entry) => Math.max(max, entry.gzip), 0);
const totalJsGzip = entries.filter((entry) => entry.isJs).reduce((sum, entry) => sum + entry.gzip, 0);

if (entryJsGzip > BUDGETS.entryJsGzip) {
  failures.push(`entry JS gzip ${kb(entryJsGzip)} > ${kb(BUDGETS.entryJsGzip)}`);
}
if (entryCssGzip > BUDGETS.entryCssGzip) {
  failures.push(`entry CSS gzip ${kb(entryCssGzip)} > ${kb(BUDGETS.entryCssGzip)}`);
}
if (initialTotalGzip > BUDGETS.initialTotalGzip) {
  failures.push(`initial JS+CSS gzip ${kb(initialTotalGzip)} > ${kb(BUDGETS.initialTotalGzip)}`);
}
if (maxAsync > BUDGETS.asyncChunkGzip) {
  failures.push(`largest async chunk gzip ${kb(maxAsync)} > ${kb(BUDGETS.asyncChunkGzip)}`);
}
if (totalJsGzip > BUDGETS.totalJsGzip) {
  failures.push(`total JS gzip ${kb(totalJsGzip)} > ${kb(BUDGETS.totalJsGzip)}`);
}

if (entries.some((entry) => entry.name.endsWith('.lkd'))) {
  failures.push('.lkd clips must not be bundled into dist/assets');
}
const clipsDir = join(dist, 'oel', 'clips');
let clips = [];
try {
  clips = readdirSync(clipsDir).filter((name) => name.endsWith('.lkd'));
} catch {
  failures.push('dist/oel/clips directory is missing');
}
const clipsBytes = clips.reduce((sum, name) => sum + statSync(join(clipsDir, name)).size, 0);
if (clips.length > BUDGETS.clipsCount) {
  failures.push(`bundled clips count ${clips.length} > ${BUDGETS.clipsCount}`);
}
if (clipsBytes > BUDGETS.clipsBytes) {
  failures.push(`bundled clips size ${kb(clipsBytes)} > ${kb(BUDGETS.clipsBytes)}`);
}

console.log('Bundle budget report');
console.log(`  entry JS gzip          ${kb(entryJsGzip)} / ${kb(BUDGETS.entryJsGzip)}`);
console.log(`  entry CSS gzip         ${kb(entryCssGzip)} / ${kb(BUDGETS.entryCssGzip)}`);
console.log(`  initial JS+CSS gzip    ${kb(initialTotalGzip)} / ${kb(BUDGETS.initialTotalGzip)}`);
console.log(`  largest async chunk    ${kb(maxAsync)} / ${kb(BUDGETS.asyncChunkGzip)}`);
console.log(`  total JS gzip          ${kb(totalJsGzip)} / ${kb(BUDGETS.totalJsGzip)}`);
console.log(`  on-demand OEL clips    ${clips.length} file(s), ${kb(clipsBytes)}`);
console.log(`  initial assets         ${[...initialAssets].join(', ') || '(none)'}`);

if (failures.length > 0) {
  console.error('\nBudget failed:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nBundle budget OK.');
