import type { LocalDurableState } from '@/core/durability/restore';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import { getAggregate, getCarryOver, getTotals } from '../aggregates';
import { getMeta } from '../meta';
import type { DeskerciseDb } from '../schema';

/** What a mirror merge needs to know about the database (docs/STORAGE.md §7.3). */
export async function readDurableState(db: DeskerciseDb): Promise<LocalDurableState> {
  const [deviceId, totals, carryOver, streak, restoredActivity, badgeIds, milestoneIds, settingsRow] =
    await Promise.all([
      getMeta(db, 'deviceId'),
      getTotals(db),
      getCarryOver(db),
      getAggregate(db, 'streak'),
      getAggregate(db, 'restoredActivity'),
      db.achievements.toCollection().primaryKeys(),
      db.milestones.toCollection().primaryKeys(),
      db.settings.get(SETTINGS_ROW_ID),
    ]);
  let settings: LocalDurableState['settings'];
  if (settingsRow) {
    const { id: _id, ...rest } = settingsRow;
    settings = rest;
  }
  return {
    deviceId,
    totals,
    carryOver,
    streak,
    badgeIds,
    milestoneIds,
    settings,
    restoredActivity: restoredActivity ?? [],
  };
}
