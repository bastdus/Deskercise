import type { RuntimeState } from '../schemas/runtime';
import type { Settings } from '../schemas/settings';
import { addDays, localDateOf, minuteOfDay } from '../time/local-date';
import { instantAt, minutesOfTime } from '../time/zoned';

const MINUTE = 60_000;

export interface ScheduleInput {
  now: number;
  timeZone: string;
  workday: Pick<Settings['workday'], 'end' | 'lunch'>;
  reminders: {
    maxPerDay: number;
    /** From the day's length and the sessions a day (`reminderInterval`). */
    intervalMinutes: number;
  };
  /** Reminders already sent on the local date of `now`. */
  remindersToday: number;
  runtime: Pick<RuntimeState, 'activeSince' | 'lastRemindedAt' | 'lastBreakEndAt' | 'pausedUntil' | 'dayStartedAt'>;
}

export type BlockedReason = 'paused' | 'not-started' | 'cap-reached' | 'lunch' | 'after-hours';

/** The minute of today the user started their day, if they did (D81). */
export function dayStartMinute(input: Pick<ScheduleInput, 'now' | 'timeZone' | 'runtime'>): number | undefined {
  const started = input.runtime.dayStartedAt;
  if (started === undefined || localDateOf(started, input.timeZone) !== localDateOf(input.now, input.timeZone)) {
    return undefined;
  }
  return minuteOfDay(started, input.timeZone);
}

/**
 * The working segments of a day started at `start` (minutes): from the start to the end of the
 * workday, around lunch. A day started during lunch begins when lunch ends.
 */
export function daySegments(workday: ScheduleInput['workday'], start: number): [number, number][] {
  const end = minutesOfTime(workday.end);
  const lunch = workday.lunch;
  if (!lunch) {
    return [[start, end]];
  }
  const lunchStart = minutesOfTime(lunch.start);
  const lunchEnd = minutesOfTime(lunch.end);
  const segments: [number, number][] = [
    [start, Math.max(start, Math.min(end, lunchStart))],
    [Math.max(start, lunchEnd), end],
  ];
  return segments.filter(([from, to]) => to > from);
}

/** Shortest and longest spacing between reminders, in minutes, and its rounding step. */
export const INTERVAL_LIMITS = { min: 15, max: 240, step: 5 } as const;

/**
 * The spacing between reminders that fits `sessions` of them into the rest of the day, with some
 * room left for the sessions themselves: one interval after each segment starts, then every
 * interval (D76). The day's length divided by `sessions + 1`, rounded down to 5 min, shortened
 * while the segments do not hold enough reminders; within 15 min and 4 h.
 */
export function reminderInterval(segments: readonly [number, number][], sessions: number): number {
  const { min, max, step } = INTERVAL_LIMITS;
  const lengths = segments.map(([from, to]) => to - from);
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
 * When the next reminder is due (docs/ARCHITECTURE.md, reminder pipeline). Only on a day the user
 * started (D81), until the end of the workday. A reminder comes one interval after the latest of:
 * the last reminder, the end of the last session, the browser start or return from idle, and the
 * start of each working segment (so nobody is reminded the minute they start or come back from
 * lunch). The pause and the daily cap are respected. Undefined when no reminder can come today.
 */
export function nextReminderAt(input: ScheduleInput): number | undefined {
  const start = dayStartMinute(input);
  const { runtime, now, timeZone } = input;
  if (start === undefined || input.remindersToday >= input.reminders.maxPerDay) {
    return undefined;
  }
  const interval = input.reminders.intervalMinutes * MINUTE;
  const anchors = [runtime.activeSince, runtime.lastRemindedAt, runtime.lastBreakEndAt].filter(
    (value): value is number => value !== undefined,
  );
  const anchor = anchors.length > 0 ? Math.max(...anchors) : now;
  // A reminder that should already have fired (the computer slept) fires now.
  const earliest = Math.max(anchor + interval, runtime.pausedUntil ?? 0, now);
  const today = localDateOf(now, timeZone);
  for (const [from, to] of daySegments(input.workday, start)) {
    const at = Math.max(earliest, instantAt(today, from, timeZone) + interval);
    if (at < instantAt(today, to, timeZone)) {
      return at;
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
  if (dayStartMinute(input) === undefined) {
    return 'not-started';
  }
  if (input.remindersToday >= input.reminders.maxPerDay) {
    return 'cap-reached';
  }
  const minute = minuteOfDay(now, timeZone);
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
