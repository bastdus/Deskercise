import type { i18n as I18n } from 'i18next';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { resolveLanguage } from '@/core/i18n/languages';
import { readSettings } from '@/db/read/settings';
import { setLanguage } from '@/i18n';
import { sendCommand } from '@/messaging/client';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import {
  parseUiPreferences,
  preferencesFromSettings,
  samePreferences,
  UI_PREFERENCES_STORAGE_KEY,
  type UiPreferences,
  writeUiPreferences,
} from '@/ui/preferences';
import { applyTheme } from '@/ui/theme/theme';

interface PreferencesContextValue {
  preferences: UiPreferences;
  updatePreferences: (patch: Partial<UiPreferences>) => void;
}

const SETTINGS_TABLES = ['settings'] as const;

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

interface PreferencesProviderProps {
  initial: UiPreferences;
  i18n: I18n;
  children: ReactNode;
}

/**
 * Applies theme and language and keeps them in step with the settings in the database (the
 * source of truth, written by the background) and with the page cache in `localStorage`.
 */
export function PreferencesProvider({ initial, i18n, children }: PreferencesProviderProps) {
  const [preferences, setPreferences] = useState(initial);
  const settings = useDbQuery(SETTINGS_TABLES, readSettings, []);

  useEffect(() => {
    if (settings) {
      const stored = preferencesFromSettings(settings);
      setPreferences((previous) => (samePreferences(previous, stored) ? previous : stored));
    }
  }, [settings]);

  useEffect(() => applyTheme(preferences.theme), [preferences.theme]);

  useEffect(() => {
    const language = resolveLanguage(preferences.language, navigator.languages);
    let cancelled = false;
    void setLanguage(i18n, language).then(() => {
      if (!cancelled) {
        document.documentElement.lang = language;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [preferences.language, i18n]);

  useEffect(() => writeUiPreferences(preferences), [preferences]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === UI_PREFERENCES_STORAGE_KEY) {
        setPreferences(parseUiPreferences(event.newValue));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const updatePreferences = useCallback((patch: Partial<UiPreferences>) => {
    setPreferences((previous) => ({ ...previous, ...patch }));
    sendCommand('settings.update', { general: patch }).catch((error: unknown) => {
      // The page keeps the choice for this session; the stored settings are unchanged.
      console.error('Deskercise: could not save preferences', error);
    });
  }, []);

  const value = useMemo(() => ({ preferences, updatePreferences }), [preferences, updatePreferences]);
  return <PreferencesContext value={value}>{children}</PreferencesContext>;
}

export function usePreferences(): PreferencesContextValue {
  const value = useContext(PreferencesContext);
  if (!value) {
    throw new Error('usePreferences() must be used inside <PreferencesProvider>');
  }
  return value;
}
