import { isWorkday } from '@/core/gamification/days';
import { displayedStreak, recentMisses } from '@/core/gamification/streak';
import type { StreakState } from '@/core/schemas/aggregates';
import type { TimeOff } from '@/core/schemas/library';
import type { DailySummary } from '@/core/schemas/summary';
import type { LocalDate } from '@/core/time/local-date';
import { readSettings } from './settings';
import type { ReadStore } from './store';

/**
 * Progress for pages, read without Zod (it stays out of the popup bundle, D36): rows are
 * checked field by field, and anything unexpected reads as zero.
 */
export interface ProgressView {
  totalXp: number;
  countedToday: number;
  goal: number;
  workday: boolean;
  streak: number;
  bestStreak: number;
  freezes: number;
  lastActiveDate: LocalDate | undefined;
  /** Recent workdays a freeze covered or that ended the streak ("Were you away?"). */
  recentMisses: LocalDate[];
  workdays: number[];
  timeOff: { from: LocalDate; to: LocalDate }[];
  /** Counted breaks, exercises done and active seconds, over every device (the Profile tab). */
  lifetime: { breaks: number; exercises: number; activeSeconds: number };
}

const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0);
const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dates = (value: unknown): LocalDate[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && DATE.test(item)) : [];

async function aggregate(store: ReadStore, key: string): Promise<Record<string, unknown>> {
  const row = await store.get<{ key: string; value: unknown }>('aggregates', key);
  return record(row?.value);
}

/** Lifetime counters, summed over the devices this history came from. */
export function lifetimeOf(totals: Record<string, unknown>): ProgressView['lifetime'] {
  const lifetime = { breaks: 0, exercises: 0, activeSeconds: 0 };
  for (const device of Object.values(record(totals.devices))) {
    const counters = record(device);
    lifetime.breaks += count(counters.countedBreaks);
    lifetime.exercises += count(counters.exercises);
    lifetime.activeSeconds += count(counters.activeSeconds);
  }
  return lifetime;
}

/** Lifetime XP: per device, the higher of the local count and what a restore carried over. */
export function totalXpOf(totals: Record<string, unknown>, carryOver: Record<string, unknown>): number {
  const devices = record(totals.devices);
  const ids = new Set([...Object.keys(devices), ...Object.keys(carryOver)]);
  let total = 0;
  for (const id of ids) {
    const local = record(devices[id]);
    total += Math.max(count(local.sessionXp) + count(local.bonusXp), count(record(carryOver[id]).xp));
  }
  return total;
}

export async function readProgress(
  store: ReadStore,
  today: LocalDate,
  options: { retroDays: number; minCountedBreaks: number },
): Promise<ProgressView | undefined> {
  const [settings, totals, carryOver, streakRaw, summaries, timeOffRows] = await Promise.all([
    readSettings(store),
    aggregate(store, 'totals'),
    aggregate(store, 'carryOver'),
    aggregate(store, 'streak'),
    store.getAll<DailySummary>('dailySummaries', { index: 'localDate', range: IDBKeyRange.only(today) }),
    store.getAll<TimeOff>('timeOff'),
  ]);
  if (!settings) {
    return undefined;
  }
  const countedToday = summaries.reduce((sum, summary) => sum + count(summary.counted), 0);
  const goal = Math.min(
    summaries.find((summary) => count(summary.counted) > 0)?.goalSnapshot ?? settings.goal.dailyBreaks,
    settings.reminders.maxPerDay,
  );
  const timeOff = timeOffRows.filter((range) => range.deletedAt === undefined);
  const lastActive = typeof streakRaw.lastActiveDate === 'string' ? streakRaw.lastActiveDate : undefined;
  const streak: StreakState = {
    evaluatedThrough: typeof streakRaw.evaluatedThrough === 'string' ? streakRaw.evaluatedThrough : today,
    current: count(streakRaw.current),
    best: count(streakRaw.best),
    freezes: count(streakRaw.freezes),
    earnProgress: count(streakRaw.earnProgress),
    frozenDates: dates(streakRaw.frozenDates),
    resetDates: dates(streakRaw.resetDates),
    ...(lastActive ? { lastActiveDate: lastActive } : {}),
  };
  const calendar = { workdays: settings.workday.days, timeOff };
  return {
    totalXp: totalXpOf(totals, carryOver),
    countedToday,
    goal,
    workday: isWorkday(today, calendar),
    streak: displayedStreak(streak, countedToday >= options.minCountedBreaks),
    bestStreak: Math.max(streak.best, displayedStreak(streak, countedToday >= options.minCountedBreaks)),
    freezes: streak.freezes,
    lastActiveDate: countedToday > 0 ? today : streak.lastActiveDate,
    // Days marked as time off since are no longer misses.
    recentMisses: recentMisses(streak, today, options.retroDays).filter((date) => isWorkday(date, calendar)),
    workdays: settings.workday.days,
    timeOff,
    lifetime: lifetimeOf(totals),
  };
}
