import { describe, expect, it } from 'vitest';
import rulesFile from '../../../data/rules/gamification.json';
import type { Session } from '../schemas/history';
import { GamificationRulesSchema } from '../schemas/rules';
import { comboIndex, dayBonuses, exerciseXp, sessionReward } from './xp';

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
  it('matches the documented examples', () => {
    expect(exerciseXp({ measure: { kind: 'duration', seconds: 30 }, perSide: false, difficulty: 1 }, rules)).toBe(6);
    expect(
      exerciseXp({ measure: { kind: 'reps', reps: 10, secondsPerRep: 3 }, perSide: false, difficulty: 2 }, rules),
    ).toBe(8);
    expect(exerciseXp({ measure: { kind: 'duration', seconds: 20 }, perSide: false, difficulty: 3 }, rules)).toBe(6);
  });

  it('stays within bounds and counts both sides', () => {
    expect(exerciseXp({ measure: { kind: 'duration', seconds: 5 }, perSide: false, difficulty: 1 }, rules)).toBe(2);
    expect(exerciseXp({ measure: { kind: 'duration', seconds: 600 }, perSide: true, difficulty: 3 }, rules)).toBe(30);
    expect(exerciseXp({ measure: { kind: 'duration', seconds: 30 }, perSide: true, difficulty: 1 }, rules)).toBe(12);
  });
});

describe('break XP', () => {
  const steps = [
    { measure: { kind: 'duration' as const, seconds: 30 }, perSide: false, difficulty: 1 as const },
    { measure: { kind: 'duration' as const, seconds: 30 }, perSide: false, difficulty: 1 as const },
  ];

  it('adds completion, quick reflex and combo', () => {
    const first = session({ remindedAt: T0 - 60 * MIN, startedAt: T0 - 59 * MIN, endedAt: T0 - 55 * MIN });
    const current = session();
    const reward = sessionReward(current, steps, [first], rules);
    expect(reward.comboIndex).toBe(2);
    expect(reward.xp).toEqual({ exercises: 12, completion: 10, reflex: 10, combo: 5, paceFactor: 1, total: 37 });
  });

  it('gives no reflex after a snooze or a slow start, and no completion when steps were skipped', () => {
    const snoozed = sessionReward(session({ snoozeCount: 1 }), steps, [], rules);
    expect(snoozed.xp.reflex).toBe(0);
    const slow = sessionReward(session({ startedAt: T0 + 3 * MIN }), steps, [], rules);
    expect(slow.xp.reflex).toBe(0);
    const partial = sessionReward(session({ status: 'partial', stepsDone: 1 }), steps.slice(0, 1), [], rules);
    expect(partial.xp).toMatchObject({ exercises: 6, completion: 0 });
  });

  it('halves XP for breaks too close together', () => {
    const previous = session({ trigger: 'manual', startedAt: T0 - 5 * MIN, endedAt: T0 - 2 * MIN });
    const reward = sessionReward(session({ trigger: 'manual', startedAt: T0 }), steps, [previous], rules);
    expect(reward.xp).toMatchObject({ paceFactor: 0.5, total: 11 });
  });

  it('earns nothing past the daily cap, but the break still counts', () => {
    const earned = Array.from({ length: 24 }, () =>
      session({ xp: { exercises: 6, completion: 0, reflex: 0, combo: 0, paceFactor: 1, total: 6 } }),
    );
    expect(sessionReward(session(), steps, earned, rules).xp.total).toBe(0);
  });

  it('counts a combo of answered reminders, broken by a skipped one but not by manual breaks', () => {
    const at = (minutes: number) => T0 + minutes * MIN;
    const a = session({ remindedAt: at(0) });
    const skipped = session({ remindedAt: at(45), status: 'skipped', counted: false });
    const b = session({ remindedAt: at(90) });
    const manual = session({ trigger: 'manual', remindedAt: undefined, createdAt: at(100) });
    const c = session({ remindedAt: at(135) });
    expect(comboIndex(c, [a, skipped, b, manual])).toBe(2);
    expect(comboIndex(c, [a, b])).toBe(3);
    expect(comboIndex(session({ trigger: 'manual' }), [a])).toBe(0);
  });
});

describe('day bonuses', () => {
  const base = { localDate: '2026-12-15', goal: 3, interruptions: 0, granted: new Set<string>() };

  it('grants the goal and a perfect day once', () => {
    expect(dayBonuses({ ...base, countedToday: 2 }, rules)).toEqual([]);
    expect(dayBonuses({ ...base, countedToday: 3 }, rules)).toEqual([
      { id: 'goal:2026-12-15', kind: 'goal', amount: 25 },
      { id: 'perfect:2026-12-15', kind: 'perfect-day', amount: 25 },
    ]);
    expect(dayBonuses({ ...base, countedToday: 4, granted: new Set(['goal:2026-12-15']) }, rules)).toEqual([]);
  });

  it('gives no perfect day after a skipped or missed reminder', () => {
    expect(dayBonuses({ ...base, countedToday: 3, interruptions: 1 }, rules).map((fact) => fact.kind)).toEqual([
      'goal',
    ]);
  });
});
