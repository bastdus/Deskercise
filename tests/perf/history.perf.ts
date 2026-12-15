import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadRules } from '@/background/rules';
import { ROLLUP_CHUNK_SESSIONS } from '@/core/aggregates/rollup';
import { levelOf } from '@/core/gamification/levels';
import { addDays } from '@/core/time/local-date';
import { instantAt } from '@/core/time/zoned';
import { setAggregate } from '@/db/aggregates';
import { getMeta } from '@/db/meta';
import { readProgress } from '@/db/read/progress';
import { openReadStore, type ReadStore } from '@/db/read/store';
import { readTodayWins } from '@/db/read/wins';
import type { DeskerciseDb } from '@/db/schema';
import { generateDataset } from '../../scripts/lib/dataset';
import { command, createProfile, deleteProfiles } from '../fixtures/background';
import budgets from './budgets.json';
import { type Measurement, measure, report } from './measure';

const TODAY = '2026-12-15';
const TZ = 'Europe/Paris';
const factor = inject('perfFactor');
const dataset = inject('perfDataset');
const budget = (key: Exclude<keyof typeof budgets, '$comment'>) => budgets[key] * factor;
const rules = loadRules().gamification;
const results: Measurement[] = [];

let profile: ReturnType<typeof createProfile>;
let app: Awaited<ReturnType<ReturnType<typeof createProfile>['start']>>['app'];
let db: DeskerciseDb;
let store: ReadStore;
let dbName: string;

/** Write the synthetic history into the real database, day batches in bulk. */
async function seed() {
  const deviceId = (await getMeta(db, 'deviceId')) ?? '';
  const [exercises, programs] = await Promise.all([db.exercises.toArray(), db.programs.toArray()]);
  const iterator = generateDataset({
    profile: 'power',
    years: 10,
    devices: 2,
    seed: 42,
    today: TODAY,
    // The steady state keeps 12 months of detail; a few more months give the rollup work to do.
    detailMonths: dataset === 'pre-rollup' ? 'all' : 24,
    deviceIds: [deviceId],
    timeZone: TZ,
    exercises,
    programs,
    rules,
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

beforeAll(async () => {
  profile = createProfile();
  profile.clock.setTimeZone(TZ);
  profile.clock.set(instantAt(TODAY, 10 * 60, TZ));
  ({ app, db } = profile.start());
  await app.ensureReady();
  const response = await command(app, 'settings.update', { workday: { days: [1, 2, 3, 4, 5, 6] } });
  expect(response.ok).toBe(true);
  const started = performance.now();
  const end = await seed();
  dbName = db.name;
  store = await openReadStore(dbName, () => undefined);
  const total = Object.values(end.counts).reduce((sum, count) => sum + count, 0);
  console.log(
    `Seeded ${dataset} history: ${total.toLocaleString('en')} rows in ${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
});

afterAll(async () => {
  console.log(`\nPerformance on the ${dataset} 10-year power history (factor ${factor}):\n${report(results)}\n`);
  store?.close();
  await deleteProfiles();
});

describe(`budgets on the ${dataset} history`, () => {
  if (dataset === 'pre-rollup') {
    it('rolls the whole history up to the retention', async () => {
      const started = performance.now();
      let chunks = 0;
      let rolled = 0;
      for (;;) {
        const chunk = await app.maintenance.rollupChunk();
        chunks++;
        rolled += chunk.dates.length;
        if (!chunk.more) {
          break;
        }
      }
      const seconds = (performance.now() - started) / 1000;
      console.log(
        `Rollup: ${rolled} days in ${chunks} chunks, ${seconds.toFixed(1)} s (${((seconds * 1000) / chunks).toFixed(0)} ms per chunk)`,
      );
      expect(await db.sessions.where('localDate').below('2025-12-15').count()).toBe(0);
    });
  }

  it('popup data', async () => {
    const result = await measure('popup data (progress)', budget('popupData'), () =>
      readProgress(store, TODAY, {
        retroDays: rules.streak.retroTimeOffDays,
        minCountedBreaks: rules.streak.minCountedBreaks,
      }),
    );
    results.push(result);
    expect(result.p50).toBeLessThanOrEqual(result.budget);
  });

  it('share data', async () => {
    const result = await measure("share data (today's wins)", budget('shareData'), () =>
      readTodayWins(store, addDays(TODAY, -1), {
        retroDays: rules.streak.retroTimeOffDays,
        minCountedBreaks: rules.streak.minCountedBreaks,
        levels: rules.levels,
      }),
    );
    results.push(result);
    expect(result.p50).toBeLessThanOrEqual(result.budget);
  });

  it('history page', async () => {
    const result = await measure('history page (50 latest sessions)', budget('historyPage'), async () => {
      const rows = await store.getAll('sessions', { index: 'localDate', direction: 'prev', limit: 50 });
      expect(rows).toHaveLength(50);
    });
    results.push(result);
    expect(result.p50).toBeLessThanOrEqual(result.budget);
  });

  it('a year of summaries (stats source)', async () => {
    const result = await measure('a year of summaries + totals', budget('yearOfSummaries'), async () => {
      const [summaries, totals] = await Promise.all([
        store.getAll<{ localDate: string; counted: number; activeSeconds: number }>('dailySummaries', {
          index: 'localDate',
          range: IDBKeyRange.bound(addDays(TODAY, -365), TODAY),
        }),
        store.get('aggregates', 'totals'),
      ]);
      // What a heatmap does with them: one cell per day.
      const heatmap = new Map<string, number>();
      for (const summary of summaries) {
        heatmap.set(summary.localDate, (heatmap.get(summary.localDate) ?? 0) + summary.counted);
      }
      expect(heatmap.size).toBeGreaterThan(250);
      expect(totals).toBeDefined();
    });
    results.push(result);
    expect(result.p50).toBeLessThanOrEqual(result.budget);
  });

  it('session.complete write unit', async () => {
    let minute = 11 * 60;
    const result = await measure(
      'session.complete write unit',
      budget('sessionComplete'),
      async ({ id, steps }) => {
        const response = await command(app, 'session.complete', { id, steps, activeSeconds: 120 });
        expect(response.ok).toBe(true);
      },
      async () => {
        profile.clock.set(instantAt(TODAY, minute, TZ));
        minute += 20;
        const response = await command(app, 'session.start', {});
        if (!response.ok) {
          throw new Error(JSON.stringify(response.error));
        }
        const { session, plan } = response.result;
        profile.clock.advance(3 * 60_000);
        const steps = plan.steps.map((step) => ({
          index: step.index,
          exerciseId: step.exerciseId,
          status: 'done' as const,
          measure: step.measure,
          activeSeconds: step.seconds,
        }));
        return { id: session.id, steps };
      },
    );
    results.push(result);
    expect(result.p50).toBeLessThanOrEqual(result.budget);
    expect(levelOf(0, rules.levels).level).toBe(1);
  });

  if (dataset === 'steady') {
    it('rollup chunk', async () => {
      const result = await measure(
        `rollup chunk (${ROLLUP_CHUNK_SESSIONS} sessions)`,
        budget('rollupChunk'),
        async () => {
          const chunk = await app.maintenance.rollupChunk();
          expect(chunk.dates.length).toBeGreaterThan(0);
        },
      );
      results.push(result);
      expect(result.p50).toBeLessThanOrEqual(result.budget);
    });
  }
});
