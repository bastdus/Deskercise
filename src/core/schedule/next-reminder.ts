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
  reminders: Pick<Settings['reminders'], 'intervalMinutes' | 'maxPerDay'>;
  /** Reminders already sent on the local date of `now`. */
  remindersToday: number;
  /** Days off and vacations that are not deleted, inclusive local dates. */
  timeOff: readonly { from: LocalDate; to: LocalDate }[];
  runtime: Pick<RuntimeState, 'activeSince' | 'lastRemindedAt' | 'lastBreakEndAt' | 'pausedUntil'>;
}

export type BlockedReason =
  'paused' | 'time-off' | 'day-off' | 'cap-reached' | 'before-hours' | 'lunch' | 'after-hours';

function isTimeOff(date: LocalDate, timeOff: ScheduleInput['timeOff']): boolean {
  return timeOff.some((range) => range.from <= date && date <= range.to);
}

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
    if (!input.workday.days.includes(isoWeekday(date)) || isTimeOff(date, input.timeOff)) {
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
  if (isTimeOff(today, input.timeOff)) {
    return 'time-off';
  }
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
