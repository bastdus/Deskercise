import type { Settings } from './settings';

/**
 * Fixed keys shared by the background and the pages. Kept free of Zod so pages that only read
 * the database do not bundle the schemas.
 */
export const SETTINGS_ROW_ID = 'settings';

/** The settings held by their database row: everything but its key. */
export function settingsOf({ id: _id, ...settings }: Settings & { id: string }): Settings {
  return settings;
}
