import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { localDateOf, minuteOfDay } from '../time/local-date';
import { instantAt, isoWeekday } from '../time/zoned';
import { blockedReason, endOfLocalDay, nextReminderAt, reminderInterval, type ScheduleInput } from './next-reminder';

const TZ = 'Europe/Paris';
// Tuesday 2026-12-15.
const at = (date: string, time: string, zone = TZ) => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return instantAt(date, h * 60 + m, zone);
};
const show = (instant: number | undefined, zone = TZ) =>
  instant === undefined
    ? undefined
    : `${localDateOf(instant, zone)} ${String(Math.floor(minuteOfDay(instant, zone) / 60)).padStart(2, '0')}:${String(minuteOfDay(instant, zone) % 60).padStart(2, '0')}`;

function input(overrides: Partial<ScheduleInput> = {}): ScheduleInput {
  return {
    now: at('2026-12-15', '10:00'),
    timeZone: TZ,
    workday: { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00', lunch: { start: '12:30', end: '13:30' } },
    reminders: { intervalMinutes: 45, maxPerDay: 10 },
    remindersToday: 0,
    runtime: {},
    ...overrides,
  };
}

describe('next reminder', () => {
  it('waits one interval after the browser starts, the last reminder or the last break', () => {
    expect(show(nextReminderAt(input({ runtime: { activeSince: at('2026-12-15', '10:00') } })))).toBe(
      '2026-12-15 10:45',
    );
    expect(
      show(
        nextReminderAt(
          input({ runtime: { activeSince: at('2026-12-15', '08:00'), lastRemindedAt: at('2026-12-15', '09:50') } }),
        ),
      ),
    ).toBe('2026-12-15 10:35');
    expect(
      show(
        nextReminderAt(
          input({ runtime: { lastRemindedAt: at('2026-12-15', '09:50'), lastBreakEndAt: at('2026-12-15', '09:58') } }),
        ),
      ),
    ).toBe('2026-12-15 10:43');
  });

  it('never reminds right at the start of the day or after lunch', () => {
    const early = input({ now: at('2026-12-15', '07:30'), runtime: { activeSince: at('2026-12-15', '07:30') } });
    expect(show(nextReminderAt(early))).toBe('2026-12-15 09:45');
    const beforeLunch = input({
      now: at('2026-12-15', '12:00'),
      runtime: { lastBreakEndAt: at('2026-12-15', '12:00') },
    });
    expect(show(nextReminderAt(beforeLunch))).toBe('2026-12-15 14:15');
  });

  it('fires at once when a reminder is overdue', () => {
    const late = input({ now: at('2026-12-15', '11:00'), runtime: { lastRemindedAt: at('2026-12-15', '09:00') } });
    expect(nextReminderAt(late)).toBe(at('2026-12-15', '11:00'));
  });

  it('moves to the next workday after hours and on weekends', () => {
    const evening = input({ now: at('2026-12-15', '17:40'), runtime: { activeSince: at('2026-12-15', '17:40') } });
    expect(show(nextReminderAt(evening))).toBe('2026-12-16 09:45');
    const friday = input({ now: at('2026-12-18', '18:30'), runtime: {} });
    expect(show(nextReminderAt(friday))).toBe('2026-12-21 09:45');
  });

  it('respects the pause and the daily cap', () => {
    const paused = input({ runtime: { pausedUntil: endOfLocalDay(at('2026-12-15', '10:00'), TZ) } });
    expect(show(nextReminderAt(paused))).toBe('2026-12-16 09:45');
    expect(show(nextReminderAt(input({ remindersToday: 10 })))).toBe('2026-12-16 09:45');
  });

  it('handles workdays without lunch and intervals longer than a segment', () => {
    const noLunch = input({ workday: { days: [2], start: '09:00', end: '10:00', lunch: null }, runtime: {} });
    expect(show(nextReminderAt({ ...noLunch, now: at('2026-12-15', '08:00') }))).toBe('2026-12-15 09:45');
    const long = input({ reminders: { intervalMinutes: 240, maxPerDay: 10 }, runtime: {} });
    expect(show(nextReminderAt({ ...long, now: at('2026-12-15', '08:00') }))).toBe('2026-12-15 17:30');
  });

  it('returns undefined when there is no working moment at all', () => {
    expect(nextReminderAt(input({ workday: { days: [], start: '09:00', end: '17:30', lunch: null } }))).toBeUndefined();
  });

  it('keeps wall-clock hours across DST changes and time-zone moves', () => {
    // Saturday 2026-03-28 evening, before Paris springs forward on Sunday.
    const spring = input({ now: at('2026-03-28', '20:00'), runtime: {} });
    expect(show(nextReminderAt(spring))).toBe('2026-03-30 09:45');
    const traveller = input({
      now: at('2026-12-15', '08:00', 'America/New_York'),
      timeZone: 'America/New_York',
      runtime: {},
    });
    expect(show(nextReminderAt(traveller), 'America/New_York')).toBe('2026-12-15 09:45');
  });

  it('always lands inside working hours, never before now', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 14 * 24 * 60 }),
        fc.integer({ min: 15, max: 240 }),
        fc.integer({ min: 0, max: 600 }),
        (minutes, interval, since) => {
          const now = at('2026-12-14', '00:00') + minutes * 60_000;
          const subject = input({
            now,
            reminders: { intervalMinutes: interval, maxPerDay: 10 },
            runtime: { activeSince: now - since * 60_000 },
          });
          const next = nextReminderAt(subject);
          if (next === undefined) {
            return true;
          }
          const date = localDateOf(next, TZ);
          const minute = minuteOfDay(next, TZ);
          return (
            next >= now &&
            [1, 2, 3, 4, 5].includes(isoWeekday(date)) &&
            minute >= 9 * 60 + Math.min(interval, 9 * 60) &&
            minute < 18 * 60 &&
            !(minute >= 12 * 60 + 30 && minute < 13 * 60 + 30)
          );
        },
      ),
    );
  });
});

