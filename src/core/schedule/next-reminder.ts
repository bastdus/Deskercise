import type { RuntimeState } from '../schemas/runtime';
import type { Settings } from '../schemas/settings';
import { addDays, type LocalDate, localDateOf, minuteOfDay } from '../time/local-date';
import { instantAt, isoWeekday, minutesOfTime } from '../time/zoned';

const MINUTE = 60_000;
/** How far ahead to look for a working moment (a long vacation, or a year of weekends). */
const HORIZON_DAYS = 400;

export interface ScheduleInput {
  now: number;
  timeZone: string;
  workday: Pick<Settings['workday'], 'days' | 'start' | 'end' | 'lunch'>;
  reminders: Pick<Settings['reminders'], 'maxPerDay'> & {
    /** From the workday and the sessions a day (`reminderInterval`). */
    intervalMinutes: number;
  };
  /** Reminders already sent on the local date of `now`. */
  remindersToday: number;
  runtime: Pick<RuntimeState, 'activeSince' | 'lastRemindedAt' | 'lastBreakEndAt' | 'pausedUntil'>;
}

export type BlockedReason = 'paused' | 'day-off' | 'cap-reached' | 'before-hours' | 'lunch' | 'after-hours';

/** The working segments of a day: morning and afternoon around lunch, as instants. */
function segments(date: LocalDate, input: ScheduleInput): [number, number][] {
  const { workday, timeZone } = input;
  const at = (time: string) => instantAt(date, minutesOfTime(time), timeZone);
  const start = at(workday.start);
  const end = at(workday.end);
  const lunch = workday.lunch;
  if (!lunch || lunch.end <= workday.start || lunch.start >= workday.end) {
    return [[start, end]];
  }
  const lunchStart = Math.max(start, at(lunch.start));
  const lunchEnd = Math.min(end, at(lunch.end));
  return [
    [start, lunchStart],
    [lunchEnd, end],
  ];
}

/** Shortest and longest spacing between reminders, in minutes, and its rounding step. */
export const INTERVAL_LIMITS = { min: 15, max: 240, step: 5 } as const;

/** Minutes of each working segment of a day: morning and afternoon around lunch. */
function segmentMinutes(workday: ScheduleInput['workday']): number[] {
  const start = minutesOfTime(workday.start);
  const end = minutesOfTime(workday.end);
  const lunch = workday.lunch;
  if (!lunch || lunch.end <= workday.start || lunch.start >= workday.end) {
    return [Math.max(0, end - start)];
  }
  return [
    Math.max(0, Math.min(end, minutesOfTime(lunch.start)) - start),
    Math.max(0, end - Math.max(start, minutesOfTime(lunch.end))),
  ];
}

/**
 * The spacing between reminders that fits `sessions` of them into a workday, with some room left
 * for the sessions themselves: one interval after each segment starts, then every interval (D76).
 * The workday's length divided by `sessions + 1`, rounded down to 5 min, shortened while the
 * segments do not hold enough reminders; within 15 min and 4 h.
 */
export function reminderInterval(workday: ScheduleInput['workday'], sessions: number): number {
  const { min, max, step } = INTERVAL_LIMITS;
  const lengths = segmentMinutes(workday);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const fits = (interval: number) =>
    lengths.reduce((count, length) => count + Math.max(0, Math.ceil(length / interval) - 1), 0) >= sessions;
  let interval = Math.min(max, Math.max(min, Math.floor(total / (Math.max(1, sessions) + 1) / step) * step));
  while (interval > min && !fits(interval)) {
    interval -= step;
  }
  return interval;
}

/**
 * When the next reminder is due (docs/ARCHITECTURE.md, reminder pipeline). A reminder comes one
 * interval after the latest of: the last reminder, the end of the last break, the browser start or
 * return from idle, and the start of each working segment (so nobody is reminded the minute they
 * arrive or come back from lunch). Days off, time off, the pause and the daily cap are skipped.
 * Undefined when no working moment exists in the next 400 days.
 */
export function nextReminderAt(input: ScheduleInput): number | undefined {
  const interval = input.reminders.intervalMinutes * MINUTE;
  const { runtime, now } = input;
  const anchors = [runtime.activeSince, runtime.lastRemindedAt, runtime.lastBreakEndAt].filter(
    (value): value is number => value !== undefined,
  );
  const anchor = anchors.length > 0 ? Math.max(...anchors) : now;
  // A reminder that should already have fired (the computer slept) fires now.
  const earliest = Math.max(anchor + interval, runtime.pausedUntil ?? 0, now);
  const today = localDateOf(now, input.timeZone);
  for (let offset = 0; offset < HORIZON_DAYS; offset++) {
    const date = addDays(today, offset);
    if (!input.workday.days.includes(isoWeekday(date))) {
      continue;
    }
    if (offset === 0 && input.remindersToday >= input.reminders.maxPerDay) {
      continue;
    }
    for (const [from, to] of segments(date, input)) {
      const at = Math.max(earliest, from + interval);
      if (at < to) {
        return at;
      }
    }
  }
  return undefined;
}

/** Why no reminder can come right now, for the popup ("Paused for today", "Lunch break"…). */
export function blockedReason(input: ScheduleInput): BlockedReason | undefined {
  const { now, timeZone, workday } = input;
  if ((input.runtime.pausedUntil ?? 0) > now) {
    return 'paused';
  }
  const today = localDateOf(now, timeZone);
  if (!workday.days.includes(isoWeekday(today))) {
    return 'day-off';
  }
  if (input.remindersToday >= input.reminders.maxPerDay) {
    return 'cap-reached';
  }
  const minute = minuteOfDay(now, timeZone);
  if (minute < minutesOfTime(workday.start)) {
    return 'before-hours';
  }
  if (minute >= minutesOfTime(workday.end)) {
    return 'after-hours';
  }
  if (workday.lunch && minute >= minutesOfTime(workday.lunch.start) && minute < minutesOfTime(workday.lunch.end)) {
    return 'lunch';
  }
  return undefined;
}

/** "Pause for today" lasts until the next local midnight. */
export function endOfLocalDay(now: number, timeZone: string): number {
  return instantAt(addDays(localDateOf(now, timeZone), 1), 0, timeZone);
}
