import { applyBonus, applySummaryChange } from '@/core/aggregates/totals';
import { batchSize, type ImportBatch } from '@/core/backup/batches';
import { earlierRow, keptSummary, mergeCarryOver, mergeQuest, mergeSettings, newerRow } from '@/core/backup/merge';
import type { AchievementUnlock, ExerciseLog, Milestone, QuestInstance, Session } from '@/core/schemas/history';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import type { Challenge, Exercise, Program, TimeOff } from '@/core/schemas/library';
import type { ExerciseRow, ProgramRow } from '@/core/schemas/rows';
import type { DailySummary } from '@/core/schemas/summary';
import { type LocalDate, localDateOf } from '@/core/time/local-date';
import { getCarryOver, getTotals, setAggregate } from '@/db/aggregates';
import { getMeta } from '@/db/meta';
import type { JobRow, TableName } from '@/db/schema';
import { RESET_TABLES } from '@/db/write/reset';
import { CommandFailure } from '@/messaging/server';
import type { BackgroundContext } from './context';
import { PROGRESS_TABLES, type Progress } from './progress';

/** Every table a batch reads or writes. */
export const IMPORT_TABLES: readonly TableName[] = [
  ...PROGRESS_TABLES,
  'programs',
  'challenges',
  'achievements',
  'milestones',
  'quests',
  'jobs',
  'meta',
];
const FINISH_TABLES: readonly TableName[] = [...PROGRESS_TABLES, 'jobs', 'meta'];

/** An import whose page stopped sending batches for this long is finished as cancelled. */
export const STALE_IMPORT_MS = 30 * 60_000;

export interface ImportTally {
  added: number;
  updated: number;
}

export type ImportMode = 'merge' | 'replace';

/** What an import job row keeps in `cursor` (pages read it to warn about an unfinished replace). */
export interface ImportCursor extends ImportTally {
  source: 'backup' | 'rescue';
  kind: 'full' | 'incremental';
  mode: ImportMode;
}

export interface ImportBegin {
  source: ImportCursor['source'];
  kind: ImportCursor['kind'];
  mode: ImportMode;
  total: number;
}

/** What `mergeById` needs from a Dexie table. */
interface RowTable<L> {
  bulkGet(keys: string[]): PromiseLike<(L | undefined)[]>;
  bulkPut(rows: readonly L[]): PromiseLike<unknown>;
}

const dayKey = (row: { localDate: LocalDate; deviceId: string }) => `${row.localDate}|${row.deviceId}`;

/**
 * Merging a backup (docs/JSON_FORMAT.md §5, docs/STORAGE.md §5), batch by batch. Each batch is one
 * write unit that leaves summaries and totals consistent, so a closed page or a stopped worker
 * loses nothing: merging is idempotent, the same file can simply be imported again. Finishing
 * (done, cancelled, or abandoned) folds the streak again over the whole history.
 */
