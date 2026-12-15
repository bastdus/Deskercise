import { isLanguagePreference, type LanguagePreference } from '@/core/i18n/languages';
import type { Settings } from '@/core/schemas/settings';
import { isThemePreference, type ThemePreference } from '@/ui/theme/theme';

/**
 * Page-side cache of the appearance preferences, read synchronously before the first
 * render so pages never flash the wrong theme or language. The settings stored in
 * IndexedDB stay the source of truth: when they change, this cache is updated.
 */
export interface UiPreferences {
  theme: ThemePreference;
  language: LanguagePreference;
}

export const DEFAULT_UI_PREFERENCES: UiPreferences = { theme: 'system', language: 'auto' };

export const UI_PREFERENCES_STORAGE_KEY = 'deskercise.ui-preferences';

export function parseUiPreferences(raw: string | null): UiPreferences {
  if (!raw) {
    return { ...DEFAULT_UI_PREFERENCES };
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) {
      return { ...DEFAULT_UI_PREFERENCES };
    }
    const record = value as Record<string, unknown>;
    return {
      theme: isThemePreference(record.theme) ? record.theme : DEFAULT_UI_PREFERENCES.theme,
      language: isLanguagePreference(record.language) ? record.language : DEFAULT_UI_PREFERENCES.language,
    };
  } catch {
    return { ...DEFAULT_UI_PREFERENCES };
  }
}

// The parameter is not called `storage`: WXT would then inject its own storage helper (~5 KB
// gzip) into every page, even with auto-imports off.
export function readUiPreferences(area: Pick<Storage, 'getItem'> = localStorage): UiPreferences {
  return parseUiPreferences(area.getItem(UI_PREFERENCES_STORAGE_KEY));
}

export function writeUiPreferences(preferences: UiPreferences, area: Pick<Storage, 'setItem'> = localStorage): void {
  area.setItem(UI_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
}

/** The appearance preferences stored in the settings (the source of truth). */
export function preferencesFromSettings(settings: Settings): UiPreferences {
  const { theme, language } = settings.general;
  return { theme, language: isLanguagePreference(language) ? language : 'auto' };
}

export function samePreferences(a: UiPreferences, b: UiPreferences): boolean {
  return a.theme === b.theme && a.language === b.language;
}
