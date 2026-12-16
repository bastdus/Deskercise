import { isWorkday } from '@/core/gamification/days';
import { weekStreak } from '@/core/gamification/week';
import type { DailySummary } from '@/core/schemas/summary';
import { addDays, type LocalDate } from '@/core/time/local-date';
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
  /** Days in a row with a break, this week (D73). */
  streak: number;
  /** Weeks with a break every workday. */
  fullWeeks: number;
  lastActiveDate: LocalDate | undefined;
  workdays: number[];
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

/** Days looked back for the last active one (the mascot gets sleepy after a few quiet workdays). */
const LOOK_BACK_DAYS = 60;

export async function readProgress(
  store: ReadStore,
  today: LocalDate,
  options: { minCountedBreaks: number },
): Promise<ProgressView | undefined> {
  const [settings, totals, carryOver, restoredRow, summaries, weeks] = await Promise.all([
    readSettings(store),
    aggregate(store, 'totals'),
    aggregate(store, 'carryOver'),
    store.get<{ value: unknown }>('aggregates', 'restoredActivity'),
    store.getAll<DailySummary>('dailySummaries', {
      index: 'localDate',
      range: IDBKeyRange.bound(addDays(today, -LOOK_BACK_DAYS), today),
    }),
    store.getAll<{ id: string }>('xpEvents', { range: IDBKeyRange.bound('week:', 'week:\uffff') }),
  ]);
  if (!settings) {
    return undefined;
  }
  const counted = new Map<LocalDate, number>();
  for (const summary of summaries) {
    counted.set(summary.localDate, (counted.get(summary.localDate) ?? 0) + count(summary.counted));
  }
  const restored = new Set(dates(restoredRow?.value));
  const isActive = (date: LocalDate) => (counted.get(date) ?? 0) >= options.minCountedBreaks || restored.has(date);
  const countedToday = counted.get(today) ?? 0;
  const todays = summaries.filter((summary) => summary.localDate === today);
  const goal = Math.min(
    todays.find((summary) => count(summary.counted) > 0)?.goalSnapshot ?? settings.goal.dailyBreaks,
    settings.reminders.maxPerDay,
  );
  const calendar = { workdays: settings.workday.days };
  const activeDates = [...new Set([...counted.keys(), ...restored])].filter((date) => date <= today && isActive(date));
  return {
    totalXp: totalXpOf(totals, carryOver),
    countedToday,
    goal,
    workday: isWorkday(today, calendar),
    streak: weekStreak(today, { isActive, isWorkday: (date) => isWorkday(date, calendar) }),
    fullWeeks: weeks.length,
    lastActiveDate: activeDates.sort().at(-1),
    workdays: settings.workday.days,
    lifetime: lifetimeOf(totals),
  };
}
