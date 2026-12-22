/**
 * Check every interface translation against English, and that every message is used. Run with `pnpm check:locales`
 * (also part of `pnpm check` and CI). See CONTRIBUTING.md → "Translations".
 */
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { SUPPORTED_LANGUAGES } from '../src/core/i18n/languages';
import { chromeLocaleDirs, compareLocale, flattenMessages, type LocaleProblem, unusedKeys } from './lib/locales';

const root = resolve(import.meta.dirname, '..');
const readJson = async (path: string): Promise<unknown> => JSON.parse(await readFile(resolve(root, path), 'utf8'));

const problems: LocaleProblem[] = [];

const localeFiles = (await readdir(resolve(root, 'locales'))).filter((file) => file.endsWith('.json'));
const fileLanguages = new Set(localeFiles.map((file) => file.replace(/\.json$/, '')));
for (const language of SUPPORTED_LANGUAGES) {
  if (!fileLanguages.has(language)) {
    problems.push({ language, key: '-', message: `locales/${language}.json is missing` });
  }
}
for (const language of fileLanguages) {
  if (!(SUPPORTED_LANGUAGES as readonly string[]).includes(language)) {
    problems.push({
      language,
      key: '-',
      message: 'locale file exists but the language is not in SUPPORTED_LANGUAGES (src/core/i18n/languages.ts)',
    });
  }
}

const english = await readJson('locales/en.json');
for (const language of SUPPORTED_LANGUAGES) {
  if (language !== 'en' && fileLanguages.has(language)) {
    problems.push(...compareLocale(language, english, await readJson(`locales/${language}.json`)));
  }
}

// Messages nothing shows any more: remove them from every language.
const sourceFiles = (await readdir(resolve(root, 'src'), { recursive: true })).filter((file) => /\.tsx?$/.test(file));
const sources = await Promise.all(sourceFiles.map((file) => readFile(resolve(root, 'src', file), 'utf8')));
for (const key of unusedKeys(english, sources.join('\n'))) {
  problems.push({ language: 'all', key, message: 'not used anywhere in src/' });
}

// Manifest strings (name and description in the browser and the stores).
const englishManifest = await readJson('public/_locales/en/messages.json');
for (const language of SUPPORTED_LANGUAGES) {
  for (const dir of chromeLocaleDirs(language)) {
    const path = `public/_locales/${dir}/messages.json`;
    let messages: unknown;
    try {
      messages = await readJson(path);
    } catch {
      problems.push({ language, key: '-', message: `${path} is missing or invalid` });
      continue;
    }
    if (dir !== 'en') {
      problems.push(
        ...compareLocale(`${language} (${path})`, englishManifest, messages).filter(
          (problem) => !problem.key.endsWith('.description'),
        ),
      );
    }
    const description = flattenMessages(messages).get('extDescription.message');
    if (typeof description === 'string' && description.length > 132) {
      problems.push({ language, key: 'extDescription', message: 'store descriptions are limited to 132 characters' });
    }
  }
}

if (problems.length > 0) {
  console.error(`✖ ${problems.length} translation problem(s):`);
  for (const problem of problems) {
    console.error(`  [${problem.language}] ${problem.key}: ${problem.message}`);
  }
  process.exit(1);
}
console.log(`✔ ${SUPPORTED_LANGUAGES.length} languages, all translations complete and used.`);
