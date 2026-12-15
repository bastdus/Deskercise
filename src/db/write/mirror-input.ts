import type { CriticalStateInput } from '@/core/durability/critical-state';
import { ACTIVITY_DAYS } from '@/core/durability/critical-state';
import { initialStreak } from '@/core/schemas/aggregates';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import { addDays, type LocalDate } from '@/core/time/local-date';
import { getAggregate, getCarryOver, getTotals } from '../aggregates';
import { getMetaValues } from '../meta';
import type { DeskerciseDb } from '../schema';

/**
 * Everything the critical-state mirror is built from, read in one read-only transaction.
 * Returns undefined when the database is not initialised yet.
 */
export async function readMirrorInput(
  db: DeskerciseDb,
  now: number,
  today: LocalDate,
): Promise<CriticalStateInput | undefined> {
  return db.transaction(
    'r',
    ['meta', 'settings', 'aggregates', 'dailySummaries', 'achievements', 'milestones'],
    async () => {
      const [meta, settingsRow, totals, carryOver, streak, restoredActivity, summaries, badges, milestones] =
        await Promise.all([
          getMetaValues(db, ['deviceId', 'writeSeq', 'lastBackupAt']),
          db.settings.get(SETTINGS_ROW_ID),
          getTotals(db),
          getCarryOver(db),
          getAggregate(db, 'streak'),
          getAggregate(db, 'restoredActivity'),
          db.dailySummaries
            .where('localDate')
            .between(addDays(today, 1 - ACTIVITY_DAYS), today, true, true)
            .toArray(),
          db.achievements.toCollection().primaryKeys(),
          db.milestones.toCollection().primaryKeys(),
        ]);
      if (meta.deviceId === undefined || !settingsRow) {
        return undefined;
      }
      const { id: _id, ...settings } = settingsRow;
      const activeDates = new Set(restoredActivity ?? []);
      for (const summary of summaries) {
        if (summary.counted > 0) {
          activeDates.add(summary.localDate);
        }
      }
      return {
        deviceId: meta.deviceId,
        writeSeq: meta.writeSeq ?? 0,
        now,
        today,
        totals,
        carryOver,
        streak: streak ?? initialStreak(today),
        activeDates,
        badges,
        milestones,
        settings,
        lastBackupAt: meta.lastBackupAt,
      };
    },
  );
}
