import { describe, expect, it } from 'vitest';
import { DEFAULT_UI_PREFERENCES, parseUiPreferences, readUiPreferences, writeUiPreferences } from './preferences';
import { resolveTheme } from './theme/theme';

describe('parseUiPreferences', () => {
  it('returns defaults for empty or broken values', () => {
    expect(parseUiPreferences(null)).toEqual(DEFAULT_UI_PREFERENCES);
    expect(parseUiPreferences('not json')).toEqual(DEFAULT_UI_PREFERENCES);
    expect(parseUiPreferences('42')).toEqual(DEFAULT_UI_PREFERENCES);
  });

  it('keeps valid values and replaces invalid ones', () => {
    expect(parseUiPreferences('{"theme":"dark","language":"de"}')).toEqual({ theme: 'dark', language: 'de' });
    expect(parseUiPreferences('{"theme":"purple","language":"xx"}')).toEqual(DEFAULT_UI_PREFERENCES);
  });

  it('round-trips through storage', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };
    writeUiPreferences({ theme: 'light', language: 'pt' }, storage);
    expect(readUiPreferences(storage)).toEqual({ theme: 'light', language: 'pt' });
  });
});

describe('resolveTheme', () => {
  it('follows the system only when asked to', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});
