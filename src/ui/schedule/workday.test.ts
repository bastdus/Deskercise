import { describe, expect, it } from 'vitest';
import { weekdayNames, workdayProblem } from './workday';

describe('workday form helpers', () => {
  const workday = { days: [1, 2, 3, 4, 5], end: '18:00', lunch: { start: '12:30', end: '13:30' } };

  it('explains what blocks saving', () => {
    expect(workdayProblem(workday)).toBeUndefined();
    expect(workdayProblem({ ...workday, lunch: null })).toBeUndefined();
    expect(workdayProblem({ ...workday, days: [] })).toBe('schedule.errors.noDays');
    expect(workdayProblem({ ...workday, lunch: { start: '13:00', end: '12:00' } })).toBe(
      'schedule.errors.lunchEndBeforeStart',
    );
    expect(workdayProblem({ ...workday, lunch: { start: '17:30', end: '18:30' } })).toBe(
      'schedule.errors.lunchOutside',
    );
  });

  it('names weekdays in the reader language', () => {
    expect(weekdayNames('en')[0]).toBe('Mon');
    expect(weekdayNames('fr', 'long')[6]).toBe('dimanche');
  });
});
