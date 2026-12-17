import Dexie from 'dexie';
import { badgeText } from '@/core/gamification/days';
import { localizeTexts } from '@/core/i18n/content';
import { isLanguagePreference, type Language, resolveLanguage } from '@/core/i18n/languages';
import {
  daySegments,
  dayStartMinute,
  endOfLocalDay,
  INTERVAL_LIMITS,
  nextReminderAt,
  reminderInterval,
  type ScheduleInput,
} from '@/core/schedule/next-reminder';
import { REMINDER_OPTIONS } from '@/core/schedule/options';
import type { Session } from '@/core/schemas/history';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import type { Exercise } from '@/core/schemas/library';
import type { ProgramRow } from '@/core/schemas/rows';
import { parseRuntimeState, type RuntimeState } from '@/core/schemas/runtime';
import type { Settings } from '@/core/schemas/settings';
import { applySessionEvent, createSession, type SessionEvent } from '@/core/session/lifecycle';
import { planSession, type SessionPlan } from '@/core/session/plan';
import { localDateOf, minuteOfDay } from '@/core/time/local-date';
import { minutesOfTime } from '@/core/time/zoned';
import { getMeta } from '@/db/meta';
import { CommandFailure } from '@/messaging/server';
import type { IdleState, ReminderPlatform, Translate } from '@/platform/reminders';
import type { BackgroundContext } from './context';
import { type BreakReward, createProgress, PROGRESS_TABLES, type StepReport } from './progress';

export type { ReminderPlatform } from '@/platform/reminders';

const MINUTE = 60_000;
/** An alarm may fire a little early or late: a reminder this close to its time is due. */
const DUE_TOLERANCE = 30_000;

export interface StartedBreak {
  session: Session;
  plan: SessionPlan;
}

/** Run one operation at a time: runtime state is read, changed and written as a whole. */
function serial() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const next = last.then(work, work);
    last = next.catch(() => undefined);
    return next;
  };
}

/**
 * Reminders: when they are due, the pending break they create, and how it is answered
 * (docs/ARCHITECTURE.md §6, reminder pipeline). Scheduler state lives in `storage.local`.
 */
