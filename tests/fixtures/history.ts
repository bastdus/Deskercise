/** Write a synthetic history (scripts/lib/dataset.ts) into a profile's database, in bulk. */
import { loadRules } from '@/background/rules';
import { setAggregate } from '@/db/aggregates';
import { getMeta } from '@/db/meta';
import type { DeskerciseDb } from '@/db/schema';
import { type DatasetEnd, type DatasetOptions, generateDataset } from '../../scripts/lib/dataset';

export type HistoryOptions = Pick<
  DatasetOptions,
  'profile' | 'years' | 'devices' | 'seed' | 'today' | 'detailMonths'
> & {
  timeZone: string;
};

/** The app's own device is the dataset's first device; totals and the streak are written too. */
export async function seedHistory(db: DeskerciseDb, options: HistoryOptions): Promise<DatasetEnd> {
  const deviceId = (await getMeta(db, 'deviceId')) ?? '';
  const [exercises, programs] = await Promise.all([db.exercises.toArray(), db.programs.toArray()]);
  const iterator = generateDataset({
    ...options,
    deviceIds: [deviceId],
    exercises,
    programs,
    rules: loadRules().gamification,
  });
  const pending = {
    sessions: [] as unknown[],
    exerciseLogs: [] as unknown[],
    dailySummaries: [] as unknown[],
    xpEvents: [] as unknown[],
  };
  const flush = async () => {
    await db.transaction('rw', [db.sessions, db.exerciseLogs, db.dailySummaries, db.xpEvents], async () => {
      await db.sessions.bulkPut(pending.sessions as never[]);
      await db.exerciseLogs.bulkPut(pending.exerciseLogs as never[]);
      await db.dailySummaries.bulkPut(pending.dailySummaries as never[]);
      await db.xpEvents.bulkPut(pending.xpEvents as never[]);
    });
    for (const rows of Object.values(pending)) {
      rows.length = 0;
    }
  };
  let step = iterator.next();
  while (!step.done) {
    pending.sessions.push(...step.value.sessions);
    pending.exerciseLogs.push(...step.value.exerciseLogs);
    pending.dailySummaries.push(...step.value.dailySummaries);
    pending.xpEvents.push(...step.value.xpEvents);
    if (pending.exerciseLogs.length > 20_000) {
      await flush();
    }
    step = iterator.next();
  }
  await flush();
  const end = step.value;
  await db.timeOff.bulkPut(end.timeOff);
  await setAggregate(db, 'totals', end.totals);
  await setAggregate(db, 'streak', end.streak);
  return end;
}
