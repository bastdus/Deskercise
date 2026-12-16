import { afterEach, describe, expect, it } from 'vitest';
import { instantAt } from '@/core/time/zoned';
import { getTotals } from '@/db/aggregates';
import { command, createProfile, deleteProfiles } from '../../tests/fixtures/background';

afterEach(deleteProfiles);

const TZ = 'Europe/Paris';
const MINUTE = 60_000;
const at = (date: string, time: string) => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return instantAt(date, h * 60 + m, TZ);
};

function ok<T>(response: { ok: true; result: T } | { ok: false; error: unknown }): T {
  if (!response.ok) {
    throw new Error(`command failed: ${JSON.stringify(response.error)}`);
  }
  return response.result;
}

async function started(date = '2026-12-15', time = '10:00') {
  const profile = createProfile();
  profile.clock.set(at(date, time));
  profile.clock.setTimeZone(TZ);
  const { app, db } = profile.start();
  await app.ensureReady();
  await app.reminders.onBrowserStart();
  const browser = profile.browser.state;

  /** Start a break (a reminder's, or a new one) and do every step, or the first `done` ones. */
  async function doBreak(options: { reminded?: boolean; done?: number } = {}) {
    let id: string | undefined;
    if (options.reminded) {
      ok(await command(app, 'dev.remindNow', {}));
      id = (browser.runtime as { pendingSessionId: string }).pendingSessionId;
      profile.clock.advance(MINUTE);
    }
    const { session, plan } = ok(await command(app, 'session.start', id ? { id } : {}));
    profile.clock.advance(4 * MINUTE);
    const doneCount = options.done ?? plan.steps.length;
    const steps = plan.steps.map((step) => ({
      index: step.index,
      exerciseId: step.exerciseId,
      status: step.index < doneCount ? ('done' as const) : ('skipped' as const),
      measure: step.measure,
      activeSeconds: step.index < doneCount ? step.seconds : 0,
    }));
    const result = ok(await command(app, 'session.complete', { id: session.id, steps, activeSeconds: 200 }));
    return { ...result, steps };
  }

  return { profile, app, db, browser, doBreak };
}

describe('progress', () => {
  it('rewards a reminded break and counts it for today', async () => {
    const { db, browser, doBreak } = await started();
    const { session, reward } = await doBreak({ reminded: true });
    expect(session.xp).toMatchObject({ completion: 10, reflex: 10, combo: 0, paceFactor: 1 });
    expect(session.xp?.exercises).toBeGreaterThan(0);
    expect(session.comboIndex).toBe(1);
    expect(reward).toEqual({
      bonuses: [],
      xpBefore: 0,
      xpAfter: session.xp?.total,
      countedToday: 1,
      goal: 6,
      streak: 1,
    });

    const logs = await db.exerciseLogs.where('sessionId').equals(session.id).toArray();
    expect(logs.reduce((sum, log) => sum + log.xp, 0)).toBe(session.xp?.exercises);
    const [summary] = await db.dailySummaries.toArray();
    expect(summary).toMatchObject({
      reminders: 1,
      completed: 1,
      counted: 1,
      sessionXp: session.xp?.total,
      quickReflexes: 1,
    });
    const totals = await getTotals(db);
    expect(Object.values(totals.devices)[0]).toMatchObject({
      countedBreaks: 1,
      sessionXp: session.xp?.total,
      bonusXp: 0,
    });
    expect(browser.badge).toBe('1/6');
  });

  it('grants the daily goal and a perfect day once, and shows a check mark', async () => {
    const { app, db, browser, doBreak } = await started();
    ok(await command(app, 'settings.update', { goal: { dailyBreaks: 2 } }));
    await doBreak();
    expect(browser.badge).toBe('1/2');
    const { session, reward, steps } = await doBreak();
    expect(reward.bonuses.map((bonus) => bonus.id)).toEqual(['goal:2026-12-15', 'perfect:2026-12-15']);
    expect(reward.xpAfter - reward.xpBefore).toBe((session.xp?.total ?? 0) + 50);
    expect(browser.badge).toBe('✓');

    // Finishing again changes nothing.
    const again = ok(await command(app, 'session.complete', { id: session.id, steps, activeSeconds: 200 }));
    expect(again.reward.bonuses).toEqual([]);
    expect(again.reward.xpAfter).toBe(reward.xpAfter);
    expect(await db.xpEvents.count()).toBe(2);
    expect(Object.values((await getTotals(db)).devices)[0]?.bonusXp).toBe(50);
  });

  it('gives no perfect day after a skipped reminder, and a partial break counts from half', async () => {
    const { app, db, browser, doBreak } = await started();
    ok(await command(app, 'settings.update', { goal: { dailyBreaks: 1 } }));
    ok(await command(app, 'dev.remindNow', {}));
    const pending = (browser.runtime as { pendingSessionId: string }).pendingSessionId;
    ok(await command(app, 'session.skip', { id: pending }));
    expect((await db.dailySummaries.toArray())[0]).toMatchObject({ reminders: 1, skipped: 1, counted: 0 });

    const { session, reward } = await doBreak({ done: 4 });
    expect(session).toMatchObject({ status: 'partial', counted: true });
    expect(session.xp?.completion).toBe(0);
    expect(reward.bonuses.map((bonus) => bonus.kind)).toEqual(['goal']);
  });

  it('counts days in a row this week, and rewards a full week once', async () => {
    const { profile, doBreak } = await started('2026-12-14');
    const week = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
    const rewards = [];
    for (const day of week) {
      profile.clock.set(at(day, '10:00'));
      rewards.push((await doBreak()).reward);
    }
    expect(rewards.map((reward) => reward.streak)).toEqual([1, 2, 3, 4, 5]);
    expect(rewards.map((reward) => reward.bonuses.map((bonus) => bonus.kind))).toEqual([[], [], [], [], ['week']]);
    expect(rewards[4]?.bonuses[0]).toMatchObject({ id: 'week:2026-12-14', amount: 100 });
    // Once only, and a new week starts again on Monday.
    profile.clock.set(at('2026-12-18', '14:00'));
    expect((await doBreak()).reward.bonuses).toEqual([]);
    profile.clock.set(at('2026-12-21', '10:00'));
    expect((await doBreak()).reward.streak).toBe(1);
  });
});
