import type { LocalDate } from '@/core/time/local-date';
import { getMeta } from '../meta';
import type { DeskerciseDb, TableName } from '../schema';
import { initializeDatabase } from './initialize';
import { type Builtins, seedBuiltins } from './seed';

/** What "Replace everything" empties: the user's data, not the device's identity or the jobs. */
export const USER_DATA_TABLES = [
  'settings',
  'exercises',
  'programs',
  'timeOff',
  'challenges',
  'sessions',
  'exerciseLogs',
  'dailySummaries',
  'xpEvents',
  'achievements',
  'milestones',
  'quests',
  'aggregates',
] as const satisfies readonly TableName[];

export const RESET_TABLES: readonly TableName[] = [...USER_DATA_TABLES, 'meta'];

export interface ResetContext {
  now: number;
  today: LocalDate;
  newDeviceId: () => string;
  builtins: Builtins & { defaultProgramIds: readonly string[] };
}

/**
 * Back to a fresh install, keeping the device id, the install date and the write sequence: empty
 * tables, default settings dated from the install (so a backup merged next replaces every
 * section), built-in content, empty aggregates. Runs inside a write unit holding `RESET_TABLES`.
 */
export async function resetUserData(db: DeskerciseDb, context: ResetContext): Promise<void> {
  for (const table of USER_DATA_TABLES) {
    await db.table(table).clear();
  }
  await db.meta.bulkDelete(['seedVersion', 'restoredFromMirrorAt', 'recoveryNotice']);
  const installedAt = (await getMeta(db, 'installedAt')) ?? context.now;
  await initializeDatabase(db, {
    now: installedAt,
    today: context.today,
    newDeviceId: context.newDeviceId,
    defaultProgramIds: context.builtins.defaultProgramIds,
  });
  await seedBuiltins(db, context.builtins);
}
