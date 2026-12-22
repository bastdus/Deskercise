/**
 * Pure checks for translation files, used by scripts/check-locales.ts (and tested).
 * English (locales/en.json) is the reference every other language is compared to.
 */
export type LocaleTree = { [key: string]: string | LocaleTree };

export interface LocaleProblem {
  language: string;
  key: string;
  message: string;
}

/** Flatten nested messages into dotted keys: { a: { b: "x" } } → { "a.b": "x" }. */
export function flattenMessages(tree: unknown, prefix = ''): Map<string, unknown> {
  const flat = new Map<string, unknown>();
  if (typeof tree !== 'object' || tree === null || Array.isArray(tree)) {
    flat.set(prefix, tree);
    return flat;
  }
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      for (const [nestedKey, nestedValue] of flattenMessages(value, path)) {
        flat.set(nestedKey, nestedValue);
      }
    } else {
      flat.set(path, value);
    }
  }
  return flat;
}

/** The `{{placeholder}}` names used in a message, sorted. */
export function placeholdersOf(message: string): string[] {
  return [...message.matchAll(/\{\{\s*([\w.]+)\s*(?:,[^}]*)?\}\}/g)].map((match) => match[1] ?? '').sort();
}

/** i18next plural suffixes: a key `x_one` in English may be `x_few`/`x_many` elsewhere. */
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function pluralBase(key: string): string | null {
  return PLURAL_SUFFIX.test(key) ? key.replace(PLURAL_SUFFIX, '') : null;
}

export function compareLocale(language: string, reference: unknown, candidate: unknown): LocaleProblem[] {
  const problems: LocaleProblem[] = [];
  const expected = flattenMessages(reference);
  const actual = flattenMessages(candidate);
  const actualPluralBases = new Set([...actual.keys()].map(pluralBase).filter((base) => base !== null));

  for (const [key, englishValue] of expected) {
    const value = actual.get(key);
    if (value === undefined) {
      const base = pluralBase(key);
      if (base === null || !actualPluralBases.has(base)) {
        problems.push({ language, key, message: 'missing translation' });
      }
      continue;
    }
    if (typeof value !== 'string' || value.trim() === '') {
      problems.push({ language, key, message: 'must be a non-empty string' });
      continue;
    }
    if (typeof englishValue === 'string') {
      const expectedPlaceholders = placeholdersOf(englishValue).join(',');
      const actualPlaceholders = placeholdersOf(value).join(',');
      if (expectedPlaceholders !== actualPlaceholders) {
        problems.push({
          language,
          key,
          message: `placeholders differ from English: expected {{${expectedPlaceholders}}}, found {{${actualPlaceholders}}}`,
        });
      }
    }
  }

  const expectedPluralBases = new Set([...expected.keys()].map(pluralBase).filter((base) => base !== null));
  for (const key of actual.keys()) {
    if (expected.has(key)) {
      continue;
    }
    const base = pluralBase(key);
    if (base !== null && expectedPluralBases.has(base)) {
      continue;
    }
    problems.push({ language, key, message: 'unknown key (not in English)' });
  }
  return problems;
}

/**
 * Keys no source file mentions, neither in full nor through a template (`library.zones.${zone}`
 * covers every `library.zones.*`).
 */
export function unusedKeys(reference: unknown, sources: string): string[] {
  const prefixes = [...sources.matchAll(/`([a-zA-Z.]+\.)\$\{/g)].map((match) => match[1] ?? '');
  return [...flattenMessages(reference).keys()].filter((key) => {
    const name = pluralBase(key) ?? key;
    return !prefixes.some((prefix) => name.startsWith(prefix)) && !new RegExp(`['"\`]${name}['"\`]`).test(sources);
  });
}

/** Chrome `_locales` folder names for a language (`pt` covers both Portuguese variants). */
export function chromeLocaleDirs(language: string): string[] {
  return language === 'pt' ? ['pt_BR', 'pt_PT'] : [language];
}
