import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, epochDayOf, localDateOf, localDateOfEpochDay, minuteOfDay } from './local-date';

describe('epoch days', () => {
  it('matches known dates', () => {
    expect(epochDayOf('1970-01-01')).toBe(0);
    expect(epochDayOf('2000-03-01')).toBe(11_017);
    expect(localDateOfEpochDay(20_802)).toBe('2026-12-15');
    expect(epochDayOf('1969-12-31')).toBe(-1);
  });

  it('round-trips every day across four centuries', () => {
    fc.assert(
      fc.property(fc.integer({ min: -150_000, max: 150_000 }), (day) => {
        expect(epochDayOf(localDateOfEpochDay(day))).toBe(day);
      }),
    );
  });

  it('agrees with UTC dates', () => {
    fc.assert(
      fc.property(fc.integer({ min: -50_000, max: 50_000 }), (day) => {
        expect(localDateOfEpochDay(day)).toBe(new Date(day * 86_400_000).toISOString().slice(0, 10));
      }),
    );
  });

  it('adds days across months, leap years and years', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2023-02-28', 1)).toBe('2023-03-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(daysBetween('2026-12-15', '2027-01-15')).toBe(31);
    expect(daysBetween('2027-01-15', '2026-12-15')).toBe(-31);
  });

  it('rejects malformed dates', () => {
    expect(() => epochDayOf('2026-1-5')).toThrow(RangeError);
  });
});

describe('local dates of instants', () => {
  const instant = Date.UTC(2026, 11, 15, 23, 30); // 2026-12-15T23:30Z

  it('depends on the time zone', () => {
    expect(localDateOf(instant, 'UTC')).toBe('2026-12-15');
    expect(localDateOf(instant, 'Europe/Paris')).toBe('2026-12-16');
    expect(localDateOf(instant, 'America/Los_Angeles')).toBe('2026-12-15');
    expect(localDateOf(instant, 'Pacific/Kiritimati')).toBe('2026-12-16');
  });

  it('gives minutes after local midnight, across DST changes', () => {
    expect(minuteOfDay(instant, 'UTC')).toBe(23 * 60 + 30);
    expect(minuteOfDay(instant, 'Europe/Paris')).toBe(30);
    // 2026-03-29: Paris skips 02:00–03:00. 01:30Z is 03:30 local.
    expect(minuteOfDay(Date.UTC(2026, 2, 29, 1, 30), 'Europe/Paris')).toBe(3 * 60 + 30);
    expect(minuteOfDay(Date.UTC(2026, 2, 29, 0, 30), 'Europe/Paris')).toBe(60 + 30);
  });
});
