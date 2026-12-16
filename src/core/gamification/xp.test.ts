import { describe, expect, it } from 'vitest';
import rulesFile from '../../../data/rules/gamification.json';
import type { Session } from '../schemas/history';
import { GamificationRulesSchema } from '../schemas/rules';
import { dayBonuses, exerciseShare, sessionReward } from './xp';

const rules = GamificationRulesSchema.parse(rulesFile);
const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 15, 9, 0);
let next = 0;

function session(overrides: Partial<Session> = {}): Session {
  next += 1;
  return {
    id: `0199a8e0-0000-7000-8000-${String(next).padStart(12, '0')}`,
    deviceId: '0199a8e0-0000-7000-8000-ffffffffffff',
    programId: null,
    trigger: 'reminder',
    status: 'completed',
    remindedAt: T0,
    snoozeCount: 0,
    startedAt: T0 + MIN,
    endedAt: T0 + 4 * MIN,
    localDate: '2026-12-15',
    tz: 'Europe/Paris',
    startMinute: 601,
    stepsTotal: 2,
    stepsDone: 2,
    activeSeconds: 120,
    counted: true,
    xp: null,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

describe('exercise XP', () => {
  it("splits a session's 50 XP evenly between its exercises, adding up exactly", () => {
    expect([0, 1, 2, 3, 4].map((index) => exerciseShare(index, 5, rules))).toEqual([10, 10, 10, 10, 10]);
    const thirds = [0, 1, 2].map((index) => exerciseShare(index, 3, rules));
    expect(thirds.reduce((sum, xp) => sum + xp, 0)).toBe(50);
    for (const total of [1, 4, 7, 11, 30]) {
      const shares = Array.from({ length: total }, (_, index) => exerciseShare(index, total, rules));
      expect(shares.reduce((sum, xp) => sum + xp, 0)).toBe(50);
    }
  });

  it('gives nothing outside the session', () => {
    expect(exerciseShare(5, 5, rules)).toBe(0);
    expect(exerciseShare(-1, 5, rules)).toBe(0);
    expect(exerciseShare(0, 0, rules)).toBe(0);
  });
});

describe('session XP', () => {
  const steps = [{ index: 0 }, { index: 1 }];

  it('earns the session XP, less the share of a skipped exercise', () => {
    expect(sessionReward(session(), steps, [], rules).xp).toEqual({ exercises: 50, total: 50 });
    const partial = sessionReward(session({ status: 'partial', stepsDone: 1 }), steps.slice(1), [], rules);
    expect(partial.xp).toEqual({ exercises: 25, total: 25 });
  });

  it('earns nothing past the daily cap, but the session still counts', () => {
    const earned = Array.from({ length: 24 }, () => session({ xp: { exercises: 50, total: 50 } }));
    expect(sessionReward(session(), steps, earned, rules).xp.total).toBe(0);
  });
});

describe('day bonuses', () => {
  const base = { localDate: '2026-12-15', goal: 3, granted: new Set<string>() };

  it('grants the goal once', () => {
    expect(dayBonuses({ ...base, countedToday: 2 }, rules)).toEqual([]);
    expect(dayBonuses({ ...base, countedToday: 3 }, rules)).toEqual([
      { id: 'goal:2026-12-15', kind: 'goal', amount: 25 },
    ]);
    expect(dayBonuses({ ...base, countedToday: 4, granted: new Set(['goal:2026-12-15']) }, rules)).toEqual([]);
  });
});
