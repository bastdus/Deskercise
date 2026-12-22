import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isLanguagePreference,
  LANGUAGE_NATIVE_NAMES,
  resolveLanguage,
  SUPPORTED_LANGUAGES,
} from '@/core/i18n/languages';
import { Field, Select } from '@/ui/components/ui/field';
import { usePreferences } from '@/ui/preferences-context';
import { isThemePreference, THEME_PREFERENCES } from '@/ui/theme/theme';

/** Theme and language pickers. Native selects: accessible and keyboard-friendly by default. */
export function PreferencesForm() {
  const { t } = useTranslation();
  const { preferences, updatePreferences } = usePreferences();
  const themeId = useId();
  const languageId = useId();
  const browserLanguage = resolveLanguage('auto', navigator.languages);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id={themeId} label={t('preferences.theme.label')}>
        <Select
          id={themeId}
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
        </Select>
      </Field>
      <Field id={languageId} label={t('preferences.language.label')}>
        <Select
          id={languageId}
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
        </Select>
      </Field>
    </div>
  );
}
