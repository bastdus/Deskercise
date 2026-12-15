/**
 * Checks the gzip size of the JavaScript each page loads before its first render, against the
 * budgets in scripts/lib/bundle.ts. Run after a build: `pnpm build && pnpm check:bundle`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { initialScripts, PAGE_BUDGETS } from './lib/bundle';

const outputDir = process.argv[2] ?? '.output/chrome-mv3';
const pages = ['popup', 'options', 'session', 'onboarding', 'share'];
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

if (!existsSync(outputDir)) {
  console.error(`✖ ${outputDir} not found: run \`pnpm build\` first.`);
  process.exit(1);
}

/** Code that must never reach a page, with a way to recognise it in minified output. */
const FORBIDDEN = [
  { name: 'WXT storage helper (injected for a bare `storage` identifier)', marker: 'Invalid area "' },
  { name: 'Dexie (pages read IndexedDB directly)', marker: 'DexieError' },
];

let failed = false;
for (const page of pages) {
  const html = readFileSync(join(outputDir, `${page}.html`), 'utf8');
  const code = initialScripts(html).map((script) => readFileSync(join(outputDir, script)));
  const size = code.reduce((total, bytes) => total + gzipSync(bytes).length, 0);
  for (const { name, marker } of FORBIDDEN) {
    if (code.some((bytes) => bytes.includes(marker))) {
      console.error(`✖ ${page}: ${name}`);
      failed = true;
    }
  }
  const budget = PAGE_BUDGETS[page];
  const over = budget !== undefined && size > budget;
  failed ||= over;
  const status = budget === undefined ? '·' : over ? '✖' : '✔';
  console.log(
    `${status} ${page.padEnd(10)} ${kb(size).padStart(9)} gzip${budget === undefined ? '' : ` (budget ${kb(budget)})`}`,
  );
}
process.exit(failed ? 1 : 0);
