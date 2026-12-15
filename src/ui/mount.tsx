import '@/ui/styles/globals.css';
import { type ComponentType, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { resolveLanguage } from '@/core/i18n/languages';
import { createI18n } from '@/i18n';
import { readUiPreferences } from '@/ui/preferences';
import { PreferencesProvider } from '@/ui/preferences-context';
import { applyTheme } from '@/ui/theme/theme';

/**
 * Mount a Deskercise page: theme and language are applied before the first render
 * so nothing flashes, then the page renders inside the shared providers.
 */
export async function mountPage(Page: ComponentType): Promise<void> {
  const preferences = readUiPreferences();
  applyTheme(preferences.theme)();
  const language = resolveLanguage(preferences.language, navigator.languages);
  const i18n = await createI18n(language);
  document.documentElement.lang = language;

  const container = document.getElementById('root');
  if (!container) {
    throw new Error('Missing #root element');
  }
  createRoot(container).render(
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider initial={preferences} i18n={i18n}>
          <Page />
        </PreferencesProvider>
      </I18nextProvider>
    </StrictMode>,
  );
}
