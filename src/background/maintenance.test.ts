import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { ROLLUP_CHUNK_SESSIONS } from '@/core/aggregates/rollup';
import { applySummaryChange } from '@/core/aggregates/totals';
import type { Session } from '@/core/schemas/history';
import { addDays } from '@/core/time/local-date';
import { instantAt } from '@/core/time/zoned';
import { getAggregate, getTotals, setAggregate } from '@/db/aggregates';
import type { DeskerciseDb } from '@/db/schema';
import { command, createProfile, deleteProfiles } from '../../tests/fixtures/background';

afterEach(deleteProfiles);

const TZ = 'Europe/Paris';
const MINUTE = 60_000;

function ok<T>(response: { ok: true; result: T } | { ok: false; error: unknown }): T {
  if (!response.ok) {
    throw new Error(`command failed: ${JSON.stringify(response.error)}`);
  }
  return response.result;
}

/** A profile with breaks on the given dates (`done` steps each, every step when undefined). */
async function history(days: readonly { date: string; breaks: number; done?: number }[]) {
  const profile = createProfile();
  profile.clock.setTimeZone(TZ);
  profile.clock.set(instantAt(days[0]?.date ?? '2025-01-06', 9 * 60, TZ));
  const { app, db } = profile.start();
  await app.ensureReady();
  await app.reminders.onBrowserStart();
  for (const day of days) {
    for (let index = 0; index < day.breaks; index++) {
      profile.clock.set(instantAt(day.date, 9 * 60 + index * 40, TZ));
      const { session, plan } = ok(await command(app, 'session.start', {}));
      profile.clock.advance(3 * MINUTE);
      const done = day.done ?? plan.steps.length;
      const steps = plan.steps.map((step) => ({
        index: step.index,
        exerciseId: step.exerciseId,
        status: step.index < done ? ('done' as const) : ('skipped' as const),
        measure: step.measure,
        activeSeconds: step.index < done ? step.seconds : 0,
      }));
      ok(await command(app, 'session.complete', { id: session.id, steps, activeSeconds: 120 }));
    }
  }
  return { profile, app, db };
}

/** Everything the user can see that is built from history. */
async function visible(db: DeskerciseDb) {
  const summaries = await db.dailySummaries.toArray();
  return {
    totals: await getTotals(db),
    streak: await getAggregate(db, 'streak'),
    xpEvents: await db.xpEvents.toArray(),
    summaries: summaries.map(({ detail: _detail, updatedAt: _updatedAt, ...counts }) => counts),
  };
}

