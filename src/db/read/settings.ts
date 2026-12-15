import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import type { SettingsRow } from '@/core/schemas/rows';
import type { Settings } from '@/core/schemas/settings';
import type { ReadStore } from './store';

export async function readSettings(store: ReadStore): Promise<Settings | undefined> {
  const row = await store.get<SettingsRow>('settings', SETTINGS_ROW_ID);
  if (!row) {
    return undefined;
  }
  const { id: _id, ...settings } = row;
  return settings;
}
