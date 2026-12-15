import { addDays, type LocalDate } from '../time/local-date';
import { isoWeekday } from '../time/zoned';

/** Working weekdays and time off: what makes a date a workday or a rest day (§6.2). */
export interface DayCalendar {
  workdays: readonly number[];
  timeOff: readonly { from: LocalDate; to: LocalDate }[];
}

export function isWorkday(date: LocalDate, calendar: DayCalendar): boolean {
  return (
    calendar.workdays.includes(isoWeekday(date)) &&
    !calendar.timeOff.some((range) => range.from <= date && date <= range.to)
  );
}

/** Contiguous ranges of dates, to store a list of days as few time-off rows. */
export function toRanges(dates: readonly LocalDate[]): { from: LocalDate; to: LocalDate }[] {
  const sorted = [...new Set(dates)].sort();
  const ranges: { from: LocalDate; to: LocalDate }[] = [];
  for (const date of sorted) {
    const last = ranges.at(-1);
    if (last && addDays(last.to, 1) === date) {
      last.to = date;
    } else {
      ranges.push({ from: date, to: date });
    }
  }
  return ranges;
}

/** Toolbar badge: progress toward today's goal, a check mark once reached, nothing on a quiet rest day. */
export function badgeText(counted: number, goal: number, workday: boolean): string {
  if (goal > 0 && counted >= goal) {
    return '✓';
  }
  return workday || counted > 0 ? `${counted}/${goal}` : '';
}
