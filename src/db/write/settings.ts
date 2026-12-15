import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import { type Settings, SettingsSchema, type SettingsSection } from '@/core/schemas/settings';
import type { DeskerciseDb } from '../schema';

/**
 * Fields to change, section by section; `''` clears an optional text field (no setting accepts an
 * empty text; `null` is a value for some fields, such as no lunch break). `updatedAt` is set by the write.
 */
export type SettingsPatch = {
  [S in SettingsSection]?: { [F in keyof Omit<Settings[S], 'updatedAt'>]?: Settings[S][F] | '' };
};

export class SettingsNotFoundError extends Error {
  override readonly name = 'SettingsNotFoundError';
}

/**
 * Apply a patch: each touched section gets `updatedAt = now`, so browser sync and backup merges
 * resolve conflicts per section. The result is validated as a whole (throws a ZodError).
 * Runs inside a write unit (tables: settings).
 */
export async function updateSettings(db: DeskerciseDb, patch: SettingsPatch, now: number): Promise<Settings> {
  const row = await db.settings.get(SETTINGS_ROW_ID);
  if (!row) {
    throw new SettingsNotFoundError('Settings are missing');
  }
  const { id: _id, ...current } = row;
  const next: Record<string, unknown> = { ...current };
  for (const [section, fields] of Object.entries(patch)) {
    if (fields && section in current) {
      const merged: Record<string, unknown> = { ...current[section as SettingsSection], ...fields, updatedAt: now };
      // An empty text clears an optional field (a nickname, a Mastodon instance).
      for (const [field, value] of Object.entries(fields)) {
        if (value === '') {
          delete merged[field];
        }
      }
      next[section] = merged;
    }
  }
  const settings = SettingsSchema.parse(next);
  await db.settings.put({ id: SETTINGS_ROW_ID, ...settings });
  return settings;
}
