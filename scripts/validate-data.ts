/**
 * Validate the built-in content in data/ (`pnpm check:data`, also part of `pnpm check` and CI).
 * See docs/CONTENT_GUIDE.md.
 */
import { readdir, readFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { SUPPORTED_LANGUAGES } from '../src/core/i18n/languages';
import { type ContentFile, validateContent } from './lib/content';

const root = resolve(import.meta.dirname, '..');
const entries = await readdir(resolve(root, 'data'), { recursive: true, withFileTypes: true });
const files: ContentFile[] = [];
for (const entry of entries.filter((item) => item.isFile())) {
  const absolute = resolve(entry.parentPath, entry.name);
  const path = relative(root, absolute).split(sep).join('/');
  try {
    files.push({ path, json: JSON.parse(await readFile(absolute, 'utf8')) });
  } catch (error) {
    files.push({ path, json: undefined });
    console.error(`✖ ${path}: invalid JSON (${(error as Error).message})`);
    process.exitCode = 1;
  }
}

const report = validateContent(files, SUPPORTED_LANGUAGES);
for (const problem of report.problems) {
  console.error(`✖ ${problem.path}: ${problem.message}`);
}
if (report.problems.length > 0 || process.exitCode === 1) {
  console.error(`\n${report.problems.length} problem(s) in data/. See docs/CONTENT_GUIDE.md.`);
  process.exit(1);
}
console.log(
  `✔ ${report.exercises.length} exercises and ${report.programs.length} programs, valid and translated into ${SUPPORTED_LANGUAGES.length} languages.`,
);
