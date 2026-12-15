import i18next, { type i18n as I18n } from 'i18next';
import { DEFAULT_LANGUAGE, type Language, SUPPORTED_LANGUAGES } from '@/core/i18n/languages';
import en from '../../locales/en.json';

/**
 * Shared i18next setup, used by extension pages (through react-i18next) and by the
 * background (notification texts). English is bundled as the fallback; the other
 * languages are separate chunks loaded on demand, so a page only downloads its own.
 */
export type Messages = typeof en;

const loaders = import.meta.glob<Messages>(['../../locales/*.json', '!../../locales/en.json'], {
  import: 'default',
});

export async function loadMessages(language: Language): Promise<Messages> {
  if (language === DEFAULT_LANGUAGE) {
    return en;
  }
  const load = loaders[`../../locales/${language}.json`];
  if (!load) {
    throw new Error(`No locale file for "${language}"`);
  }
  return load();
}

export async function createI18n(language: Language): Promise<I18n> {
  const instance = i18next.createInstance();
  await instance.init({
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: [...SUPPORTED_LANGUAGES],
    resources: { [DEFAULT_LANGUAGE]: { translation: en } },
    // React already escapes text, and notifications are plain text.
    interpolation: { escapeValue: false },
  });
  await setLanguage(instance, language);
  return instance;
}

/** Load a language bundle if needed, then switch to it. */
export async function setLanguage(instance: I18n, language: Language): Promise<void> {
  if (!instance.hasResourceBundle(language, 'translation')) {
    instance.addResourceBundle(language, 'translation', await loadMessages(language));
  }
  await instance.changeLanguage(language);
}
