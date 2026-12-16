import { addDays, type LocalDate } from '../time/local-date';
import { isoWeekday } from '../time/zoned';

/** What the week rules need to know about each date (D73). */
export interface WeekFacts {
  /** At least `minCountedBreaks` counted breaks that day. */
  isActive(date: LocalDate): boolean;
  /** One of the working weekdays set in the settings. */
  isWorkday(date: LocalDate): boolean;
}

/** The Monday of `date`'s week. */
export function weekStart(date: LocalDate): LocalDate {
  return addDays(date, 1 - isoWeekday(date));
}

/** The seven dates of `date`'s week, Monday first. */
export function weekDates(date: LocalDate): LocalDate[] {
  const monday = weekStart(date);
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

/**
 * Days in a row with a break, this week only: counted back from today (or from yesterday while
 * today has no break yet, so today never breaks anything) down to Monday. A workday without a
 * break ends it; a day off without one is skipped, and a day off with one counts.
 */
export function weekStreak(today: LocalDate, days: WeekFacts): number {
  const monday = weekStart(today);
  let streak = 0;
  for (let date = today; date >= monday; date = addDays(date, -1)) {
    if (days.isActive(date)) {
      streak += 1;
    } else if (date !== today && days.isWorkday(date)) {
      break;
    }
  }
  return streak;
}

/** A break on every workday of the week, in a week of at least `minWorkdays` workdays. */
export function isFullWeek(date: LocalDate, days: WeekFacts, minWorkdays: number): boolean {
  const workdays = weekDates(date).filter((day) => days.isWorkday(day));
  return workdays.length >= minWorkdays && workdays.every((day) => days.isActive(day));
}

/** Granted once per week, keyed by its Monday. */
export function fullWeekId(date: LocalDate): string {
  return `week:${weekStart(date)}`;
}