export function createReminderService(context: BackgroundContext, platform: ReminderPlatform) {
  const { db, clock } = context;
  const queue = serial();
  const progress = createProgress(context, context.rules);
  /** A break left open this long (its window was closed or crashed) is ended as abandoned. */
  const staleSession = context.rules.scheduler.abandonAfterMinutes * MINUTE;
  const today = () => localDateOf(clock.now(), clock.timeZone());

  /** Rebuild the summaries of the days these sessions belong to (inside a write unit). */
  async function refreshDays(sessions: readonly Pick<Session, 'localDate' | 'deviceId'>[]): Promise<void> {
    const keys = new Set(sessions.map((session) => `${session.localDate}|${session.deviceId}`));
    for (const key of [...keys].sort()) {
      const [localDate = '', deviceId = ''] = key.split('|');
      await progress.refreshDay(localDate, deviceId);
    }
  }

  /** Toolbar badge: today's counted sessions against the goal, or ▶ to start the day (D81). */
  async function refreshBadge(state: RuntimeState, current: Settings): Promise<void> {
    const now = clock.now();
    const timeZone = clock.timeZone();
    const view = await progress.today(today());
    const invite =
      view.workday &&
      dayStartMinute({ now, timeZone, runtime: state }) === undefined &&
      minuteOfDay(now, timeZone) < minutesOfTime(current.workday.end);
    await platform.setBadge(badgeText(view.counted, view.goal, view.workday, invite));
  }

  const readState = async () => parseRuntimeState(await platform.readRuntime());

  async function settings(): Promise<Settings> {
    const row = await db.settings.get(SETTINGS_ROW_ID);
    if (!row) {
      throw new CommandFailure({ code: 'unavailable', messageKey: 'errors.internal' });
    }
    const { id: _id, ...rest } = row;
    return rest;
  }

  async function scheduleInput(state: RuntimeState, current: Settings): Promise<ScheduleInput> {
    const now = clock.now();
    const timeZone = clock.timeZone();
    const today = localDateOf(now, timeZone);
    const remindersToday = await db.sessions
      .where('localDate')
      .equals(today)
      .filter((session) => session.trigger === 'reminder')
      .count();
    const start = dayStartMinute({ now, timeZone, runtime: state });
    return {
      now,
      timeZone,
      workday: current.workday,
      reminders: {
        maxPerDay: REMINDER_OPTIONS.maxPerDay,
        // One setting: the sessions a day space the reminders out over the rest of the day (D76, D81).
        intervalMinutes:
          start === undefined
            ? INTERVAL_LIMITS.max
            : reminderInterval(daySegments(current.workday, start), current.goal.dailyBreaks),
      },
      remindersToday,
      runtime: state,
    };
  }

  /** Recompute the next reminder and set the alarm. A snoozed reminder may come back earlier. */
  async function reschedule(state: RuntimeState): Promise<RuntimeState> {
    const current = await settings();
    const due = nextReminderAt(await scheduleInput(state, current));
    const snoozed = state.pendingSessionId ? state.snoozedUntil : undefined;
    const alarm = [due, snoozed].filter((value): value is number => value !== undefined);
    await platform.setReminderAlarm(alarm.length > 0 ? Math.min(...alarm) : undefined);
    const { nextDueAt: _previous, ...rest } = state;
    const next: RuntimeState = due === undefined ? rest : { ...rest, nextDueAt: due };
    await platform.writeRuntime(next);
    await refreshBadge(next, current);
    return next;
  }

  async function languageOf(current: Settings): Promise<{ t: Translate; language: Language }> {
    const preference = current.general.language;
    const language = resolveLanguage(
      isLanguagePreference(preference) ? preference : 'auto',
      platform.browserLanguages(),
    );
    return { t: await platform.translator(language), language };
  }

  async function programFor(current: Settings, programId: string | null): Promise<ProgramRow | undefined> {
    const wanted = programId ?? current.programs.activeIds[0];
    const program = wanted === undefined ? undefined : await db.programs.get(wanted);
    if (program && program.deletedAt === undefined) {
      return program;
    }
    // The chosen program was deleted elsewhere: fall back to any program.
    return (await db.programs.toArray()).find((row) => row.deletedAt === undefined);
  }

  async function planFor(program: ProgramRow): Promise<SessionPlan> {
    const exercises = await db.exercises.bulkGet(program.steps.map((step) => step.exerciseId));
    const byId = new Map<string, Exercise>(
      exercises.flatMap((exercise) => (exercise ? [[exercise.id, exercise] as const] : [])),
    );
    return planSession(program, byId);
  }

  async function notify(session: Session, current: Settings, _state: RuntimeState): Promise<void> {
    const { t, language } = await languageOf(current);
    const program = await programFor(current, session.programId);
    const plan = program ? await planFor(program) : undefined;
    const seconds = (plan?.steps ?? []).reduce((total, step) => total + step.seconds, 0);
    const name = program ? localizeTexts(program, language).name : '';
    await platform.showNotification(session.id, {
      title: t('reminder.title'),
      message: t('reminder.message', { program: name, minutes: Math.max(1, Math.ceil(seconds / 60)) }),
      buttons: [t('reminder.start'), t('reminder.snooze', { minutes: REMINDER_OPTIONS.snoozeMinutes })],
      requireInteraction: REMINDER_OPTIONS.requireInteraction,
    });
  }

  /** Write a session answer; returns the session as stored. */
  async function answer(
    sessionId: string,
    event: SessionEvent,
    whenChanged?: (session: Session) => Promise<Session>,
  ): Promise<{ session: Session; changed: boolean }> {
    const { result } = await context.commit(PROGRESS_TABLES, async () => {
      const session = await db.sessions.get(sessionId);
      if (!session) {
        throw new CommandFailure({ code: 'invalid', messageKey: 'errors.sessionNotFound' });
      }
      const outcome = applySessionEvent(session, event);
      if (!outcome.ok) {
        throw new CommandFailure({ code: 'invalid', messageKey: 'errors.sessionAlreadyAnswered' });
      }
      if (!outcome.changed) {
        return { session: outcome.session, changed: false };
      }
      await db.sessions.put(outcome.session);
      const stored = whenChanged ? await whenChanged(outcome.session) : outcome.session;
      // Starting moves a break to the day it is done: both days are counted again.
      await refreshDays([session, stored]);
      return { session: stored, changed: true };
    });
    return result;
  }

  /** Create the pending break of a reminder and show it. The previous unanswered one is missed. */
  async function remind(state: RuntimeState): Promise<RuntimeState> {
    const current = await settings();
    const now = clock.now();
    const program = await programFor(current, null);
    if (!program) {
      return state;
    }
    const plan = await planFor(program);
    const deviceId = (await getMeta(db, 'deviceId')) ?? '';
    const session = createSession({
      id: context.newId(),
      deviceId,
      programId: program.id,
      trigger: 'reminder',
      stepsTotal: plan.steps.length,
      now,
      timeZone: clock.timeZone(),
    });
    const previous = state.pendingSessionId;
    await context.commit(PROGRESS_TABLES, async () => {
      const touched: Session[] = [session];
      if (previous) {
        const old = await db.sessions.get(previous);
        const missed = old ? applySessionEvent(old, { type: 'miss', at: now }) : undefined;
        if (missed?.ok && missed.changed) {
          await db.sessions.put(missed.session);
          touched.push(missed.session);
        }
      }
      await db.sessions.put(session);
      await refreshDays(touched);
    });
    if (previous) {
      await platform.clearNotification(previous);
    }
    const { snoozedUntil: _snoozed, ...rest } = state;
    const next: RuntimeState = { ...rest, lastRemindedAt: now, pendingSessionId: session.id };
    await notify(session, current, next);
    return next;
  }

  /** The `reminder` alarm: bring back a snoozed reminder, or create a new one if one is due. */
  async function fire(): Promise<void> {
    let state = await readState();
    const now = clock.now();
    const current = await settings();
    if (state.pendingSessionId && state.snoozedUntil !== undefined && state.snoozedUntil <= now + DUE_TOLERANCE) {
      const session = await db.sessions.get(state.pendingSessionId);
      const { snoozedUntil: _snoozed, ...rest } = state;
      state = rest;
      if (session?.status === 'pending') {
        await notify(session, current, state);
        await reschedule(state);
        return;
      }
    }
    const due = nextReminderAt(await scheduleInput(state, current));
    if (due !== undefined && due <= now + DUE_TOLERANCE) {
      const idle = await platform.idleState(REMINDER_OPTIONS.idleThresholdMinutes * 60);
      if (idle !== 'active') {
        // Away from the desk: no reminder and nothing missed. The next one comes one interval
        // after the user is back (`onIdleChange`).
        await platform.setReminderAlarm(undefined);
        const { nextDueAt: _due, ...rest } = state;
        await platform.writeRuntime(rest);
        return;
      }
      state = await remind(state);
    }
    await reschedule(state);
  }

  /** Every 5 minutes: close what was left open, then re-arm the reminder (alarms can be lost). */
  async function tick(): Promise<void> {
    let state = await readState();
    const now = clock.now();
    const today = localDateOf(now, clock.timeZone());
    const open = (
      await Promise.all(
        (['pending', 'in-progress'] as const).map((status) =>
          db.sessions.where('[status+localDate]').between([status, Dexie.minKey], [status, Dexie.maxKey]).toArray(),
        ),
      )
    ).flat();
    const updates: Session[] = [];
    for (const session of open) {
      const event: SessionEvent | undefined =
        session.status === 'pending' && session.localDate !== today
          ? { type: 'miss', at: now }
          : session.status === 'in-progress' && now - (session.startedAt ?? now) > staleSession
            ? { type: 'abandon', at: now, stepsDone: session.stepsDone, activeSeconds: session.activeSeconds }
            : undefined;
      const outcome = event ? applySessionEvent(session, event) : undefined;
      if (outcome?.ok && outcome.changed) {
        updates.push(outcome.session);
      }
    }
    // Nothing to write on most ticks.
    if (updates.length > 0) {
      await context.commit(PROGRESS_TABLES, async () => {
        await db.sessions.bulkPut(updates);
        await refreshDays(updates);
      });
    }
    if (updates.length > 0) {
      if (state.pendingSessionId && updates.some((session) => session.id === state.pendingSessionId)) {
        await platform.clearNotification(state.pendingSessionId);
        const { pendingSessionId: _pending, snoozedUntil: _snoozed, ...rest } = state;
        state = rest;
      }
    }
    state = { ...state, lastSeenNow: Math.max(state.lastSeenNow ?? 0, now) };
    await reschedule(state);
  }

  /** The answered break no longer waits: forget it, and count the next interval from now. */
  async function breakEnded(sessionId: string): Promise<void> {
    const state = await readState();
    await platform.clearNotification(sessionId);
    const now = clock.now();
    const { pendingSessionId, snoozedUntil, ...rest } = state;
    const still = pendingSessionId === sessionId ? {} : { pendingSessionId, snoozedUntil };
    await reschedule({ ...rest, ...dropUndefined(still), lastBreakEndAt: now });
  }

  /** Only safe when the database works: reminders are skipped in safe mode. */
  const guarded =
    <A extends unknown[]>(work: (...args: A) => Promise<void>) =>
    (...args: A): Promise<void> =>
      queue(async () => {
        try {
          await context.writable();
        } catch {
          return;
        }
        await work(...args);
      });

  return {
    /** Progress writes, for other write units. */
    progress,
    /** Browser start or extension install: reminders wait one interval from now. */
    onBrowserStart: guarded(async () => {
      await platform.ensureAlarms();
      const _current = await settings();
      platform.setIdleThreshold(REMINDER_OPTIONS.idleThresholdMinutes * 60);
      await reschedule({ ...(await readState()), activeSince: clock.now() });
    }),
    /**
     * Away and back. An absence as long as an interval counts as a rest: the next reminder comes one
     * interval after the return. A shorter one (a call, some reading) changes nothing, and a reminder
     * that came due meanwhile is shown at once: it no longer waits a whole interval again.
     */
    onIdleChange: guarded(async (idle: IdleState) => {
      const state = await readState();
      const now = clock.now();
      if (idle !== 'active') {
        if (state.awaySince === undefined) {
          // `idle` is reported once the threshold has passed without input.
          const threshold = idle === 'idle' ? REMINDER_OPTIONS.idleThresholdMinutes * MINUTE : 0;
          await platform.writeRuntime({ ...state, awaySince: now - threshold });
        }
        return;
      }
      const { awaySince, ...rest } = state;
      const current = await settings();
      const interval = (await scheduleInput(rest, current)).reminders.intervalMinutes * MINUTE;
      const longAway = awaySince === undefined || now - awaySince >= interval;
      await reschedule(longAway ? { ...rest, activeSince: now } : rest);
    }),
    onAlarm: guarded(async (name: string) => {
      if (name === 'reminder') {
        await fire();
      } else if (name === 'tick') {
        await tick();
      }
    }),
    /** Settings, time off or the pause changed. */
    reschedule: guarded(async () => {
      const _current = await settings();
      platform.setIdleThreshold(REMINDER_OPTIONS.idleThresholdMinutes * 60);
      await reschedule(await readState());
    }),
    /** Open the break page where the user wants it (a small window by default). */
    openBreak: guarded(async (sessionId?: string) => {
      await platform.openSession(sessionId, REMINDER_OPTIONS.openIn);
    }),
    /** Dev and E2E builds only: remind now, whatever the schedule says. */
    remindNow: guarded(async () => {
      await reschedule(await remind(await readState()));
    }),

    start: (sessionId: string | undefined): Promise<StartedBreak> =>
      queue(async () => {
        await context.writable();
        const current = await settings();
        const state = await readState();
        const now = clock.now();
        let session: Session;
        if (sessionId === undefined) {
          const program = await programFor(current, null);
          if (!program) {
            throw new CommandFailure({ code: 'invalid', messageKey: 'errors.programNotFound' });
          }
          const plan = await planFor(program);
          session = createSession({
            id: context.newId(),
            deviceId: (await getMeta(db, 'deviceId')) ?? '',
            programId: program.id,
            trigger: 'manual',
            stepsTotal: plan.steps.length,
            now,
            timeZone: clock.timeZone(),
          });
          const created = session;
          await context.commit(PROGRESS_TABLES, async () => {
            await db.sessions.put(created);
            await refreshDays([created]);
          });
          return { session, plan };
        }
        ({ session } = await answer(sessionId, { type: 'start', at: now, timeZone: clock.timeZone() }));
        if (state.pendingSessionId === sessionId) {
          await platform.clearNotification(sessionId);
          const { pendingSessionId: _pending, snoozedUntil: _snoozed, ...rest } = state;
          await reschedule(rest);
        }
        const program = await programFor(current, session.programId);
        const plan = program ? await planFor(program) : { programId: '', steps: [], restSeconds: 0 };
        return { session, plan };
      }),

    /**
     * Done or closed early. In one write unit: the session with its XP, one log per step, the
     * day's summary, the lifetime totals and the day's bonuses. Finishing twice returns the
     * stored break with no new reward.
     */
    finish: (
      sessionId: string,
      event: Extract<SessionEvent, { type: 'complete' | 'abandon' }>,
      steps: readonly StepReport[],
    ): Promise<{ session: Session; reward: BreakReward }> =>
      queue(async () => {
        await context.writable();
        let bonuses: BreakReward['bonuses'] = [];
        let xpBefore: number | undefined;
        const { session } = await answer(sessionId, event, async (ended) => {
          xpBefore = await progress.totalXp();
          const rewarded = await progress.rewardBreak(ended, steps);
          await refreshDays([rewarded]);
          bonuses = await progress.grantDayBonuses(rewarded.localDate, rewarded.deviceId, clock.now());
          return rewarded;
        });
        const xpAfter = await progress.totalXp();
        const view = await progress.today(session.localDate);
        await breakEnded(sessionId);
        return {
          session,
          reward: {
            bonuses,
            xpBefore: xpBefore ?? xpAfter,
            xpAfter,
            countedToday: view.counted,
            goal: view.goal,
            streak: view.streak,
          },
        };
      }),

    skip: (sessionId: string): Promise<Session> =>
      queue(async () => {
        await context.writable();
        const { session } = await answer(sessionId, { type: 'skip', at: clock.now() });
        await breakEnded(sessionId);
        return session;
      }),

    snooze: (sessionId: string): Promise<{ until: number }> =>
      queue(async () => {
        await context.writable();
        const _current = await settings();
        const now = clock.now();
        await answer(sessionId, { type: 'snooze', at: now });
        await platform.clearNotification(sessionId);
        const until = now + REMINDER_OPTIONS.snoozeMinutes * MINUTE;
        await reschedule({ ...(await readState()), pendingSessionId: sessionId, snoozedUntil: until });
        return { until };
      }),

    /** The user starts their day (D81): reminders come from now until the end of the workday. */
    startDay: (): Promise<{ startedAt: number }> =>
      queue(async () => {
        await context.writable();
        const state = await readState();
        const now = clock.now();
        if (dayStartMinute({ now, timeZone: clock.timeZone(), runtime: state }) !== undefined && state.dayStartedAt) {
          return { startedAt: state.dayStartedAt };
        }
        const { pausedUntil: _paused, ...rest } = state;
        await reschedule({ ...rest, dayStartedAt: now });
        return { startedAt: now };
      }),

    pauseToday: (): Promise<{ until: number }> =>
      queue(async () => {
        await context.writable();
        const until = endOfLocalDay(clock.now(), clock.timeZone());
        await reschedule({ ...(await readState()), pausedUntil: until });
        return { until };
      }),

    resume: (): Promise<void> =>
      queue(async () => {
        await context.writable();
        const { pausedUntil: _paused, ...rest } = await readState();
        await reschedule(rest);
      }),
  };
}

function dropUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>;
}

export type ReminderService = ReturnType<typeof createReminderService>;
