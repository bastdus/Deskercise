import { describe, expect, it } from 'vitest';
import { todaysWins } from './moments';

const summary = (counted: number, seconds: number, byZone = {}) => ({
  counted,
  activeSeconds: seconds,
  exercisesDone: counted * 4,
  sessionXp: counted * 50,
  byZone,
});

describe("today's wins", () => {
  it('adds up every device and the bonuses of the day', () => {
    const wins = todaysWins({
      date: '2026-12-15',
      summaries: [
        summary(3, 400, { neck: { count: 2, seconds: 100 }, legs: { count: 1, seconds: 200 } }),
        summary(1, 50, { neck: { count: 1, seconds: 150 } }),
      ],
      bonuses: [
        { id: 'goal:2026-12-15', amount: 25 },
        { id: 'perfect:2026-12-15', amount: 25 },
      ],
      goal: 4,
      streak: 5,
      level: 3,
    });
    expect(wins).toEqual({
      date: '2026-12-15',
      counted: 4,
      goal: 4,
      goalReached: true,
      perfectDay: true,
      activeMinutes: 8,
      exercises: 16,
      xp: 250,
      streak: 5,
      level: 3,
      topZone: 'neck',
    });
  });

  it('reads an empty day as zeros, with at least a minute once something was done', () => {
    const empty = todaysWins({ date: '2026-12-15', summaries: [], bonuses: [], goal: 6, streak: 0, level: 1 });
    expect(empty).toMatchObject({
      counted: 0,
      goalReached: false,
      perfectDay: false,
      activeMinutes: 0,
      topZone: undefined,
    });
    const short = todaysWins({
      date: '2026-12-15',
      summaries: [summary(1, 20)],
      bonuses: [],
      goal: 6,
      streak: 1,
      level: 1,
    });
    expect(short.activeMinutes).toBe(1);
  });
});
