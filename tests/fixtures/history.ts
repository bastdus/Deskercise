/** Write a synthetic history (scripts/lib/dataset.ts) into a profile's database, in bulk. */

import type { BackgroundApp } from '@/background/app';
import { loadRules } from '@/background/rules';
import { importBatches } from '@/core/backup/batches';
import { type BackupData, emptyRows } from '@/core/backup/read';
import { setAggregate } from '@/db/aggregates';
import { getMeta } from '@/db/meta';
import type { DeskerciseDb } from '@/db/schema';
import { collectDataset, type DatasetEnd, type DatasetOptions, generateDataset } from '../../scripts/lib/dataset';
import { command } from './background';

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

/**
 * The same history, merged through the backup import (`import.begin` / `import.batch` /
 * `import.commit`), as a restored backup would be: every row validated again, summaries rebuilt.
 */
export async function importHistory(
  app: BackgroundApp,
  db: DeskerciseDb,
  options: HistoryOptions,
): Promise<{ rows: number; batches: number }> {
  const deviceId = (await getMeta(db, 'deviceId')) ?? '';
  const [exercises, programs] = await Promise.all([db.exercises.toArray(), db.programs.toArray()]);
  const { days, end } = collectDataset({
    ...options,
    deviceIds: [deviceId],
    exercises,
    programs,
    rules: loadRules().gamification,
  });
  const rows = emptyRows();
  for (const day of days) {
    rows.sessions.push(...day.sessions);
    rows.exerciseLogs.push(...day.exerciseLogs);
    rows.dailySummaries.push(...day.dailySummaries);
    rows.xpEvents.push(...day.xpEvents);
  }
  rows.timeOff.push(...end.timeOff);
  const data: BackupData = {
    source: 'backup',
    kind: 'full',
    exportedAt: 0,
    deviceId,
    settings: undefined,
    carryOver: {},
    rows,
    skipped: 0,
  };
  const total = Object.values(rows).reduce((sum, list) => sum + list.length, 0);
  const begun = await command(app, 'import.begin', { source: 'backup', kind: 'full', mode: 'merge', total });
  if (!begun.ok) {
    throw new Error(JSON.stringify(begun));
  }
  let batches = 0;
  for (const batch of importBatches(data)) {
    const sent = await command(app, 'import.batch', { jobId: begun.result.jobId, ...batch });
    if (!sent.ok) {
      throw new Error(JSON.stringify(sent));
    }
    batches++;
  }
  const done = await command(app, 'import.commit', { jobId: begun.result.jobId });
  if (!done.ok) {
    throw new Error(JSON.stringify(done));
  }
  return { rows: total, batches };
}
