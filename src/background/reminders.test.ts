import { afterEach, describe, expect, it } from 'vitest';
import { parseRuntimeState } from '@/core/schemas/runtime';
import { instantAt } from '@/core/time/zoned';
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

/**
 * A worker who started their day on Tuesday 2026-12-15 at 9:00 in Paris, with the browser started
 * at 10:00; 9 sessions a day: reminders 45 min apart.
 */
async function started(time = '10:00') {
  const profile = createProfile();
  profile.clock.set(at('2026-12-15', '09:00'));
  profile.clock.setTimeZone(TZ);
  const { app, db } = profile.start();
  await app.ensureReady();
  ok(await command(app, 'settings.update', { goal: { dailyBreaks: 9 } }));
  ok(await command(app, 'schedule.startDay', {}));
  profile.clock.set(at('2026-12-15', time));
  await app.reminders.onBrowserStart();
  const browser = profile.browser.state;
  const runtime = () => parseRuntimeState(browser.runtime);
  /** Move the clock to the alarm and let it fire. */
  const fireReminder = async () => {
    if (browser.reminderAlarm === undefined) {
      throw new Error('no reminder alarm');
    }
    profile.clock.set(browser.reminderAlarm);
    await app.reminders.onAlarm('reminder');
  };
  return { profile, app, db, browser, runtime, fireReminder };
}

