import { buildDailySummary, sameCounts } from '@/core/aggregates/daily-summary';
import { applyBonus, applySummaryChange, progressCounters } from '@/core/aggregates/totals';
import { type DayCalendar, isWorkday } from '@/core/gamification/days';
import { advanceStreak, type DayFacts, displayedStreak, refoldStreak } from '@/core/gamification/streak';
import { type BonusFact, type DoneStep, dayBonuses, exerciseXp, sessionReward } from '@/core/gamification/xp';
import { initialStreak, type StreakState } from '@/core/schemas/aggregates';
import type { ExerciseLog, Session } from '@/core/schemas/history';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import type { Measure } from '@/core/schemas/primitives';
import type { Settings } from '@/core/schemas/settings';
import type { DailySummary } from '@/core/schemas/summary';
import { addDays, type LocalDate } from '@/core/time/local-date';
import { getAggregate, getCarryOver, getTotals, setAggregate } from '@/db/aggregates';
import type { TableName } from '@/db/schema';
import type { BackgroundContext } from './context';
import type { Rules } from './rules';

/** Every table a progress update reads or writes: list them in the write unit. */
export const PROGRESS_TABLES = [
  'sessions',
  'exerciseLogs',
  'exercises',
  'dailySummaries',
  'aggregates',
  'xpEvents',
  'settings',
  'timeOff',
] as const satisfies readonly TableName[];

/** What the page reports for each step it showed. */
export interface StepReport {
  index: number;
  exerciseId: string;
  status: 'done' | 'skipped';
  measure: Measure;
  activeSeconds: number;
}

export type { BreakReward } from '@/messaging/contract';

/**
 * Progress kept in step with sessions: daily summaries, lifetime totals, XP of breaks, day
 * bonuses and the streak. Every function runs inside a write unit holding `PROGRESS_TABLES`.
 */
