import { describe, expect, it } from 'vitest';
import { formatDateRange, weekdayNames, withCurrent, workdayProblem } from './workday';

describe('workday form helpers', () => {
  const workday = { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00', lunch: { start: '12:30', end: '13:30' } };

  it('explains what blocks saving', () => {
    expect(workdayProblem(workday)).toBeUndefined();
    expect(workdayProblem({ ...workday, lunch: null })).toBeUndefined();
    expect(workdayProblem({ ...workday, days: [] })).toBe('schedule.errors.noDays');
    expect(workdayProblem({ ...workday, end: '09:00' })).toBe('schedule.errors.endBeforeStart');
    expect(workdayProblem({ ...workday, lunch: { start: '13:00', end: '12:00' } })).toBe(
      'schedule.errors.lunchEndBeforeStart',
    );
    expect(workdayProblem({ ...workday, lunch: { start: '08:00', end: '09:30' } })).toBe(
      'schedule.errors.lunchOutside',
    );
  });

  it('keeps an unusual current value among the choices', () => {
    expect(withCurrent([30, 45, 60], 45)).toEqual([30, 45, 60]);
    expect(withCurrent([30, 45, 60], 50)).toEqual([30, 45, 50, 60]);
  });

  it('names weekdays and date ranges in the reader language', () => {
    expect(weekdayNames('en')[0]).toBe('Mon');
    expect(weekdayNames('fr', 'long')[6]).toBe('dimanche');
    expect(formatDateRange('en', '2026-12-22', '2026-12-22')).toBe('Dec 22');
    expect(formatDateRange('en', '2026-12-22', '2026-12-30')).toMatch(/^Dec 22\s?–\s?30$/);
    expect(formatDateRange('en', '2026-12-22', '2027-01-02')).toContain('2027');
  });
});
