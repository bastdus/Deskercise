/**
 * Interface languages. To add one: add it here, add `locales/<code>.json`, add
 * `public/_locales/<chrome_code>/messages.json`, then run `pnpm check`.
 * See CONTRIBUTING.md → "Translations".
 */
export const SUPPORTED_LANGUAGES = ['en', 'fr', 'es', 'it', 'de', 'pt'] as const;

export type Language = (typeof SUPPORTED_LANGUAGES)[number];

/** A user's choice: follow the browser, or force a language. */
export type LanguagePreference = 'auto' | Language;

export const DEFAULT_LANGUAGE: Language = 'en';

/** Language names written in their own language, so everyone can find theirs. */
export const LANGUAGE_NATIVE_NAMES: Readonly<Record<Language, string>> = {
  en: 'English',
  fr: 'Français',
  es: 'Español',
  it: 'Italiano',
  de: 'Deutsch',
  pt: 'Português',
};

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

export function isLanguagePreference(value: unknown): value is LanguagePreference {
  return value === 'auto' || isLanguage(value);
}

/**
 * Pick the interface language.
 *
 * A forced preference wins. Otherwise the first browser language whose primary subtag we
 * support is used (`pt-BR` → `pt`, `de-CH` → `de`), falling back to English.
 */
export function resolveLanguage(preference: LanguagePreference, browserLanguages: readonly string[]): Language {
  if (preference !== 'auto') {
    return preference;
  }
  for (const tag of browserLanguages) {
    const primary = tag.trim().toLowerCase().split(/[-_]/)[0];
    if (isLanguage(primary)) {
      return primary;
    }
  }
  return DEFAULT_LANGUAGE;
}
