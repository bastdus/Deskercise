/**
 * Synthetic history for performance tests (docs/STORAGE.md §10).
 *
 *   pnpm gen:dataset --profile power --years 10 --devices 2 --seed 42 [--detail 12|all] [--out file.ndjson]
 *
 * Without --out, prints the row counts. With it, writes one JSON row per line:
 * `{"table":"sessions","row":{…}}`, streamed, so the 700k-row pre-rollup history fits in memory.
 */
import { createWriteStream } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { BuiltinProgramFileSchema } from '../src/core/schemas/content';
import { ExerciseFileSchema } from '../src/core/schemas/envelope';
import { GamificationRulesSchema } from '../src/core/schemas/rules';
import { type DatasetOptions, generateDataset, PROFILES, type ProfileName } from './lib/dataset';

const root = resolve(import.meta.dirname, '..');
const { values } = parseArgs({
  options: {
    profile: { type: 'string', default: 'power' },
    years: { type: 'string', default: '10' },
    devices: { type: 'string', default: '2' },
    seed: { type: 'string', default: '42' },
    detail: { type: 'string', default: 'all' },
    today: { type: 'string', default: '2026-12-15' },
    out: { type: 'string' },
  },
});

if (!(values.profile in PROFILES)) {
  console.error(`✖ Unknown profile "${values.profile}". Use one of: ${Object.keys(PROFILES).join(', ')}.`);
  process.exit(1);
}

async function readJsonDir(dir: string): Promise<unknown[]> {
  const names = (await readdir(resolve(root, dir))).filter((name) => name.endsWith('.json')).sort();
  return Promise.all(names.map(async (name) => JSON.parse(await readFile(resolve(root, dir, name), 'utf8'))));
}

const options: DatasetOptions = {
  profile: values.profile as ProfileName,
  years: Number(values.years),
  devices: Number(values.devices),
  seed: Number(values.seed),
  today: values.today,
  detailMonths: values.detail === 'all' ? 'all' : Number(values.detail),
  exercises: (await readJsonDir('data/exercises')).map((raw) => ExerciseFileSchema.parse(raw).data.exercise),
  programs: (await readJsonDir('data/programs')).map((raw) => BuiltinProgramFileSchema.parse(raw).data.program),
  rules: GamificationRulesSchema.parse(
    JSON.parse(await readFile(resolve(root, 'data/rules/gamification.json'), 'utf8')),
  ),
};

const started = performance.now();
const out = values.out ? createWriteStream(resolve(values.out)) : undefined;
const write = async (table: string, row: unknown) => {
  if (out && !out.write(`${JSON.stringify({ table, row })}\n`)) {
    await new Promise((done) => out.once('drain', done));
  }
};

const iterator = generateDataset(options);
let step = iterator.next();
while (!step.done) {
  for (const table of ['sessions', 'exerciseLogs', 'dailySummaries', 'xpEvents'] as const) {
    for (const row of step.value[table]) {
      await write(table, row);
    }
  }
  step = iterator.next();
}
const end = step.value;
for (const range of end.timeOff) {
  await write('timeOff', range);
}
await write('aggregates', { key: 'totals', value: end.totals });
await write('aggregates', { key: 'streak', value: end.streak });
await new Promise<void>((done) => (out ? out.end(done) : done()));

const total = Object.values(end.counts).reduce((sum, count) => sum + count, 0);
console.log(
  `✔ ${options.profile}, ${options.years} years, ${options.devices} devices, seed ${options.seed}, detail ${values.detail}`,
);
for (const [table, count] of Object.entries(end.counts)) {
  console.log(`  ${table.padEnd(15)} ${count.toLocaleString('en').padStart(9)}`);
}
console.log(
  `  ${'total'.padEnd(15)} ${total.toLocaleString('en').padStart(9)} rows in ${((performance.now() - started) / 1000).toFixed(1)} s`,
);
if (values.out) {
  console.log(`  written to ${values.out}`);
}
