import { describe, expect, it } from 'vitest';
import { fullWeekId, isFullWeek, weekDates, weekStart, weekStreak } from './week';

// 2026-12-14 is a Monday.
const facts = (active: string[], workdays = [1, 2, 3, 4, 5]) => ({
  isActive: (date: string) => active.includes(date),
  isWorkday: (date: string) => workdays.includes(((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1),
});

describe('weeks', () => {
  it('starts on Monday', () => {
    expect(weekStart('2026-12-17')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
    expect(weekDates('2026-12-16')).toHaveLength(7);
    expect(fullWeekId('2026-12-18')).toBe('week:2026-12-14');
  });

  it('counts days in a row this week, today never breaking it', () => {
    const days = facts(['2026-12-14', '2026-12-15', '2026-12-16']);
    expect(weekStreak('2026-12-16', days)).toBe(3);
    expect(weekStreak('2026-12-17', days)).toBe(3);
    // A missed workday ends it.
    expect(weekStreak('2026-12-18', days)).toBe(0);
  });

  it('starts again every Monday', () => {
    const days = facts(['2026-12-10', '2026-12-11', '2026-12-14']);
    expect(weekStreak('2026-12-14', days)).toBe(1);
    expect(weekStreak('2026-12-11', days)).toBe(2);
  });

  it('skips a quiet day off and counts an active one', () => {
    expect(weekStreak('2026-12-17', facts(['2026-12-14', '2026-12-15', '2026-12-17'], [1, 2, 4, 5]))).toBe(3);
    expect(weekStreak('2026-12-19', facts(['2026-12-18', '2026-12-19']))).toBe(2);
  });

  it('is full with a break every workday, in a week of enough workdays', () => {
    const week = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
    expect(isFullWeek('2026-12-18', facts(week), 3)).toBe(true);
    expect(isFullWeek('2026-12-20', facts(week), 3)).toBe(true);
    expect(isFullWeek('2026-12-18', facts(week.slice(0, 4)), 3)).toBe(false);
    expect(isFullWeek('2026-12-15', facts(['2026-12-14', '2026-12-15'], [1, 2]), 3)).toBe(false);
    expect(isFullWeek('2026-12-16', facts(['2026-12-14', '2026-12-15', '2026-12-16'], [1, 2, 3]), 3)).toBe(true);
  });
});