describe('rollup', () => {
  it('rolls up days older than the retention, and nothing the user sees changes', async () => {
    const { profile, app, db } = await history([
      { date: '2025-01-06', breaks: 3 },
      { date: '2025-01-07', breaks: 2, done: 2 },
      { date: '2025-06-02', breaks: 1 },
    ]);
    const before = await visible(db);
    // 13 months later: January 2025 is past the 12-month retention, June is not.
    profile.clock.set(instantAt('2026-02-10', 10 * 60, TZ));
    expect(await app.maintenance.run()).toBe(2);

    expect(await visible(db)).toEqual(before);
    expect(new Set((await db.sessions.toArray()).map((session) => session.localDate))).toEqual(new Set(['2025-06-02']));
    expect(new Set((await db.exerciseLogs.toArray()).map((log) => log.localDate))).toEqual(new Set(['2025-06-02']));
    const details = Object.fromEntries((await db.dailySummaries.toArray()).map((row) => [row.localDate, row.detail]));
    expect(details).toEqual({ '2025-01-06': 'rolled-up', '2025-01-07': 'rolled-up', '2025-06-02': 'live' });
    expect(await db.jobs.get('rollup')).toMatchObject({ kind: 'rollup', state: 'done', cursor: '2025-01-07' });

    // Running again finds nothing; a rolled-up day is never rebuilt from its (missing) rows.
    expect(await app.maintenance.run()).toBe(0);
    await app.reminders.progress.refreshDay('2025-01-06', before.summaries[0]?.deviceId ?? '');
    expect(await visible(db)).toEqual(before);
  });

  it('fixes a summary that disagrees with its rows before deleting them', async () => {
    const { profile, app, db } = await history([{ date: '2025-01-06', breaks: 2 }]);
    const expected = await visible(db);
    const [summary] = await db.dailySummaries.toArray();
    if (!summary) {
      throw new Error('no summary');
    }
    // A summary written wrong moved the totals the same wrong way.
    const wrong = { ...summary, counted: 9, exercisesDone: 99 };
    await db.dailySummaries.put(wrong);
    await setAggregate(db, 'totals', applySummaryChange(await getTotals(db), summary, wrong));
    profile.clock.set(instantAt('2026-03-01', 10 * 60, TZ));
    await app.maintenance.run();
    const withoutRevision = (rows: { revision: number }[]) => rows.map(({ revision: _revision, ...rest }) => rest);
    expect(withoutRevision((await visible(db)).summaries)).toEqual(withoutRevision(expected.summaries));
    expect((await visible(db)).totals).toEqual(expected.totals);
  });

  it('keeps detail forever when asked, and follows a shorter retention', async () => {
    const { profile, app, db } = await history([{ date: '2025-01-06', breaks: 1 }]);
    ok(await command(app, 'settings.update', { retention: { detailMonths: 'forever' } }));
    profile.clock.set(instantAt('2030-01-01', 10 * 60, TZ));
    expect(await app.maintenance.run()).toBe(0);
    expect(await db.sessions.count()).toBe(1);

    profile.clock.set(instantAt('2025-05-01', 10 * 60, TZ));
    ok(await command(app, 'settings.update', { retention: { detailMonths: 3 } }));
    expect(await app.maintenance.run()).toBe(1);
    expect(await db.sessions.count()).toBe(0);
  });

  it('works in chunks of whole days, the last day of a full batch waiting for the next chunk', async () => {
    const { profile, app, db } = await history([{ date: '2025-01-06', breaks: 1 }]);
    const [template] = await db.sessions.toArray();
    if (!template) {
      throw new Error('no session');
    }
    // A long history written directly: 40 days of 16 breaks, more than one chunk.
    const rows: Session[] = [];
    for (let day = 1; day <= 40; day++) {
      for (let index = 0; index < 16; index++) {
        rows.push({ ...template, id: crypto.randomUUID(), localDate: addDays('2025-01-06', day) });
      }
    }
    await db.sessions.bulkPut(rows);
    profile.clock.set(instantAt('2026-06-01', 10 * 60, TZ));
    const first = await app.maintenance.rollupChunk();
    expect(first.more).toBe(true);
    // One chunk: day 0 (1 session), then whole days of 16, then part of a day, which waits.
    const whole = Math.floor((ROLLUP_CHUNK_SESSIONS - 1) / 16);
    expect((ROLLUP_CHUNK_SESSIONS - 1) % 16).not.toBe(0);
    expect(first.dates).toHaveLength(whole + 1);
    expect(
      await db.sessions
        .where('localDate')
        .equals(addDays('2025-01-06', whole + 1))
        .count(),
    ).toBe(16);
    await app.maintenance.run();
    expect(await db.sessions.count()).toBe(0);
    expect(await db.dailySummaries.filter((summary) => summary.detail === 'live').count()).toBe(0);
  });

  it('never changes totals, streak, bonuses or summaries (property)', async () => {
    const day = fc.record({
      offset: fc.integer({ min: 0, max: 60 }),
      breaks: fc.integer({ min: 1, max: 3 }),
      done: fc.integer({ min: 0, max: 8 }),
    });
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(day, { selector: (entry) => entry.offset, minLength: 1, maxLength: 5 }),
        async (days) => {
          const sorted = [...days].sort((a, b) => a.offset - b.offset);
          const { profile, app, db } = await history(
            sorted.map((entry) => ({
              date: addDays('2025-01-06', entry.offset),
              breaks: entry.breaks,
              done: entry.done,
            })),
          );
          const before = await visible(db);
          profile.clock.set(instantAt('2026-02-01', 10 * 60, TZ));
          await app.maintenance.run();
          expect(await visible(db)).toEqual(before);
          expect(await db.sessions.where('localDate').below('2025-02-01').count()).toBe(0);
          await deleteProfiles();
        },
      ),
      { numRuns: 12 },
    );
  });
});
