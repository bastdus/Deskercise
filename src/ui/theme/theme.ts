export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = 'light' | 'dark';

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (THEME_PREFERENCES as readonly string[]).includes(value);
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (preference === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return preference;
}

const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * Apply a theme preference to the document and keep following the system while the
 * preference is "system". Returns a function that stops listening.
 */
export function applyTheme(preference: ThemePreference, root: HTMLElement = document.documentElement): () => void {
  const media = window.matchMedia(DARK_QUERY);
  const update = () => {
    const theme = resolveTheme(preference, media.matches);
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
  };
  update();
  if (preference !== 'system') {
    return () => {};
  }
  media.addEventListener('change', update);
  return () => media.removeEventListener('change', update);
}
