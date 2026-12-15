import '@/ui/styles/globals.css';
import { type ComponentType, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { resolveLanguage } from '@/core/i18n/languages';
import { createI18n } from '@/i18n';
import { checkPageHealth } from '@/ui/health';
import { readUiPreferences } from '@/ui/preferences';
import { PreferencesProvider } from '@/ui/preferences-context';
import { applyTheme } from '@/ui/theme/theme';

/**
 * Mount a Deskercise page: theme and language are applied before the first render so nothing
 * flashes. The startup check runs at the same time as the language loads; if the database
 * cannot be used, the recovery screen is shown instead of the page.
 */
export async function mountPage(Page: ComponentType): Promise<void> {
  const preferences = readUiPreferences();
  applyTheme(preferences.theme)();
  const language = resolveLanguage(preferences.language, navigator.languages);
  const [i18n, health] = await Promise.all([createI18n(language), checkPageHealth()]);
  // Rarely needed, so loaded on demand: it stays out of every page's initial bundle.
  const content = health.ok ? (
    <Page />
  ) : (
    await import('@/ui/recovery/RecoveryScreen').then(({ RecoveryScreen }) => <RecoveryScreen health={health} />)
  );
  document.documentElement.lang = language;

  const container = document.getElementById('root');
  if (!container) {
    throw new Error('Missing #root element');
  }
  createRoot(container).render(
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider initial={preferences} i18n={i18n}>
          {content}
        </PreferencesProvider>
      </I18nextProvider>
    </StrictMode>,
  );
}
