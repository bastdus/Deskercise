import { SETTINGS_ROW_ID, settingsOf } from '@/core/schemas/keys';
import type { SettingsRow } from '@/core/schemas/rows';
import type { Settings } from '@/core/schemas/settings';
import type { ReadStore } from './store';

export async function readSettings(store: ReadStore): Promise<Settings | undefined> {
  const row = await store.get<SettingsRow>('settings', SETTINGS_ROW_ID);
  return row && settingsOf(row);
}
