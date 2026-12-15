import type { i18n as I18n } from 'i18next';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { resolveLanguage } from '@/core/i18n/languages';
import { setLanguage } from '@/i18n';
import {
  parseUiPreferences,
  UI_PREFERENCES_STORAGE_KEY,
  type UiPreferences,
  writeUiPreferences,
} from '@/ui/preferences';
import { applyTheme } from '@/ui/theme/theme';

interface PreferencesContextValue {
  preferences: UiPreferences;
  updatePreferences: (patch: Partial<UiPreferences>) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

interface PreferencesProviderProps {
  initial: UiPreferences;
  i18n: I18n;
  children: ReactNode;
}

/** Applies theme and language, persists them, and syncs them across open Deskercise pages. */
export function PreferencesProvider({ initial, i18n, children }: PreferencesProviderProps) {
  const [preferences, setPreferences] = useState(initial);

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
