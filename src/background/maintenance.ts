import { datesToRollUp, ROLLUP_CHUNK_SESSIONS, rollupCutoff } from '@/core/aggregates/rollup';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import { type LocalDate, localDateOf } from '@/core/time/local-date';
import type { JobRow } from '@/db/schema';
import type { BackgroundContext } from './context';
import { PROGRESS_TABLES, type Progress } from './progress';

const ROLLUP_JOB = 'rollup';
const ROLLUP_TABLES = [...PROGRESS_TABLES, 'jobs'] as const;

export interface RollupChunk {
  /** Dates rolled up by this chunk. */
  dates: LocalDate[];
  /** More old detail is waiting. */
  more: boolean;
}

/**
 * Background maintenance (the `maintenance` alarm): the rollup of old detail (docs/STORAGE.md §6).
 * Each chunk is one write unit, so a stopped service worker loses at most the chunk in progress;
 * what is left is found again from the dates, the job row only reports progress.
 */
export function createMaintenance({ db, clock, commit, writable }: BackgroundContext, progress: Progress) {
  async function cutoff(): Promise<LocalDate | undefined> {
    const settings = await db.settings.get(SETTINGS_ROW_ID);
    if (!settings) {
      return undefined;
    }
    return rollupCutoff(localDateOf(clock.now(), clock.timeZone()), settings.retention.detailMonths);
  }

  /**
   * Roll up the oldest dates before the cutoff: check each day's summary against its rows (and
   * fix it), delete the sessions and logs, mark the summary rolled up. Totals, streak, badges and
   * every statistic read summaries, so nothing the user sees changes.
   */
  async function rollupChunk(): Promise<RollupChunk> {
    const before = await cutoff();
    if (!before) {
      return { dates: [], more: false };
    }
    const { result } = await commit(ROLLUP_TABLES, async () => {
      const batch = await db.sessions.where('localDate').below(before).limit(ROLLUP_CHUNK_SESSIONS).toArray();
      const dates = datesToRollUp(batch, ROLLUP_CHUNK_SESSIONS);
      // Logs without a session (a session deleted by hand) and summaries without rows.
      if (dates.length === 0) {
        const orphans = await db.exerciseLogs.where('localDate').below(before).limit(ROLLUP_CHUNK_SESSIONS).toArray();
        const live = await db.dailySummaries
          .where('localDate')
          .below(before)
          .filter((summary) => summary.detail === 'live')
          .limit(ROLLUP_CHUNK_SESSIONS)
          .toArray();
        dates.push(...new Set([...orphans, ...live].map((row) => row.localDate)));
        dates.sort();
      }
      const now = clock.now();
      for (const date of dates) {
        const summaries = await db.dailySummaries.where('localDate').equals(date).toArray();
        const devices = new Set([
          ...batch.filter((session) => session.localDate === date).map((session) => session.deviceId),
          ...summaries.filter((summary) => summary.detail === 'live').map((summary) => summary.deviceId),
        ]);
        for (const deviceId of devices) {
          await progress.refreshDay(date, deviceId);
        }
        await db.exerciseLogs.where('localDate').equals(date).delete();
        await db.sessions.where('localDate').equals(date).delete();
        const checked = await db.dailySummaries.where('localDate').equals(date).toArray();
        await db.dailySummaries.bulkPut(
          checked.map((summary) => ({ ...summary, detail: 'rolled-up' as const, updatedAt: now })),
        );
      }
      const job = await db.jobs.get(ROLLUP_JOB);
      const more = dates.length > 0;
      const row: JobRow = {
        id: ROLLUP_JOB,
        kind: 'rollup',
        state: more ? 'running' : 'done',
        cursor: dates.at(-1) ?? job?.cursor ?? null,
        progress: { done: (job?.state === 'done' ? 0 : (job?.progress.done ?? 0)) + dates.length, total: 0 },
        startedAt: job && job.state !== 'done' ? job.startedAt : now,
        updatedAt: now,
      };
      if (more || job?.state !== 'done') {
        await db.jobs.put(row);
      }
      return { dates, more };
    });
    return result;
  }

  /** Run chunks until done or out of time (each chunk stays well under the 200 ms budget). */
  async function run(budgetMs = 2_000): Promise<number> {
    const status = await writable().then(
      () => true,
      () => false,
    );
    if (!status) {
      return 0;
    }
    const start = performance.now();
    let rolled = 0;
    for (;;) {
      const chunk = await rollupChunk();
      rolled += chunk.dates.length;
      if (!chunk.more || performance.now() - start > budgetMs) {
        return rolled;
      }
    }
  }

  return { rollupChunk, run };
}

export type Maintenance = ReturnType<typeof createMaintenance>;
