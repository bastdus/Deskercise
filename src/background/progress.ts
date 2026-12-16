import { buildDailySummary, sameCounts } from '@/core/aggregates/daily-summary';
import { applyBonus, applySummaryChange, progressCounters } from '@/core/aggregates/totals';
import { type DayCalendar, isWorkday } from '@/core/gamification/days';
import { fullWeekId, isFullWeek, type WeekFacts, weekStart, weekStreak } from '@/core/gamification/week';
import { type BonusFact, type DoneStep, dayBonuses, exerciseXp, sessionReward } from '@/core/gamification/xp';
import type { ExerciseLog, Session } from '@/core/schemas/history';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import type { Measure } from '@/core/schemas/primitives';
import type { Settings } from '@/core/schemas/settings';
import type { DailySummary } from '@/core/schemas/summary';
import type { LocalDate } from '@/core/time/local-date';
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

  const calendar = (current: Settings): DayCalendar => ({ workdays: current.workday.days });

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
      workday: isWorkday(localDate, calendar(current)),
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
    const days = calendar(current);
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
      const done: DoneStep = { measure: step.measure };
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
          zone: exercise.zones[0] ?? 'full-body',
          tags: [],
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

  /** Goal, perfect day and full week for a date, once each; their XP goes to the lifetime totals. */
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
    const week = await fullWeekBonus(localDate, current);
    if (week) {
      facts.push(week);
    }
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
  async function dayFacts(from: LocalDate, current: Settings): Promise<WeekFacts> {
    const [summaries, restored] = await Promise.all([
      db.dailySummaries.where('localDate').aboveOrEqual(from).toArray(),
      getAggregate(db, 'restoredActivity'),
    ]);
    const counted = new Map<LocalDate, number>();
    for (const summary of summaries) {
      counted.set(summary.localDate, (counted.get(summary.localDate) ?? 0) + summary.counted);
    }
    const restoredDays = new Set(restored ?? []);
    const min = rules.gamification.streak.minCountedBreaks;
    const days = calendar(current);
    return {
      isActive: (date) => (counted.get(date) ?? 0) >= min || restoredDays.has(date),
      isWorkday: (date) => isWorkday(date, days),
    };
  }

  /** The full-week bonus once the week's last missing workday gets its break (D73). */
  async function fullWeekBonus(localDate: LocalDate, current: Settings): Promise<BonusFact | undefined> {
    const id = fullWeekId(localDate);
    const { minWorkdays, xp } = rules.gamification.fullWeek;
    if (await db.xpEvents.get(id)) {
      return undefined;
    }
    const facts = await dayFacts(weekStart(localDate), current);
    return isFullWeek(localDate, facts, minWorkdays) ? { id, kind: 'week', amount: xp } : undefined;
  }

  /** Today at a glance: counted breaks, the goal, the day type and the streak shown. */
  async function today(localDate: LocalDate) {
    const current = await settings();
    const [summaries, facts] = await Promise.all([
      db.dailySummaries.where('localDate').equals(localDate).toArray(),
      dayFacts(weekStart(localDate), current),
    ]);
    const counted = summaries.reduce((sum, summary) => sum + summary.counted, 0);
    const goal = Math.min(
      summaries.find((summary) => summary.counted > 0)?.goalSnapshot ?? current.goal.dailyBreaks,
      current.reminders.maxPerDay,
    );
    return { counted, goal, workday: isWorkday(localDate, calendar(current)), streak: weekStreak(localDate, facts) };
  }

  return {
    refreshDay,
    healDays,
    rewardBreak,
    grantDayBonuses,
    today,
    totalXp,
  };
}

export type Progress = ReturnType<typeof createProgress>;
