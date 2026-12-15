import { EMPTY_TOTALS, initialStreak } from '@/core/schemas/aggregates';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import { createDefaultSettings } from '@/core/schemas/settings';
import type { LocalDate } from '@/core/time/local-date';
import { getAggregate, setAggregate } from '../aggregates';
import { getMeta, setMeta } from '../meta';
import type { DeskerciseDb, TableName } from '../schema';

export interface InitializeContext {
  now: number;
  today: LocalDate;
  newDeviceId: () => string;
  /** Built-in programs active by default. */
  defaultProgramIds: readonly string[];
}

export const INITIALIZE_TABLES: readonly TableName[] = ['meta', 'settings', 'aggregates'];

/**
 * Give a new database its device id, default settings and empty aggregates. Idempotent: only
 * what is missing is created. Runs inside a write unit.
 */
export async function initializeDatabase(db: DeskerciseDb, context: InitializeContext): Promise<void> {
  if ((await getMeta(db, 'deviceId')) === undefined) {
    await setMeta(db, 'deviceId', context.newDeviceId());
    await setMeta(db, 'installedAt', context.now);
  }
  if ((await db.settings.get(SETTINGS_ROW_ID)) === undefined) {
    await db.settings.put({ id: SETTINGS_ROW_ID, ...createDefaultSettings(context.now, context.defaultProgramIds) });
  }
  if ((await getAggregate(db, 'totals')) === undefined) {
    await setAggregate(db, 'totals', EMPTY_TOTALS);
  }
  if ((await getAggregate(db, 'streak')) === undefined) {
    await setAggregate(db, 'streak', initialStreak(context.today));
  }
}
