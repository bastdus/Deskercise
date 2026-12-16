import { describe, expect, it } from 'vitest';
import { DEVICE_ID, EXERCISE_ID, PROGRAM_ID } from '../../../tests/fixtures/exchange';
import { CriticalStateSchema } from './critical-state';
import { ExerciseLogSchema, SessionWire, XpEventSchema } from './history';
import { createDefaultSettings } from './settings';
import { DailySummarySchema } from './summary';

const SESSION_ID = '019b2200-0000-7000-8000-000000000001';

describe('history rows', () => {
  it('parses a completed session', () => {
    const session = SessionWire.parse({
      id: SESSION_ID,
      deviceId: DEVICE_ID,
      programId: PROGRAM_ID,
      trigger: 'reminder',
      status: 'completed',
      remindedAt: '2026-12-15T09:45:00.000Z',
      startedAt: '2026-12-15T09:46:00.000Z',
      endedAt: '2026-12-15T09:50:00.000Z',
      localDate: '2026-12-15',
      tz: 'Europe/Paris',
      startMinute: 646,
      stepsTotal: 6,
      stepsDone: 6,
      activeSeconds: 210,
      counted: true,
      xp: { exercises: 48, completion: 10, reflex: 10, combo: 0, paceFactor: 1, total: 68 },
      createdAt: '2026-12-15T09:45:00.000Z',
      updatedAt: '2026-12-15T09:50:00.000Z',
    });
    expect(session.snoozeCount).toBe(0);
    expect(session.startedAt).toBe(Date.UTC(2026, 11, 15, 9, 46));
  });

  it('uses deterministic exercise log ids', () => {
    const log = {
      id: `${SESSION_ID}:3`,
      sessionId: SESSION_ID,
      deviceId: DEVICE_ID,
      localDate: '2026-12-15',
      exerciseId: EXERCISE_ID,
      index: 3,
      status: 'done',
      measure: { kind: 'reps', reps: 10 },
      activeSeconds: 30,
      xp: 8,
    };
    expect(ExerciseLogSchema.safeParse(log).success).toBe(true);
    expect(ExerciseLogSchema.safeParse({ ...log, id: 'random' }).success).toBe(false);
  });

  it('loads logs written before D78, without their snapshots', () => {
    const log = {
      id: `${SESSION_ID}:3`,
      sessionId: SESSION_ID,
      deviceId: DEVICE_ID,
      localDate: '2026-12-15',
      exerciseId: EXERCISE_ID,
      index: 3,
      status: 'done',
      measure: { kind: 'reps', reps: 10 },
      activeSeconds: 30,
      xp: 8,
    };
    const parsed = ExerciseLogSchema.parse({ ...log, zone: 'legs', tags: ['squat'], discreet: false });
    expect(parsed).toEqual({ ...log, measure: { kind: 'reps', reps: 10, secondsPerRep: 3 } });
  });

  it('keys bonus XP by fact', () => {
    const event = { kind: 'goal', amount: 25, localDate: '2026-12-15', deviceId: DEVICE_ID, at: 0 };
    expect(XpEventSchema.safeParse({ ...event, id: 'goal:2026-12-15' }).success).toBe(true);
    expect(XpEventSchema.safeParse({ ...event, id: 'just text' }).success).toBe(false);
  });
});

describe('aggregates and the mirror', () => {
  it('loads summaries written before D78, without their detail fields', () => {
    const summary = DailySummarySchema.safeParse({
      localDate: '2026-12-15',
      deviceId: DEVICE_ID,
      reminders: 6,
      completed: 5,
      partial: 0,
      skipped: 1,
      missed: 0,
      manual: 1,
      counted: 6,
      exercisesDone: 36,
      activeSeconds: 1260,
      sessionXp: 400,
      quickReflexes: 3,
      maxCombo: 4,
      discreetBreaks: 2,
      byZone: { legs: { count: 10, seconds: 300 } },
      byExercise: { [EXERCISE_ID]: { count: 2, reps: 20, seconds: 60, bestRepsInSession: 10 } },
      byProgram: { [PROGRAM_ID]: 3 },
      byTag: { squat: { count: 2, reps: 20 } },
      goalSnapshot: 6,
      workdaySnapshot: true,
      detail: 'live',
      revision: 12,
      updatedAt: 0,
    });
    expect(summary.success).toBe(true);
    expect(summary.data).not.toHaveProperty('byZone');
    expect(summary.data).not.toHaveProperty('discreetBreaks');
  });

  it('validates the critical-state mirror, older ones with badges and milestones included', () => {
    const state = {
      v: 1,
      deviceId: DEVICE_ID,
      writeSeq: 42,
      updatedAt: 0,
      progress: { xp: { [DEVICE_ID]: 1200 }, breaks: { [DEVICE_ID]: 30 }, activeSeconds: { [DEVICE_ID]: 5400 } },
      streak: { evaluatedThrough: '2026-12-14', current: 4, best: 9, freezes: 1, lastActiveDate: '2026-12-14' },
      recentActivity: { anchor: '2026-12-14', bits: 'f0f' },
      badges: ['first-break'],
      milestones: [],
      settings: createDefaultSettings(0, [PROGRAM_ID]),
    };
    const parsed = CriticalStateSchema.safeParse(state);
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty('badges');
    const tooManyDevices = Object.fromEntries(
      Array.from({ length: 17 }, (_, index) => [`019a0b1c-2d3e-7f40-8152-${String(index).padStart(12, '0')}`, 1]),
    );
    expect(
      CriticalStateSchema.safeParse({ ...state, progress: { ...state.progress, xp: tooManyDevices } }).success,
    ).toBe(false);
  });
});
