import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  isLanguagePreference,
  LANGUAGE_NATIVE_NAMES,
  resolveLanguage,
  SUPPORTED_LANGUAGES,
} from './languages';

describe('resolveLanguage', () => {
  it('uses a forced preference regardless of the browser', () => {
    expect(resolveLanguage('de', ['fr-FR', 'en'])).toBe('de');
  });

  it('follows the first supported browser language', () => {
    expect(resolveLanguage('auto', ['ja-JP', 'it-IT', 'fr'])).toBe('it');
  });

  it('matches on the primary subtag', () => {
    expect(resolveLanguage('auto', ['pt-BR'])).toBe('pt');
    expect(resolveLanguage('auto', ['de_CH'])).toBe('de');
    expect(resolveLanguage('auto', [' ES-mx '])).toBe('es');
  });

  it('falls back to English', () => {
    expect(resolveLanguage('auto', [])).toBe(DEFAULT_LANGUAGE);
    expect(resolveLanguage('auto', ['ja', 'zh-Hant'])).toBe('en');
  });
});

describe('language guards', () => {
  it('recognises supported languages only', () => {
    expect(isLanguage('fr')).toBe(true);
    expect(isLanguage('pt-BR')).toBe(false);
    expect(isLanguage(42)).toBe(false);
    expect(isLanguagePreference('auto')).toBe(true);
    expect(isLanguagePreference('xx')).toBe(false);
  });

  it('has a native name for every supported language', () => {
    for (const language of SUPPORTED_LANGUAGES) {
      expect(LANGUAGE_NATIVE_NAMES[language]).toBeTruthy();
    }
  });
});
