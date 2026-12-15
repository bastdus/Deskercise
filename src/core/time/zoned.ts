import { epochDayOf, type LocalDate, localDateOf, minuteOfDay } from './local-date';

const MINUTE = 60_000;
const DAY_MINUTES = 1440;

/** ISO weekday of a calendar date: 1 = Monday … 7 = Sunday. */
export function isoWeekday(localDate: LocalDate): number {
  // 1970-01-01 was a Thursday (4).
  return ((((epochDayOf(localDate) + 3) % 7) + 7) % 7) + 1;
}

/** `"09:30"` → 570. The value is assumed valid (settings are validated). */
export function minutesOfTime(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Wall-clock minutes since 1970-01-01 00:00 in `timeZone` (a "local epoch"). */
function wallMinutes(instant: number, timeZone: string): number {
  return epochDayOf(localDateOf(instant, timeZone)) * DAY_MINUTES + minuteOfDay(instant, timeZone);
}

/** Offset of the zone from UTC at `instant`, in minutes. */
function offsetMinutes(instant: number, timeZone: string): number {
  return wallMinutes(instant, timeZone) - Math.floor(instant / MINUTE);
}

/**
 * The instant at which the wall clock of `timeZone` shows `minute` (minutes after midnight) on
 * `localDate`. Same rule as Temporal's `disambiguation: "compatible"`: a time skipped by a DST
 * jump moves forward by the jump, and a repeated time takes the earlier instant.
 */
export function instantAt(localDate: LocalDate, minute: number, timeZone: string): number {
  const wall = epochDayOf(localDate) * DAY_MINUTES + minute;
  // Offsets a day either side cover every transition (they are at most a few hours apart).
  const before = offsetMinutes((wall - DAY_MINUTES) * MINUTE, timeZone);
  const after = offsetMinutes((wall + DAY_MINUTES) * MINUTE, timeZone);
  const candidates = [...new Set([before, after])]
    .map((offset) => (wall - offset) * MINUTE)
    .filter((instant) => wallMinutes(instant, timeZone) === wall)
    .sort((a, b) => a - b);
  // In a gap neither offset matches: the offset in force before the jump pushes the time forward.
  return candidates[0] ?? (wall - before) * MINUTE;
}
