import { describe, expect, it } from 'vitest';
import rulesFile from '../../../data/rules/gamification.json';
import { GamificationRulesSchema } from '../schemas/rules';
import { goalDates, goalStreak, streakFacts, streakXp } from './streak';

// 2026-12-14 is a Monday.
const weekday = (date: string) => ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
const facts = (goals: string[], workdays = [1, 2, 3, 4, 5]) =>
  streakFacts(goals, (date) => workdays.includes(weekday(date)));

describe('goal streak', () => {
  it('counts workdays in a row with the goal reached, across weeks, skipping days off', () => {
    const goals = ['2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15'];
    expect(goalStreak('2026-12-15', facts(goals))).toBe(4);
    // Today without its goal yet never breaks it.
    expect(goalStreak('2026-12-16', facts(goals))).toBe(4);
    // A missed workday ends it.
    expect(goalStreak('2026-12-17', facts(goals))).toBe(0);
    // A goal reached on a day off neither counts nor breaks.
    expect(goalStreak('2026-12-14', facts(['2026-12-11', '2026-12-12', '2026-12-14']))).toBe(2);
  });

  it('follows any working weekdays, Wednesday to Monday included', () => {
    const wedToMon = [3, 4, 5, 6, 7, 1];
    const goals = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-16'];
    // Tuesday 15 is a day off: the run goes on.
    expect(goalStreak('2026-12-16', facts(goals, wedToMon))).toBe(7);
  });

  it('is zero without any goal, and with no working weekday at all', () => {
    expect(goalStreak('2026-12-16', facts([]))).toBe(0);
    expect(goalStreak('2026-12-16', facts(['2026-12-15', '2026-12-16'], []))).toBe(0);
  });

  it('reads goal dates from XP event ids', () => {
    expect(goalDates(['perfect:2026-12-15', 'goal:2026-12-15', 'goal:2026-12-14', 3, 'goal:x'])).toEqual([
      '2026-12-14',
      '2026-12-15',
    ]);
  });
});

describe('streak XP', () => {
  const rules = GamificationRulesSchema.parse(rulesFile);

  it('starts on the 3rd day in a row, grows by 10 a day, and stops at 100', () => {
    expect([1, 2, 3, 4, 5, 10, 11, 12, 40].map((day) => streakXp(day, rules))).toEqual([
      0, 0, 10, 20, 30, 80, 90, 100, 100,
    ]);
  });
});
