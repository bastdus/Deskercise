import type { Settings } from '@/core/schemas/settings';

export type WorkdayDraft = Pick<Settings['workday'], 'days' | 'start' | 'end' | 'lunch'>;

/** Why a workday cannot be saved, as a message key; undefined when it can. */
export function workdayProblem(workday: WorkdayDraft): string | undefined {
  if (workday.days.length === 0) {
    return 'schedule.errors.noDays';
  }
  if (workday.start >= workday.end) {
    return 'schedule.errors.endBeforeStart';
  }
  const { lunch } = workday;
  if (lunch && lunch.start >= lunch.end) {
    return 'schedule.errors.lunchEndBeforeStart';
  }
  if (lunch && (lunch.start < workday.start || lunch.end > workday.end)) {
    return 'schedule.errors.lunchOutside';
  }
  return undefined;
}

/** Choices with the current value kept, even when it is not one of the usual ones. */
export function withCurrent(options: readonly number[], current: number): number[] {
  return [...new Set([...options, current])].sort((a, b) => a - b);
}

/** Short weekday names, Monday first (ISO 1 … 7). */
export function weekdayNames(locale: string, width: 'short' | 'long' = 'short'): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' });
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, day) => format.format(Date.UTC(2024, 0, 1 + day)));
}

/** "22 Dec – 2 Jan" in the reader's language. */
export function formatDateRange(locale: string, from: string, to: string): string {
  const format = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const date = (value: string) => new Date(`${value}T00:00:00Z`);
  return from === to ? format.format(date(from)) : format.formatRange(date(from), date(to));
}
