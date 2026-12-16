import { describe, expect, it } from 'vitest';
import type { ExerciseLog, Session } from '../schemas/history';
import type { DailySummary } from '../schemas/summary';
import { buildDailySummary, sameCounts } from './daily-summary';

const DEVICE = '0199a8e0-0000-7000-8000-ffffffffffff';
const EX = '0199a8e0-0000-7000-8000-00000000000e';
const PROGRAM = '0199a8e0-0000-7000-8000-00000000000f';

function session(id: string, overrides: Partial<Session>): Session {
  return {
    id,
    deviceId: DEVICE,
    programId: PROGRAM,
    trigger: 'reminder',
    status: 'completed',
    snoozeCount: 0,
    localDate: '2026-12-15',
    tz: 'Europe/Paris',
    stepsTotal: 2,
    stepsDone: 2,
    activeSeconds: 60,
    counted: true,
    xp: { exercises: 32, total: 32 },
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

function log(sessionId: string, index: number, overrides: Partial<ExerciseLog> = {}): ExerciseLog {
  return {
    id: `${sessionId}:${index}`,
    sessionId,
    deviceId: DEVICE,
    localDate: '2026-12-15',
    exerciseId: EX,
    index,
    status: 'done',
    measure: { kind: 'reps', reps: 10, secondsPerRep: 3 },
    activeSeconds: 30,
    xp: 6,
    ...overrides,
  };
}

describe('daily summary', () => {
  const a = '0199a8e0-0000-7000-8000-00000000000a';
  const b = '0199a8e0-0000-7000-8000-00000000000b';
  const c = '0199a8e0-0000-7000-8000-00000000000c';
  const input = {
    localDate: '2026-12-15',
    deviceId: DEVICE,
    sessions: [
      session(a, { startMinute: 600 }),
      session(b, { status: 'skipped', counted: false, xp: null, activeSeconds: 0 }),
      session(c, { trigger: 'manual', status: 'partial', stepsDone: 1, startMinute: 700, xp: null, counted: false }),
    ],
    logs: [log(a, 0), log(a, 1, { measure: { kind: 'duration', seconds: 30 } }), log(c, 0, { status: 'skipped' })],
    goal: 6,
    workday: true,
    previous: undefined,
    now: 1000,
  };

  it('counts the day from its sessions and logs', () => {
    const summary = buildDailySummary(input);
    expect(summary).toMatchObject({
      reminders: 2,
      completed: 1,
      partial: 1,
      skipped: 1,
      manual: 1,
      counted: 1,
      exercisesDone: 2,
      activeSeconds: 120,
      sessionXp: 32,
      goalSnapshot: 6,
      workdaySnapshot: true,
      revision: 1,
    });
  });

  it('keeps the goal of the day once a break counted, and the same rows give the same counts', () => {
    const first = buildDailySummary(input);
    const again = buildDailySummary({ ...input, goal: 3, workday: false, previous: first, now: 500 });
    expect(again).toMatchObject({ goalSnapshot: 6, workdaySnapshot: true, revision: 2, updatedAt: 1001 });
    expect(sameCounts(first, again)).toBe(true);
    const quiet = buildDailySummary({ ...input, sessions: [], logs: [] });
    expect(buildDailySummary({ ...input, goal: 4, previous: quiet }).goalSnapshot).toBe(4);
  });

  it('gives the same summary whatever the order of the rows', () => {
    const forward = buildDailySummary(input);
    const backward = buildDailySummary({
      ...input,
      sessions: [...input.sessions].reverse(),
      logs: [...input.logs].reverse(),
    });
    expect(JSON.stringify(backward)).toBe(JSON.stringify(forward));
    const { counted, ...rest } = forward;
    expect(sameCounts({ ...rest, counted } as DailySummary, forward)).toBe(true);
  });

  it('does not rewrite an older summary only to drop its detail fields (D78)', () => {
    const summary = buildDailySummary(input);
    expect(Object.keys(summary)).not.toContain('byZone');
    const older = {
      ...summary,
      discreetBreaks: 1,
      firstStartMinute: 600,
      lastStartMinute: 700,
      byZone: { legs: { count: 1, seconds: 30 } },
      byExercise: { [EX]: { count: 2, reps: 10, seconds: 60, bestRepsInSession: 10 } },
      byProgram: { [PROGRAM]: 1 },
      byTag: { squat: { count: 1, reps: 10 } },
    } as DailySummary;
    expect(sameCounts(older, summary)).toBe(true);
    expect(sameCounts({ ...older, counted: 2 }, summary)).toBe(false);
  });
});
