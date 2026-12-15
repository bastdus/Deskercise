import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isLanguagePreference,
  LANGUAGE_NATIVE_NAMES,
  resolveLanguage,
  SUPPORTED_LANGUAGES,
} from '@/core/i18n/languages';
import { usePreferences } from '@/ui/preferences-context';
import { isThemePreference, THEME_PREFERENCES } from '@/ui/theme/theme';

const selectClassName =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';

/** Theme and language pickers. Native selects: accessible and keyboard-friendly by default. */
export function PreferencesForm() {
  const { t } = useTranslation();
  const { preferences, updatePreferences } = usePreferences();
  const themeId = useId();
  const languageId = useId();
  const browserLanguage = resolveLanguage('auto', navigator.languages);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={themeId} className="font-medium text-sm">
          {t('preferences.theme.label')}
        </label>
        <select
          id={themeId}
          className={selectClassName}
          value={preferences.theme}
          onChange={(event) => {
            const theme = event.target.value;
            if (isThemePreference(theme)) {
              updatePreferences({ theme });
            }
          }}
        >
          {THEME_PREFERENCES.map((theme) => (
            <option key={theme} value={theme}>
              {t(`preferences.theme.${theme}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={languageId} className="font-medium text-sm">
          {t('preferences.language.label')}
        </label>
        <select
          id={languageId}
          className={selectClassName}
          value={preferences.language}
          onChange={(event) => {
            const language = event.target.value;
            if (isLanguagePreference(language)) {
              updatePreferences({ language });
            }
          }}
        >
          <option value="auto">
            {t('preferences.language.auto', { language: LANGUAGE_NATIVE_NAMES[browserLanguage] })}
          </option>
          {SUPPORTED_LANGUAGES.map((language) => (
            <option key={language} value={language} lang={language}>
              {LANGUAGE_NATIVE_NAMES[language]}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