describe('reminders', () => {
  it('arms the first reminder one interval after the browser starts', async () => {
    const { browser, runtime } = await started();
    expect(browser.tick).toBe(true);
    expect(browser.maintenance).toBe(true);
    expect(browser.idleThreshold).toBe(300);
    expect(browser.reminderAlarm).toBe(at('2026-12-15', '10:45'));
    expect(runtime()).toMatchObject({ activeSince: at('2026-12-15', '10:00'), nextDueAt: at('2026-12-15', '10:45') });
  });

  it('creates a pending break with a translated notification, then the next reminder', async () => {
    const { app, db, browser, runtime, fireReminder, profile } = await started();
    await app.reminders.onAlarm('reminder');
    expect(await db.sessions.count()).toBe(0);

    await fireReminder();
    const [session] = await db.sessions.toArray();
    expect(session).toMatchObject({
      status: 'pending',
      trigger: 'reminder',
      stepsTotal: 8,
      remindedAt: at('2026-12-15', '10:45'),
    });
    const notification = browser.notifications.get(session?.id ?? '');
    expect(notification?.title).toBe('fr:reminder.title');
    expect(notification?.message).toMatch(/^fr:reminder.message\{"program":".+","minutes":\d+\}$/);
    expect(notification?.buttons).toEqual(['fr:reminder.start', 'fr:reminder.snooze{"minutes":10}']);
    expect(runtime().pendingSessionId).toBe(session?.id);
    expect(browser.reminderAlarm).toBe(at('2026-12-15', '11:30'));

    // Unanswered: the next reminder marks it missed.
    await fireReminder();
    expect((await db.sessions.get(session?.id ?? ''))?.status).toBe('missed');
    expect(browser.notifications.has(session?.id ?? '')).toBe(false);
    expect(await db.sessions.count()).toBe(2);
    expect(profile.clock.now()).toBe(at('2026-12-15', '11:30'));
  });

  it('snoozes a reminder and brings the same break back', async () => {
    const { app, db, browser, fireReminder, profile } = await started();
    await fireReminder();
    const [session] = await db.sessions.toArray();
    const id = session?.id ?? '';
    expect(ok(await command(app, 'session.snooze', { id }))).toEqual({ until: at('2026-12-15', '10:55') });
    expect(browser.notifications.size).toBe(0);
    expect(browser.reminderAlarm).toBe(at('2026-12-15', '10:55'));

    profile.clock.set(at('2026-12-15', '10:55'));
    await app.reminders.onAlarm('reminder');
    expect(browser.notifications.has(id)).toBe(true);
    expect(await db.sessions.count()).toBe(1);
    expect((await db.sessions.get(id))?.snoozeCount).toBe(1);
    expect(browser.reminderAlarm).toBe(at('2026-12-15', '11:30'));
  });

  it('starts and completes a reminded break with one log per exercise', async () => {
    const { app, db, browser, runtime, fireReminder, profile } = await started();
    await fireReminder();
    const [pending] = await db.sessions.toArray();
    const id = pending?.id ?? '';

    profile.clock.advance(2 * MINUTE);
    const { session, plan } = ok(await command(app, 'session.start', { id }));
    expect(session).toMatchObject({ status: 'in-progress', startMinute: 10 * 60 + 47 });
    expect(plan.steps).toHaveLength(8);
    expect(browser.notifications.size).toBe(0);
    expect(runtime().pendingSessionId).toBeUndefined();
    // Starting twice is harmless (the page may reload).
    expect(ok(await command(app, 'session.start', { id })).session.startedAt).toBe(session.startedAt);

    profile.clock.advance(5 * MINUTE);
    const steps = plan.steps.map((step) => ({
      index: step.index,
      exerciseId: step.exerciseId,
      status: step.index === 3 ? 'skipped' : 'done',
      measure: step.measure,
      activeSeconds: step.index === 3 ? 0 : step.seconds,
    }));
    const done = ok(await command(app, 'session.complete', { id, steps, activeSeconds: 240 }));
    expect(done.session).toMatchObject({ status: 'partial', stepsDone: 7, counted: true, activeSeconds: 240 });
    expect(await db.exerciseLogs.where('sessionId').equals(id).count()).toBe(8);
    expect((await db.exerciseLogs.get(`${id}:3`))?.status).toBe('skipped');
    expect(runtime().lastBreakEndAt).toBe(at('2026-12-15', '10:52'));
    expect(browser.reminderAlarm).toBe(at('2026-12-15', '11:37'));

    expect(await command(app, 'session.skip', { id })).toMatchObject({
      ok: false,
      error: { messageKey: 'errors.sessionAlreadyAnswered' },
    });
  });

  it('starts a break now without a reminder', async () => {
    const { app, db } = await started();
    const { session, plan } = ok(await command(app, 'session.start', {}));
    expect(session).toMatchObject({ trigger: 'manual', status: 'in-progress' });
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(await db.sessions.count()).toBe(1);
  });

  it('does not remind someone away from the desk, and waits an interval after a long absence', async () => {
    const { app, db, browser, fireReminder, profile } = await started();
    profile.clock.set(at('2026-12-15', '10:40'));
    browser.idle = 'locked';
    await app.reminders.onIdleChange('locked');
    await fireReminder();
    expect(await db.sessions.count()).toBe(0);
    expect(browser.reminderAlarm).toBeUndefined();

    // Back after an hour away: that was a rest, the next reminder is one interval later.
    profile.clock.set(at('2026-12-15', '11:40'));
    browser.idle = 'active';
    await app.reminders.onIdleChange('active');
    expect(browser.reminderAlarm).toBe(at('2026-12-15', '12:25'));
  });

  it('keeps the schedule through short absences, and shows a reminder missed meanwhile on return', async () => {
    const { app, db, browser, fireReminder, profile } = await started();
    // Five minutes without input (a call, some reading) do not push the reminder back.
    profile.clock.set(at('2026-12-15', '10:20'));
    browser.idle = 'idle';
    await app.reminders.onIdleChange('idle');
    profile.clock.set(at('2026-12-15', '10:30'));
    browser.idle = 'active';
    await app.reminders.onIdleChange('active');
    expect(browser.reminderAlarm).toBe(at('2026-12-15', '10:45'));

    // Away when it comes due: it waits, then shows as soon as the user is back.
    profile.clock.set(at('2026-12-15', '10:40'));
    browser.idle = 'idle';
    await app.reminders.onIdleChange('idle');
    await fireReminder();
    expect(await db.sessions.count()).toBe(0);
    profile.clock.set(at('2026-12-15', '10:55'));
    browser.idle = 'active';
    await app.reminders.onIdleChange('active');
    expect(browser.reminderAlarm).toBe(at('2026-12-15', '10:55'));
    await fireReminder();
    expect(await db.sessions.count()).toBe(1);
  });

  it('waits for the user to start their day, every day (D81)', async () => {
    const profile = createProfile();
    profile.clock.set(at('2026-12-15', '08:30'));
    profile.clock.setTimeZone(TZ);
    const { app } = profile.start();
    await app.ensureReady();
    await app.reminders.onBrowserStart();
    const browser = profile.browser.state;
    expect(browser.reminderAlarm).toBeUndefined();
    expect(browser.badge).toBe('▶');

    // 6 sessions from 8:30 to 18:00 with an hour for lunch: about every 70 min.
    ok(await command(app, 'schedule.startDay', {}));
    expect(browser.reminderAlarm).toBe(at('2026-12-15', '09:40'));
    expect(browser.badge).toBe('0/6');

    // The next morning, the day waits for a new start.
    profile.clock.set(at('2026-12-16', '08:00'));
    await app.reminders.onAlarm('tick');
    expect(browser.reminderAlarm).toBeUndefined();
    expect(browser.badge).toBe('▶');
    // After the end of the workday, nothing invites to start.
    profile.clock.set(at('2026-12-16', '18:30'));
    await app.reminders.onAlarm('tick');
    expect(browser.badge).toBe('0/6');
  });

  it('pauses for the day and resumes', async () => {
    const { app, browser } = await started();
    ok(await command(app, 'schedule.pauseToday', {}));
    expect(browser.reminderAlarm).toBeUndefined();
    ok(await command(app, 'schedule.resume', {}));
    expect(browser.reminderAlarm).toBe(at('2026-12-15', '10:45'));
  });

  it('follows settings changes at once', async () => {
    const { app, browser } = await started();
    // 16 sessions a day space reminders 25 min apart.
    ok(await command(app, 'settings.update', { goal: { dailyBreaks: 16 } }));
    expect(browser.reminderAlarm).toBe(at('2026-12-15', '10:25'));
    expect(browser.idleThreshold).toBe(300);
  });

  it('closes forgotten breaks on the next tick', async () => {
    const { app, db, fireReminder, profile, runtime } = await started();
    await fireReminder();
    const { session: manual } = ok(await command(app, 'session.start', {}));
    profile.clock.set(at('2026-12-16', '08:00'));
    await app.reminders.onAlarm('tick');
    const statuses = (await db.sessions.toArray()).map((session) => [session.trigger, session.status]);
    expect(statuses).toEqual(
      expect.arrayContaining([
        ['reminder', 'missed'],
        ['manual', 'abandoned'],
      ]),
    );
    expect((await db.sessions.get(manual.id))?.counted).toBe(false);
    expect(runtime().pendingSessionId).toBeUndefined();
    expect(runtime().lastSeenNow).toBe(at('2026-12-16', '08:00'));
  });

  it('shows a reminder at once on request in development builds', async () => {
    const { app, db, browser } = await started();
    ok(await command(app, 'dev.remindNow', {}));
    expect(await db.sessions.count()).toBe(1);
    expect(browser.notifications.size).toBe(1);
    await app.reminders.openBreak('x');
    expect(browser.opened).toEqual([{ sessionId: 'x', openIn: 'window' }]);
  });
});