export function createBackupImport(
  { db, clock, newId, commit }: BackgroundContext,
  progress: Progress,
  /** Back to a fresh install, inside the current write unit (`RESET_TABLES`). */
  resetUserData: () => Promise<void>,
) {
  const today = () => localDateOf(clock.now(), clock.timeZone());

  async function runningJob(jobId: string): Promise<JobRow> {
    const job = await db.jobs.get(jobId);
    if (job?.kind !== 'import' || job.state !== 'running') {
      throw new CommandFailure({ code: 'invalid', messageKey: 'errors.importStopped' });
    }
    return job;
  }

  /**
   * Start an import. "Replace everything" empties the user's data here, in the same write unit
   * (the page downloaded a safety backup first): from then on the import can be resumed by
   * importing the file again, not cancelled.
   */
  async function begin(input: ImportBegin, opId?: string) {
    return commit(
      input.mode === 'replace' ? [...RESET_TABLES, 'jobs'] : ['jobs'],
      async () => {
        const now = clock.now();
        // An import left running by a closed page is superseded; this one folds the streak at the end.
        const stale = await db.jobs
          .where('state')
          .equals('running')
          .filter((job) => job.kind === 'import')
          .toArray();
        await db.jobs.bulkPut(stale.map((job) => ({ ...job, state: 'cancelled' as const, updatedAt: now })));
        if (input.mode === 'replace') {
          await resetUserData();
        }
        const cursor: ImportCursor = { source: input.source, kind: input.kind, mode: input.mode, added: 0, updated: 0 };
        const job: JobRow = {
          id: `import:${newId()}`,
          kind: 'import',
          state: 'running',
          cursor,
          progress: { done: 0, total: input.total },
          startedAt: now,
          updatedAt: now,
        };
        await db.jobs.put(job);
        return job.id;
      },
      opId,
    );
  }

  async function mergeBatch(jobId: string, batch: ImportBatch, opId?: string) {
    return commit(
      IMPORT_TABLES,
      async () => {
        const job = await runningJob(jobId);
        const tally: ImportTally = { added: 0, updated: 0 };
        const { rows } = batch;

        /** Write what `pick` keeps; `counted` tables add to the tally shown at the end. */
        async function mergeById<L extends { id: string }, I extends { id: string }>(
          table: RowTable<L>,
          incoming: readonly I[] | undefined,
          pick: (local: L | undefined, row: I) => L | undefined,
          counted = true,
        ): Promise<L[]> {
          if (!incoming || incoming.length === 0) {
            return [];
          }
          const locals = await table.bulkGet(incoming.map((row) => row.id));
          const writes: L[] = [];
          incoming.forEach((row, index) => {
            const local = locals[index];
            const next = pick(local, row);
            if (next) {
              writes.push(next);
              if (counted) {
                tally[local ? 'updated' : 'added']++;
              }
            }
          });
          if (writes.length > 0) {
            await table.bulkPut(writes);
          }
          return writes;
        }

        // Settings and the calendar first: rebuilding a day reads its goal and workdays.
        if (batch.settings) {
          const row = await db.settings.get(SETTINGS_ROW_ID);
          if (row) {
            const { id: _id, ...local } = row;
            const merged = mergeSettings(local, batch.settings, await getMeta(db, 'installedAt'));
            if (merged) {
              await db.settings.put({ id: SETTINGS_ROW_ID, ...merged });
            }
          }
        }
        if (batch.carryOver) {
          const merged = mergeCarryOver(await getCarryOver(db), batch.carryOver);
          if (merged) {
            await setAggregate(db, 'carryOver', merged);
          }
        }
        await mergeById<TimeOff, TimeOff>(db.timeOff, rows.timeOff, newerRow);

        // Library: local-only fields stay; a built-in the user never touched gives way.
        const libraryItem = <R extends ExerciseRow | ProgramRow>(local: R | undefined, item: Exercise | Program) => {
          const untouched = local?.origin === 'builtin' && !local.userModified;
          if (local && !untouched && !newerRow(local, item)) {
            return undefined;
          }
          return {
            ...item,
            origin: local?.origin ?? 'user',
            userModified: local ? local.origin === 'builtin' || local.userModified : false,
            ...(local?.importedAt === undefined ? {} : { importedAt: local.importedAt }),
          } as R;
        };
        await mergeById<ExerciseRow, Exercise>(db.exercises, rows.exercises, libraryItem);
        await mergeById<ProgramRow, Program>(db.programs, rows.programs, libraryItem);
        await mergeById<Challenge, Challenge>(db.challenges, rows.challenges, newerRow);
        await mergeById<AchievementUnlock, AchievementUnlock>(db.achievements, rows.achievements, (local, row) =>
          earlierRow(local, row, (unlock) => unlock.unlockedAt),
        );
        await mergeById<Milestone, Milestone>(db.milestones, rows.milestones, (local, row) =>
          earlierRow(local, row, (milestone) => milestone.at),
        );
        await mergeById<QuestInstance, QuestInstance>(db.quests, rows.quests, mergeQuest);

        // History: sessions by `updatedAt`; logs follow their session.
        const sessionsWritten = await mergeById<Session, Session>(db.sessions, rows.sessions, newerRow);
        const won = new Set(sessionsWritten.map((session) => session.id));
        await mergeById<ExerciseLog, ExerciseLog>(
          db.exerciseLogs,
          rows.exerciseLogs,
          (local, log) => (!local || won.has(log.sessionId) ? log : undefined),
          false,
        );
        await mergeSummaries(rows.sessions ?? [], rows.exerciseLogs ?? [], rows.dailySummaries ?? []);

        // Bonus XP: one event per fact; a new one adds its XP, an earlier copy only moves the date.
        if (rows.xpEvents && rows.xpEvents.length > 0) {
          const locals = await db.xpEvents.bulkGet(rows.xpEvents.map((event) => event.id));
          let totals = await getTotals(db);
          const writes = rows.xpEvents.flatMap((event, index) => {
            const local = locals[index];
            if (!local) {
              totals = applyBonus(totals, event.deviceId, event.amount);
              tally.added++;
              return [event];
            }
            return event.at < local.at ? [{ ...local, at: event.at }] : [];
          });
          if (writes.length > 0) {
            await db.xpEvents.bulkPut(writes);
            await setAggregate(db, 'totals', totals);
          }
        }

        const cursor = job.cursor as ImportCursor;
        const done = Math.min(job.progress.done + batchSize(batch), Math.max(job.progress.total, 1));
        await db.jobs.put({
          ...job,
          cursor: { ...cursor, added: cursor.added + tally.added, updated: cursor.updated + tally.updated },
          progress: { done, total: job.progress.total },
          updatedAt: clock.now(),
        });
        return { done, total: job.progress.total };
      },
      opId,
    );
  }

  /**
   * Each day the batch touches: rebuilt from its rows when this side has them (both sides'
   * sessions are merged by now); otherwise the summary with the higher revision is kept.
   */
  async function mergeSummaries(
    sessions: readonly { localDate: LocalDate; deviceId: string }[],
    logs: readonly { localDate: LocalDate; deviceId: string }[],
    summaries: readonly DailySummary[],
  ): Promise<void> {
    const keys = new Map<string, { localDate: LocalDate; deviceId: string }>();
    for (const row of [...sessions, ...logs, ...summaries]) {
      keys.set(dayKey(row), { localDate: row.localDate, deviceId: row.deviceId });
    }
    if (keys.size === 0) {
      return;
    }
    const dates = [...new Set([...keys.values()].map((key) => key.localDate))];
    const [daySessions, dayLogs] = await Promise.all([
      db.sessions.where('localDate').anyOf(dates).toArray(),
      db.exerciseLogs.where('localDate').anyOf(dates).toArray(),
    ]);
    const withDetail = new Set([...daySessions, ...dayLogs].map(dayKey));
    const incoming = new Map(summaries.map((summary) => [dayKey(summary), summary]));
    const list = [...keys.entries()];
    const locals = await db.dailySummaries.bulkGet(list.map(([, key]) => [key.localDate, key.deviceId]));
    const heal: { localDate: LocalDate; deviceId: string }[] = [];
    const kept: [DailySummary | undefined, DailySummary][] = [];
    list.forEach(([id, key], index) => {
      const local = locals[index];
      if (local?.detail !== 'rolled-up' && withDetail.has(id)) {
        heal.push(key);
        return;
      }
      const theirs = incoming.get(id);
      const next = theirs && keptSummary(local, theirs);
      if (next) {
        kept.push([local, next]);
      }
    });
    await progress.healDays(heal, daySessions, dayLogs);
    if (kept.length > 0) {
      await db.dailySummaries.bulkPut(kept.map(([, next]) => next));
      let totals = await getTotals(db);
      for (const [before, after] of kept) {
        totals = applySummaryChange(totals, before, after);
      }
      await setAggregate(db, 'totals', totals);
    }
  }

  /** Done or cancelled: fold the streak again and close the job. Finishing twice is harmless. */
  async function finish(jobId: string, state: 'done' | 'cancelled', opId?: string) {
    return commit(
      FINISH_TABLES,
      async () => {
        const job = await db.jobs.get(jobId);
        if (job?.kind !== 'import') {
          throw new CommandFailure({ code: 'invalid', messageKey: 'errors.importStopped' });
        }
        const { added, updated, mode } = job.cursor as ImportCursor;
        if (job.state === 'running') {
          await progress.rebuildStreak(today());
          // A replacement stopped half-way left only part of the backup: pages offer to finish it.
          const interrupted = mode === 'replace' && state === 'cancelled';
          await db.jobs.put({
            ...job,
            state: interrupted ? 'failed' : state,
            ...(interrupted ? { error: 'interrupted' } : {}),
            updatedAt: clock.now(),
          });
          // Someone who restored their data on a new device is past the welcome (D68).
          if (state === 'done') {
            await db.meta.delete('onboardingPending');
          }
        }
        return { added, updated };
      },
      opId,
    );
  }

  /** Imports whose page went away (maintenance): finished as cancelled, what arrived stays. */
  async function finishStale(): Promise<number> {
    const limit = clock.now() - STALE_IMPORT_MS;
    const stale = await db.jobs
      .where('state')
      .equals('running')
      .filter((job) => job.kind === 'import' && job.updatedAt < limit)
      .toArray();
    for (const job of stale) {
      await finish(job.id, 'cancelled');
    }
    return stale.length;
  }

  return { begin, mergeBatch, finish, finishStale };
}

export type BackupImport = ReturnType<typeof createBackupImport>;
