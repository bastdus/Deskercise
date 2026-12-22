import type { Settings } from '@/core/schemas/settings';

export type WorkdayDraft = Pick<Settings['workday'], 'days' | 'end' | 'lunch'>;

/** Why a workday cannot be saved, as a message key; undefined when it can. */
export function workdayProblem(workday: WorkdayDraft): string | undefined {
  if (workday.days.length === 0) {
    return 'schedule.errors.noDays';
  }
  const { lunch } = workday;
  if (lunch && lunch.start >= lunch.end) {
    return 'schedule.errors.lunchEndBeforeStart';
  }
  if (lunch && lunch.end > workday.end) {
    return 'schedule.errors.lunchOutside';
  }
  return undefined;
}

/** Short weekday names, Monday first (ISO 1 … 7). */
export function weekdayNames(locale: string, width: 'short' | 'long' = 'short'): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' });
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, day) => format.format(Date.UTC(2024, 0, 1 + day)));
}
