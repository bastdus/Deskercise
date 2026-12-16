import type { GamificationRules } from '../schemas/rules';
import { addDays, type LocalDate } from '../time/local-date';

/** What the streak needs to know about each date (D75). */
export interface StreakFacts {
  /** The daily goal was reached that day: its `goal:<date>` XP event exists. */
  goalMet(date: LocalDate): boolean;
  /** One of the working weekdays set in the settings. */
  isWorkday(date: LocalDate): boolean;
  /** The first day the goal was reached, if ever: nothing before it can count. */
  first: LocalDate | undefined;
}

/** The XP event id of a goal reached on `date`. */
export const goalId = (date: LocalDate) => `goal:${date}`;

/** Goal dates from `goal:<date>` XP event ids, other ids ignored. */
export function goalDates(ids: Iterable<unknown>): LocalDate[] {
  const dates: LocalDate[] = [];
  for (const id of ids) {
    if (typeof id === 'string' && /^goal:\d{4}-\d{2}-\d{2}$/.test(id)) {
      dates.push(id.slice(5));
    }
  }
  return dates.sort();
}

/** Facts from the goal dates and the working weekdays. */
export function streakFacts(dates: readonly LocalDate[], isWorkday: (date: LocalDate) => boolean): StreakFacts {
  const met = new Set(dates);
  return {
    goalMet: (date) => met.has(date),
    isWorkday,
    first: dates.reduce<LocalDate | undefined>((a, b) => (a === undefined || b < a ? b : a), undefined),
  };
}

/**
 * Workdays in a row with the daily goal reached, counted back from `date` (or from the day
 * before while `date`'s goal is not reached yet: today never breaks it). Days off are skipped,
 * whatever was done on them; a workday without the goal ends it (D75).
 */
export function goalStreak(date: LocalDate, facts: StreakFacts): number {
  if (facts.first === undefined) {
    return 0;
  }
  let streak = 0;
  for (let day = facts.goalMet(date) ? date : addDays(date, -1); day >= facts.first; day = addDays(day, -1)) {
    if (!facts.isWorkday(day)) {
      continue;
    }
    if (!facts.goalMet(day)) {
      break;
    }
    streak += 1;
  }
  return streak;
}

/** XP for reaching the goal on the `day`-th workday in a row: from `fromDay`, more each day, capped. */
export function streakXp(day: number, rules: Pick<GamificationRules, 'streak'>): number {
  const { fromDay, xpPerDay, maxXp } = rules.streak;
  return day < fromDay ? 0 : Math.min(maxXp, xpPerDay * (day - fromDay + 1));
}

/** The XP event id of the streak bonus earned on `date`. */
export const streakId = (date: LocalDate) => `streak:${date}`;
