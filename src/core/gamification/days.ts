import type { LocalDate } from '../time/local-date';
import { isoWeekday } from '../time/zoned';

/** The working weekdays set in the settings (ISO: 1 = Monday … 7 = Sunday). */
export interface DayCalendar {
  workdays: readonly number[];
}

export function isWorkday(date: LocalDate, calendar: DayCalendar): boolean {
  return calendar.workdays.includes(isoWeekday(date));
}

/** What the toolbar badge shows. */
export const START_BADGE = '▶';

/**
 * Toolbar badge: a check mark once today's goal is reached; ▶ on a workday not started yet
 * (`invite`, D81); then progress toward the goal; nothing on a quiet rest day.
 */
export function badgeText(counted: number, goal: number, workday: boolean, invite = false): string {
  if (goal > 0 && counted >= goal) {
    return '✓';
  }
  if (invite) {
    return START_BADGE;
  }
  return workday || counted > 0 ? `${counted}/${goal}` : '';
}
