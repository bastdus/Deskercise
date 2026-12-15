import { describe, expect, it } from 'vitest';
import { localDateOf, minuteOfDay } from './local-date';
import { instantAt, isoWeekday, minutesOfTime } from './zoned';

const iso = (instant: number) => new Date(instant).toISOString();

describe('zoned wall-clock times', () => {
  it('knows weekdays', () => {
    expect(isoWeekday('1970-01-01')).toBe(4);
    expect(isoWeekday('2026-12-14')).toBe(1);
    expect(isoWeekday('2026-12-20')).toBe(7);
    expect(isoWeekday('1969-12-31')).toBe(3);
  });

  it('parses times of day', () => {
    expect(minutesOfTime('00:00')).toBe(0);
    expect(minutesOfTime('09:30')).toBe(570);
    expect(minutesOfTime('23:59')).toBe(1439);
  });

  it('resolves ordinary times in several zones', () => {
    expect(iso(instantAt('2026-12-15', 9 * 60, 'Europe/Paris'))).toBe('2026-12-15T08:00:00.000Z');
    expect(iso(instantAt('2026-07-15', 9 * 60, 'Europe/Paris'))).toBe('2026-07-15T07:00:00.000Z');
    expect(iso(instantAt('2026-12-15', 9 * 60, 'America/New_York'))).toBe('2026-12-15T14:00:00.000Z');
    expect(iso(instantAt('2026-12-15', 9 * 60 + 30, 'Asia/Kolkata'))).toBe('2026-12-15T04:00:00.000Z');
    expect(iso(instantAt('2026-12-15', 0, 'Pacific/Kiritimati'))).toBe('2026-12-14T10:00:00.000Z');
  });

  it('moves a time skipped by DST forward', () => {
    // Paris jumps from 02:00 to 03:00 on 2026-03-29.
    const instant = instantAt('2026-03-29', 2 * 60 + 30, 'Europe/Paris');
    expect(iso(instant)).toBe('2026-03-29T01:30:00.000Z');
    expect(minuteOfDay(instant, 'Europe/Paris')).toBe(3 * 60 + 30);
  });

  it('takes the earlier of a repeated time', () => {
    // Paris goes back from 03:00 to 02:00 on 2026-10-25: 02:30 happens twice.
    expect(iso(instantAt('2026-10-25', 2 * 60 + 30, 'Europe/Paris'))).toBe('2026-10-25T00:30:00.000Z');
    // New York: 01:30 happens twice on 2026-11-01.
    expect(iso(instantAt('2026-11-01', 90, 'America/New_York'))).toBe('2026-11-01T05:30:00.000Z');
  });

  it('round-trips every minute of a DST day', () => {
    for (let minute = 0; minute < 1440; minute += 7) {
      const instant = instantAt('2026-03-08', minute, 'America/New_York');
      const skipped = minute >= 120 && minute < 180;
      expect(localDateOf(instant, 'America/New_York')).toBe('2026-03-08');
      expect(minuteOfDay(instant, 'America/New_York')).toBe(skipped ? minute + 60 : minute);
    }
  });
});