describe('blocked reasons', () => {
  it('explains why no reminder can come now', () => {
    expect(blockedReason(input())).toBeUndefined();
    expect(blockedReason(input({ runtime: { pausedUntil: at('2026-12-16', '00:00') } }))).toBe('paused');
    expect(blockedReason(input({ now: at('2026-12-19', '10:00') }))).toBe('day-off');
    expect(blockedReason(input({ remindersToday: 10 }))).toBe('cap-reached');
    expect(blockedReason(input({ now: at('2026-12-15', '08:00') }))).toBe('before-hours');
    expect(blockedReason(input({ now: at('2026-12-15', '12:45') }))).toBe('lunch');
    expect(blockedReason(input({ now: at('2026-12-15', '18:00') }))).toBe('after-hours');
  });

  it('ends the pause at the next local midnight', () => {
    expect(show(endOfLocalDay(at('2026-12-15', '10:00'), TZ))).toBe('2026-12-16 00:00');
  });
});

describe('reminder spacing (D76)', () => {
  const workday = { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00', lunch: { start: '12:30', end: '13:30' } };
  /** Reminders a day with no break taken: one interval after each segment starts, then every interval. */
  const remindersPerDay = (day: typeof workday | ScheduleInput['workday'], interval: number) => {
    const at = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    const segments = day.lunch
      ? [at(day.lunch.start) - at(day.start), at(day.end) - at(day.lunch.end)]
      : [at(day.end) - at(day.start)];
    return segments.reduce((count, length) => count + Math.ceil(length / interval) - 1, 0);
  };

  it('fits the sessions of a day into the work hours, with room to spare', () => {
    expect(reminderInterval(workday, 6)).toBe(65);
    expect(reminderInterval({ ...workday, end: '17:30' }, 6)).toBe(60);
    for (const sessions of [1, 2, 4, 6, 8, 10, 12, 16]) {
      for (const day of [workday, { ...workday, lunch: null }, { ...workday, start: '13:00', lunch: null }]) {
        const interval = reminderInterval(day, sessions);
        expect(interval % 5).toBe(0);
        expect(remindersPerDay(day, interval), `${sessions} sessions`).toBeGreaterThanOrEqual(
          Math.min(sessions, remindersPerDay(day, 15)),
        );
      }
    }
  });

  it('stays between 15 min and 4 h', () => {
    expect(reminderInterval({ ...workday, start: '09:00', end: '10:00', lunch: null }, 16)).toBe(15);
    expect(reminderInterval({ ...workday, start: '06:00', end: '23:00', lunch: null }, 1)).toBe(240);
  });
});
