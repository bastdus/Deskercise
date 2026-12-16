import type { LocalDate } from '../time/local-date';
import { isoWeekday } from '../time/zoned';

/** The working weekdays set in the settings (ISO: 1 = Monday … 7 = Sunday). */
export interface DayCalendar {
  workdays: readonly number[];
}

export function isWorkday(date: LocalDate, calendar: DayCalendar): boolean {
  return calendar.workdays.includes(isoWeekday(date));
}

/** Toolbar badge: progress toward today's goal, a check mark once reached, nothing on a quiet rest day. */
export function badgeText(counted: number, goal: number, workday: boolean): string {
  if (goal > 0 && counted >= goal) {
    return '✓';
  }
  return workday || counted > 0 ? `${counted}/${goal}` : '';
}
