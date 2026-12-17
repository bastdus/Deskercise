import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { localDateOf, minuteOfDay } from '../time/local-date';
import { instantAt } from '../time/zoned';
import {
  blockedReason,
  daySegments,
  endOfLocalDay,
  nextReminderAt,
  reminderInterval,
  type ScheduleInput,
} from './next-reminder';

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

const WORKDAY = { end: '18:00', lunch: { start: '12:30', end: '13:30' } };

/** A day started at 9:00, now 10:00. */
function input(overrides: Partial<ScheduleInput> = {}): ScheduleInput {
  return {
    now: at('2026-12-15', '10:00'),
    timeZone: TZ,
    workday: WORKDAY,
    reminders: { intervalMinutes: 45, maxPerDay: 10 },
    remindersToday: 0,
    ...overrides,
    runtime: { dayStartedAt: at('2026-12-15', '09:00'), ...overrides.runtime },
  };
}

describe('next reminder', () => {
  it('only comes on a day the user started (D81)', () => {
    expect(nextReminderAt(input({ runtime: { dayStartedAt: undefined } }))).toBeUndefined();
    // Started yesterday: today waits for a new start.
    expect(nextReminderAt(input({ runtime: { dayStartedAt: at('2026-12-14', '09:00') } }))).toBeUndefined();
    // One interval after the start, not before.
    const fresh = input({ now: at('2026-12-15', '09:00') });
    expect(show(nextReminderAt(fresh))).toBe('2026-12-15 09:45');
  });

  it('waits one interval after the browser starts, the last reminder or the last session', () => {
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

  it('never reminds right after lunch, and a day started during lunch begins after it', () => {
    const beforeLunch = input({
      now: at('2026-12-15', '12:00'),
      runtime: { lastBreakEndAt: at('2026-12-15', '12:00') },
    });
    expect(show(nextReminderAt(beforeLunch))).toBe('2026-12-15 14:15');
    const atLunch = input({ now: at('2026-12-15', '12:45'), runtime: { dayStartedAt: at('2026-12-15', '12:45') } });
    expect(show(nextReminderAt(atLunch))).toBe('2026-12-15 14:15');
  });

  it('fires at once when a reminder is overdue', () => {
    const late = input({ now: at('2026-12-15', '11:00'), runtime: { lastRemindedAt: at('2026-12-15', '09:00') } });
    expect(nextReminderAt(late)).toBe(at('2026-12-15', '11:00'));
  });

  it('stops at the end of the workday, the pause and the daily cap', () => {
    const evening = input({ now: at('2026-12-15', '17:40'), runtime: { activeSince: at('2026-12-15', '17:40') } });
    expect(nextReminderAt(evening)).toBeUndefined();
    const paused = input({ runtime: { pausedUntil: endOfLocalDay(at('2026-12-15', '10:00'), TZ) } });
    expect(nextReminderAt(paused)).toBeUndefined();
    expect(nextReminderAt(input({ remindersToday: 10 }))).toBeUndefined();
  });

  it('keeps wall-clock hours across time-zone moves', () => {
    const traveller = input({
      now: at('2026-12-15', '08:00', 'America/New_York'),
      timeZone: 'America/New_York',
      runtime: { dayStartedAt: at('2026-12-15', '08:00', 'America/New_York') },
    });
    expect(show(nextReminderAt(traveller), 'America/New_York')).toBe('2026-12-15 08:45');
  });

  it('always lands after the start, inside working hours, never before now', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 24 * 60 - 1 }),
        fc.integer({ min: 0, max: 24 * 60 - 1 }),
        fc.integer({ min: 15, max: 240 }),
        (startMinute, nowMinute, interval) => {
          const start = at('2026-12-15', '00:00') + startMinute * 60_000;
          const now = Math.max(start, at('2026-12-15', '00:00') + nowMinute * 60_000);
          const next = nextReminderAt(
            input({ now, reminders: { intervalMinutes: interval, maxPerDay: 10 }, runtime: { dayStartedAt: start } }),
          );
          if (next === undefined) {
            return true;
          }
          const minute = minuteOfDay(next, TZ);
          return (
            next >= now &&
            next >= start + interval * 60_000 &&
            localDateOf(next, TZ) === '2026-12-15' &&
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
    expect(blockedReason(input({ runtime: { dayStartedAt: undefined } }))).toBe('not-started');
    expect(blockedReason(input({ remindersToday: 10 }))).toBe('cap-reached');
    expect(blockedReason(input({ now: at('2026-12-15', '12:45') }))).toBe('lunch');
    expect(blockedReason(input({ now: at('2026-12-15', '18:00') }))).toBe('after-hours');
  });

  it('ends the pause at the next local midnight', () => {
    expect(show(endOfLocalDay(at('2026-12-15', '10:00'), TZ))).toBe('2026-12-16 00:00');
  });
});

describe('reminder spacing (D76, D81)', () => {
  const h = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  /** Reminders a day with no session taken: one interval after each segment starts, then every interval. */
  const remindersPerDay = (segments: [number, number][], interval: number) =>
    segments.reduce((count, [from, to]) => count + Math.max(0, Math.ceil((to - from) / interval) - 1), 0);

  it('splits the rest of the day around lunch', () => {
    expect(daySegments(WORKDAY, h('09:00'))).toEqual([
      [h('09:00'), h('12:30')],
      [h('13:30'), h('18:00')],
    ]);
    expect(daySegments(WORKDAY, h('12:45'))).toEqual([[h('13:30'), h('18:00')]]);
    expect(daySegments(WORKDAY, h('15:00'))).toEqual([[h('15:00'), h('18:00')]]);
    expect(daySegments({ end: '18:00', lunch: null }, h('09:00'))).toEqual([[h('09:00'), h('18:00')]]);
    expect(daySegments(WORKDAY, h('19:00'))).toEqual([]);
  });

  it('fits the sessions of a day into what is left of it, with room to spare', () => {
    expect(reminderInterval(daySegments(WORKDAY, h('09:00')), 6)).toBe(65);
    expect(reminderInterval(daySegments({ ...WORKDAY, end: '17:30' }, h('09:00')), 6)).toBe(60);
    for (const sessions of [1, 2, 4, 6, 8, 10, 12, 16]) {
      for (const segments of [daySegments(WORKDAY, h('09:00')), daySegments(WORKDAY, h('13:00'))]) {
        const interval = reminderInterval(segments, sessions);
        expect(interval % 5).toBe(0);
        expect(remindersPerDay(segments, interval), `${sessions} sessions`).toBeGreaterThanOrEqual(
          Math.min(sessions, remindersPerDay(segments, 15)),
        );
      }
    }
  });

  it('stays between 15 min and 4 h', () => {
    expect(reminderInterval([[h('09:00'), h('10:00')]], 16)).toBe(15);
    expect(reminderInterval([[h('06:00'), h('23:00')]], 1)).toBe(240);
    expect(reminderInterval([], 6)).toBe(15);
  });
});
