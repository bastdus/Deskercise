import type { LocalDurableState } from '@/core/durability/restore';
import { SETTINGS_ROW_ID, settingsOf } from '@/core/schemas/keys';
import { getAggregate, getCarryOver, getTotals } from '../aggregates';
import { getMeta } from '../meta';
import type { DeskerciseDb } from '../schema';

/** What a mirror merge needs to know about the database (docs/STORAGE.md §7.3). */
export async function readDurableState(db: DeskerciseDb): Promise<LocalDurableState> {
  const [deviceId, totals, carryOver, restoredActivity, settingsRow] = await Promise.all([
    getMeta(db, 'deviceId'),
    getTotals(db),
    getCarryOver(db),
    getAggregate(db, 'restoredActivity'),
    db.settings.get(SETTINGS_ROW_ID),
  ]);
  return {
    deviceId,
    totals,
    carryOver,
    settings: settingsRow && settingsOf(settingsRow),
    restoredActivity: restoredActivity ?? [],
  };
}