export function createProgress({ db, clock }: BackgroundContext, rules: Rules) {
  async function settings(): Promise<Settings> {
    const row = await db.settings.get(SETTINGS_ROW_ID);
    if (!row) {
      throw new Error('Settings are missing');
    }
    const { id: _id, ...rest } = row;
    return rest;
  }

  async function calendar(current: Settings): Promise<DayCalendar> {
    const timeOff = await db.timeOff.filter((range) => range.deletedAt === undefined).toArray();
    return { workdays: current.workday.days, timeOff };
  }

  const effectiveGoal = (summary: DailySummary | undefined, current: Settings) =>
    Math.min(
      summary && summary.counted > 0 ? summary.goalSnapshot : current.goal.dailyBreaks,
      current.reminders.maxPerDay,
    );

  /** Rebuild one day's summary from its rows, and move the lifetime totals by the difference. */
  async function refreshDay(localDate: LocalDate, deviceId: string): Promise<DailySummary> {
    const current = await settings();
    const [sessions, logs, previous] = await Promise.all([
      db.sessions
        .where('localDate')
        .equals(localDate)
        .filter((session) => session.deviceId === deviceId)
        .toArray(),
      db.exerciseLogs
        .where('localDate')
        .equals(localDate)
        .filter((log) => log.deviceId === deviceId)
        .toArray(),
      db.dailySummaries.get([localDate, deviceId]),
    ]);
    // A rolled-up day has no rows left to rebuild from: its summary is the record.
    if (previous?.detail === 'rolled-up') {
      return previous;
    }
    const next = buildDailySummary({
      localDate,
      deviceId,
      sessions,
      logs,
      goal: current.goal.dailyBreaks,
      workday: isWorkday(localDate, await calendar(current)),
      previous,
      now: clock.now(),
    });
    if (previous && sameCounts(previous, next)) {
      return previous;
    }
    await db.dailySummaries.put(next);
    await setAggregate(db, 'totals', applySummaryChange(await getTotals(db), previous, next));
    return next;
  }

  /**
   * Check many days against rows already read (the rollup): settings, calendar and totals are
   * read once, changed summaries written in bulk. Rolled-up days are left as they are.
   */
  async function healDays(
    keys: readonly { localDate: LocalDate; deviceId: string }[],
    sessions: readonly Session[],
    logs: readonly ExerciseLog[],
  ): Promise<number> {
    if (keys.length === 0) {
      return 0;
    }
    const current = await settings();
    const days = await calendar(current);
    const previous = await db.dailySummaries.bulkGet(
      keys.map((key) => [key.localDate, key.deviceId] as [string, string]),
    );
    const group = <T extends { localDate: string; deviceId: string }>(rows: readonly T[]) => {
      const map = new Map<string, T[]>();
      for (const row of rows) {
        const id = `${row.localDate}|${row.deviceId}`;
        map.set(id, [...(map.get(id) ?? []), row]);
      }
      return map;
    };
    const sessionsByDay = group(sessions);
    const logsByDay = group(logs);
    let totals = await getTotals(db);
    const changed: DailySummary[] = [];
    keys.forEach((key, position) => {
      const before = previous[position];
      if (before?.detail === 'rolled-up') {
        return;
      }
      const id = `${key.localDate}|${key.deviceId}`;
      const next = buildDailySummary({
        localDate: key.localDate,
        deviceId: key.deviceId,
        sessions: sessionsByDay.get(id) ?? [],
        logs: logsByDay.get(id) ?? [],
        goal: current.goal.dailyBreaks,
        workday: isWorkday(key.localDate, days),
        previous: before,
        now: clock.now(),
      });
      if (before && sameCounts(before, next)) {
        return;
      }
      changed.push(next);
      totals = applySummaryChange(totals, before, next);
    });
    if (changed.length > 0) {
      await db.dailySummaries.bulkPut(changed);
      await setAggregate(db, 'totals', totals);
    }
    return changed.length;
  }

  async function totalXp(): Promise<number> {
    const counters = progressCounters(await getTotals(db), await getCarryOver(db));
    return Object.values(counters.xp).reduce((sum, xp) => sum + xp, 0);
  }

  /** The finished break with its XP, and one log per step shown (deterministic ids). */
  async function rewardBreak(ended: Session, steps: readonly StepReport[]): Promise<Session> {
    const exercises = await db.exercises.bulkGet(steps.map((step) => step.exerciseId));
    const doneSteps: DoneStep[] = [];
    const logs: ExerciseLog[] = steps.flatMap((step, position) => {
      const exercise = exercises[position];
      if (!exercise) {
        return [];
      }
      const done: DoneStep = {
        measure: step.measure,
        perSide: exercise.perSide,
        difficulty: exercise.difficulty as DoneStep['difficulty'],
      };
      if (step.status === 'done') {
        doneSteps.push(done);
      }
      return [
        {
          id: `${ended.id}:${step.index}`,
          sessionId: ended.id,
          deviceId: ended.deviceId,
          localDate: ended.localDate,
          exerciseId: step.exerciseId,
          index: step.index,
          status: step.status,
          measure: step.measure,
          activeSeconds: step.activeSeconds,
          xp: step.status === 'done' ? exerciseXp(done, rules.gamification) : 0,
          // Snapshots keep stats right after the exercise is edited or deleted.
          zone: exercise.bodyZone,
          tags: exercise.tags,
          discreet: exercise.discreet,
        },
      ];
    });
    const today = await db.sessions.where('localDate').equals(ended.localDate).toArray();
    const reward = sessionReward(ended, doneSteps, today, rules.gamification);
    const session: Session = {
      ...ended,
      xp: reward.xp,
      ...(reward.comboIndex > 0 ? { comboIndex: reward.comboIndex } : {}),
    };
    await db.exerciseLogs.bulkPut(logs);
    await db.sessions.put(session);
    return session;
  }

  /** Goal and perfect day for a date, once each; their XP goes to the lifetime totals. */
  async function grantDayBonuses(localDate: LocalDate, deviceId: string, now: number): Promise<BonusFact[]> {
    const current = await settings();
    const summaries = await db.dailySummaries.where('localDate').equals(localDate).toArray();
    const own = summaries.find((summary) => summary.deviceId === deviceId);
    const granted = new Set(await db.xpEvents.where('localDate').equals(localDate).primaryKeys());
    const facts = dayBonuses(
      {
        localDate,
        countedToday: summaries.reduce((sum, summary) => sum + summary.counted, 0),
        goal: effectiveGoal(own, current),
        interruptions: summaries.reduce((sum, summary) => sum + summary.skipped + summary.missed, 0),
        granted,
      },
      rules.gamification,
    );
    if (facts.length > 0) {
      await db.xpEvents.bulkPut(
        facts.map((fact) => ({ id: fact.id, kind: fact.kind, amount: fact.amount, localDate, deviceId, at: now })),
      );
      let totals = await getTotals(db);
      for (const fact of facts) {
        totals = applyBonus(totals, deviceId, fact.amount);
      }
      await setAggregate(db, 'totals', totals);
    }
    return facts;
  }

  /** Which days were active and which were workdays, from `from` on. */
  async function dayFacts(from: LocalDate, current: Settings): Promise<DayFacts> {
    const [summaries, restored, days] = await Promise.all([
      db.dailySummaries.where('localDate').aboveOrEqual(from).toArray(),
      getAggregate(db, 'restoredActivity'),
      calendar(current),
    ]);
    const counted = new Map<LocalDate, number>();
    for (const summary of summaries) {
      counted.set(summary.localDate, (counted.get(summary.localDate) ?? 0) + summary.counted);
    }
    const restoredDays = new Set(restored ?? []);
    const min = rules.gamification.streak.minCountedBreaks;
    return {
      isActive: (date) => (counted.get(date) ?? 0) >= min || restoredDays.has(date),
      isWorkday: (date) => isWorkday(date, days),
    };
  }

  async function streakState(today: LocalDate): Promise<StreakState> {
    return (await getAggregate(db, 'streak')) ?? initialStreak(today);
  }

  /** Settle every day before today (tick, startup, end of a break). */
  async function settleStreak(today: LocalDate): Promise<StreakState> {
    const state = await streakState(today);
    const yesterday = addDays(today, -1);
    if (state.evaluatedThrough >= yesterday) {
      return state;
    }
    const from = addDays(state.anchor?.evaluatedThrough ?? state.evaluatedThrough, 1);
    const next = advanceStreak(state, yesterday, await dayFacts(from, await settings()), rules.gamification.streak);
    await setAggregate(db, 'streak', next);
    return next;
  }

  /** True when days before today are still to be settled (read outside a write unit). */
  async function streakBehind(today: LocalDate): Promise<boolean> {
    return (await streakState(today)).evaluatedThrough < addDays(today, -1);
  }

  /** Fold the recent days again, after time off changed. */
  async function refold(today: LocalDate): Promise<StreakState> {
    const state = await settleStreak(today);
    if (!state.anchor) {
      return state;
    }
    const facts = await dayFacts(addDays(state.anchor.evaluatedThrough, 1), await settings());
    const next = refoldStreak(state, facts, rules.gamification.streak);
    await setAggregate(db, 'streak', next);
    return next;
  }

  /**
   * Fold the whole history again (after a backup was merged): from the first known day to
   * yesterday. The best streak never decreases, and a longer current streak kept by the mirror
   * (restored after a data loss) is not cut short by an older backup.
   */
  async function rebuildStreak(today: LocalDate): Promise<StreakState> {
    const [state, first, restored] = await Promise.all([
      streakState(today),
      db.dailySummaries.orderBy('localDate').first(),
      getAggregate(db, 'restoredActivity'),
    ]);
    const from = [first?.localDate, ...(restored ?? [])]
      .filter((date): date is LocalDate => date !== undefined)
      .sort()[0];
    const yesterday = addDays(today, -1);
    if (from === undefined || from > yesterday) {
      return settleStreak(today);
    }
    const folded = advanceStreak(
      initialStreak(from),
      yesterday,
      await dayFacts(from, await settings()),
      rules.gamification.streak,
    );
    const next = folded.current >= state.current ? folded : state;
    const result = { ...next, best: Math.max(folded.best, state.best) };
    await setAggregate(db, 'streak', result);
    return result;
  }

  /** Today at a glance: counted breaks, the goal, the day type and the streak shown. */
  async function today(localDate: LocalDate) {
    const current = await settings();
    const [summaries, streak, days] = await Promise.all([
      db.dailySummaries.where('localDate').equals(localDate).toArray(),
      streakState(localDate),
      calendar(current),
    ]);
    const counted = summaries.reduce((sum, summary) => sum + summary.counted, 0);
    const goal = Math.min(
      summaries.find((summary) => summary.counted > 0)?.goalSnapshot ?? current.goal.dailyBreaks,
      current.reminders.maxPerDay,
    );
    const active = counted >= rules.gamification.streak.minCountedBreaks;
    return { counted, goal, workday: isWorkday(localDate, days), streak: displayedStreak(streak, active) };
  }

  return {
    refreshDay,
    healDays,
    rewardBreak,
    grantDayBonuses,
    settleStreak,
    streakBehind,
    refold,
    rebuildStreak,
    today,
    totalXp,
  };
}

export type Progress = ReturnType<typeof createProgress>;
