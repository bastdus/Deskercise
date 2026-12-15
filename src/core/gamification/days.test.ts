import { describe, expect, it } from 'vitest';
import { badgeText, isWorkday, toRanges } from './days';
import { mascotMood, mascotStage } from './mascot';

const calendar = { workdays: [1, 2, 3, 4, 5], timeOff: [{ from: '2026-12-24', to: '2026-12-26' }] };

describe('days, badge and mascot', () => {
  it('knows workdays and time off', () => {
    expect(isWorkday('2026-12-15', calendar)).toBe(true);
    expect(isWorkday('2026-12-19', calendar)).toBe(false);
    expect(isWorkday('2026-12-24', calendar)).toBe(false);
  });

  it('groups dates into ranges', () => {
    expect(toRanges(['2026-12-10', '2026-12-08', '2026-12-09', '2026-12-14', '2026-12-10'])).toEqual([
      { from: '2026-12-08', to: '2026-12-10' },
      { from: '2026-12-14', to: '2026-12-14' },
    ]);
  });

  it('writes the toolbar badge', () => {
    expect(badgeText(2, 6, true)).toBe('2/6');
    expect(badgeText(6, 6, true)).toBe('✓');
    expect(badgeText(0, 6, false)).toBe('');
    expect(badgeText(1, 6, false)).toBe('1/6');
  });

  it('grows and moods the plant, never sad', () => {
    expect([1, 4, 5, 15, 30, 50, 75, 100].map(mascotStage)).toEqual([
      'seed',
      'seed',
      'sprout',
      'seedling',
      'young',
      'bushy',
      'blooming',
      'grand',
    ]);
    const base = { goal: 6, today: '2026-12-16', calendar, sleepyAfter: 2 };
    expect(mascotMood({ ...base, countedToday: 6, lastActiveDate: '2026-12-16' })).toBe('radiant');
    expect(mascotMood({ ...base, countedToday: 1, lastActiveDate: '2026-12-16' })).toBe('happy');
    expect(mascotMood({ ...base, countedToday: 0, lastActiveDate: '2026-12-15' })).toBe('calm');
    expect(mascotMood({ ...base, countedToday: 0, lastActiveDate: '2026-12-11' })).toBe('sleepy');
    expect(mascotMood({ ...base, countedToday: 0, lastActiveDate: undefined })).toBe('calm');
  });
});
