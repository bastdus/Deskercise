import i18next, { type i18n as I18n } from 'i18next';
import { type Language, SUPPORTED_LANGUAGES } from '@/core/i18n/languages';
import type en from '../../locales/en.json';

/**
 * Shared i18next setup, used by extension pages (through react-i18next) and by the
 * background (notification texts). Every language, English included, is a separate chunk
 * loaded on demand, so a page only downloads the one it shows. `pnpm check:locales` keeps
 * every file complete, which is why no fallback language is loaded alongside.
 */
export type Messages = typeof en;

const loaders = import.meta.glob<Messages>('../../locales/*.json', { import: 'default' });

export async function loadMessages(language: Language): Promise<Messages> {
  const load = loaders[`../../locales/${language}.json`];
  if (!load) {
    throw new Error(`No locale file for "${language}"`);
  }
  return load();
}

export async function createI18n(language: Language): Promise<I18n> {
  const instance = i18next.createInstance();
  await instance.init({
    lng: language,
    fallbackLng: false,
    supportedLngs: [...SUPPORTED_LANGUAGES],
    resources: { [language]: { translation: await loadMessages(language) } },
    // React already escapes text, and notifications are plain text.
    interpolation: { escapeValue: false },
  });
  return instance;
}

/** Load a language bundle if needed, then switch to it. */
export async function setLanguage(instance: I18n, language: Language): Promise<void> {
  if (!instance.hasResourceBundle(language, 'translation')) {
    instance.addResourceBundle(language, 'translation', await loadMessages(language));
  }
  await instance.changeLanguage(language);
}
