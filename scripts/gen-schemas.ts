/**
 * Generate the public JSON Schemas into schemas/v1/ from the Zod schemas (`pnpm gen:schemas`).
 * With `--check` (CI, `pnpm check:schemas`), fail instead if the committed files are out of date.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { SCHEMA_VERSION } from '../src/core/schemas/envelope';
import { buildJsonSchemas, serializeJsonSchema } from './lib/json-schemas';

const check = process.argv.includes('--check');
const dir = resolve(import.meta.dirname, '..', 'schemas', `v${SCHEMA_VERSION}`);
const schemas = buildJsonSchemas();

if (check) {
  const stale: string[] = [];
  const existing = new Set((await readdir(dir).catch(() => [])).filter((file) => file.endsWith('.json')));
  for (const [file, schema] of schemas) {
    const current = await readFile(resolve(dir, file), 'utf8').catch(() => null);
    if (current !== serializeJsonSchema(schema)) {
      stale.push(file);
    }
    existing.delete(file);
  }
  stale.push(...[...existing].map((file) => `${file} (no longer generated)`));
  if (stale.length > 0) {
    console.error(`✖ JSON Schemas are out of date: ${stale.join(', ')}. Run \`pnpm gen:schemas\` and commit.`);
    process.exit(1);
  }
  console.log(`✔ ${schemas.size} JSON Schemas up to date.`);
} else {
  await mkdir(dir, { recursive: true });
  for (const [file, schema] of schemas) {
    await writeFile(resolve(dir, file), serializeJsonSchema(schema));
  }
  console.log(`✔ Wrote ${schemas.size} JSON Schemas to schemas/v${SCHEMA_VERSION}/.`);
}
