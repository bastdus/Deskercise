import { describe, expect, it } from 'vitest';
import type { Exercise } from '../schemas/library';
import { applySessionEvent, createSession, isCounted } from './lifecycle';
import { planSession } from './plan';

const TZ = 'Europe/Paris';
const NOW = Date.UTC(2026, 11, 15, 9, 0);
const ids = {
  session: '0199a8e0-0000-7000-8000-000000000001',
  device: '0199a8e0-0000-7000-8000-000000000002',
  program: '0199a8e0-0000-7000-8000-000000000003',
};

function exercise(id: string, overrides: Partial<Exercise> = {}): Exercise {
  return {
    id,
    createdAt: 0,
    updatedAt: 0,
    name: id,
    instructions: 'Do it.',
    measure: { kind: 'duration', seconds: 30 },
    perSide: false,
    difficulty: 1,
    bodyZone: 'neck',
    secondaryZones: [],
    discreet: true,
    position: 'seated',
    equipment: [],
    tags: [],
    ...overrides,
  };
}

describe('session plan', () => {
  const exercises = new Map([
    ['a', exercise('a')],
    ['b', exercise('b', { discreet: false, perSide: true })],
    ['c', exercise('c', { deletedAt: 5 })],
  ]);
  const program = {
    id: ids.program,
    restSeconds: 5,
    steps: [
      { exerciseId: 'a' },
      { exerciseId: 'b', measure: { kind: 'duration' as const, seconds: 10 } },
      { exerciseId: 'c' },
      { exerciseId: 'gone' },
    ],
  };

  it('keeps existing exercises with their measure and length', () => {
    const plan = planSession(program, exercises, { discreet: false });
    expect(plan.steps).toEqual([
      { index: 0, exerciseId: 'a', measure: { kind: 'duration', seconds: 30 }, perSide: false, seconds: 30 },
      { index: 1, exerciseId: 'b', measure: { kind: 'duration', seconds: 10 }, perSide: true, seconds: 20 },
    ]);
    expect(plan.discreetOnly).toBe(false);
  });

  it('keeps only discreet exercises in discreet mode, but never empties a break', () => {
    const plan = planSession(program, exercises, { discreet: true });
    expect(plan.steps.map((step) => step.exerciseId)).toEqual(['a']);
    expect(plan.discreetOnly).toBe(true);
    const loud = planSession({ ...program, steps: [{ exerciseId: 'b' }] }, exercises, { discreet: true });
    expect(loud.steps.map((step) => step.exerciseId)).toEqual(['b']);
    expect(loud.discreetOnly).toBe(false);
  });
});

describe('session lifecycle', () => {
  const pending = createSession({
    id: ids.session,
    deviceId: ids.device,
    programId: ids.program,
    trigger: 'reminder',
    stepsTotal: 4,
    now: NOW,
    timeZone: TZ,
  });

  it('starts a reminder as pending and a manual break in progress', () => {
    expect(pending).toMatchObject({ status: 'pending', remindedAt: NOW, localDate: '2026-12-15', xp: null });
    const manual = createSession({
      ...ids,
      id: ids.session,
      deviceId: ids.device,
      programId: null,
      trigger: 'manual',
      stepsTotal: 3,
      now: NOW,
      timeZone: TZ,
    });
    expect(manual).toMatchObject({ status: 'in-progress', startedAt: NOW, startMinute: 600 });
  });

  it('follows the answer flow and is idempotent', () => {
    const snoozed = applySessionEvent(pending, { type: 'snooze', at: NOW + 1 });
    expect(snoozed.ok && snoozed.session.snoozeCount).toBe(1);
    const started = applySessionEvent(pending, { type: 'start', at: NOW + 60_000, timeZone: TZ });
    if (!started.ok) {
      throw new Error('start');
    }
    expect(started.session).toMatchObject({ status: 'in-progress', startMinute: 601 });
    expect(applySessionEvent(started.session, { type: 'start', at: NOW + 1, timeZone: TZ })).toMatchObject({
      changed: false,
    });

    const completed = applySessionEvent(started.session, {
      type: 'complete',
      at: NOW + 300_000,
      stepsDone: 4,
      activeSeconds: 150.4,
    });
    if (!completed.ok) {
      throw new Error('complete');
    }
    expect(completed.session).toMatchObject({
      status: 'completed',
      counted: true,
      activeSeconds: 150,
      endedAt: NOW + 300_000,
    });
    expect(
      applySessionEvent(completed.session, { type: 'complete', at: NOW + 400_000, stepsDone: 1, activeSeconds: 9 }),
    ).toEqual({
      ok: true,
      session: completed.session,
      changed: false,
    });
  });

  it('counts a break when at least half of it is done', () => {
    expect(isCounted(2, 4)).toBe(true);
    expect(isCounted(1, 4)).toBe(false);
    expect(isCounted(0, 0)).toBe(false);
    const started = applySessionEvent(pending, { type: 'start', at: NOW, timeZone: TZ });
    if (!started.ok) {
      throw new Error('start');
    }
    const half = applySessionEvent(started.session, { type: 'abandon', at: NOW + 1, stepsDone: 2, activeSeconds: 60 });
    expect(half.ok && half.session).toMatchObject({ status: 'partial', counted: true });
    const little = applySessionEvent(started.session, {
      type: 'abandon',
      at: NOW + 1,
      stepsDone: 1,
      activeSeconds: 20,
    });
    expect(little.ok && little.session).toMatchObject({ status: 'abandoned', counted: false });
    const nothing = applySessionEvent(started.session, {
      type: 'complete',
      at: NOW + 1,
      stepsDone: 0,
      activeSeconds: 0,
    });
    expect(nothing.ok && nothing.session).toMatchObject({ status: 'abandoned', counted: false });
    const shortDone = applySessionEvent(started.session, {
      type: 'complete',
      at: NOW + 1,
      stepsDone: 9,
      activeSeconds: 20,
    });
    expect(shortDone.ok && shortDone.session).toMatchObject({ status: 'completed', stepsDone: 4 });
  });

  it('refuses answers that do not fit the state', () => {
    expect(applySessionEvent(pending, { type: 'complete', at: NOW, stepsDone: 1, activeSeconds: 1 })).toEqual({
      ok: false,
      error: 'invalidTransition',
    });
    const skipped = applySessionEvent(pending, { type: 'skip', at: NOW });
    if (!skipped.ok) {
      throw new Error('skip');
    }
    expect(applySessionEvent(skipped.session, { type: 'skip', at: NOW })).toMatchObject({ changed: false });
    expect(applySessionEvent(skipped.session, { type: 'start', at: NOW, timeZone: TZ }).ok).toBe(false);
    const missed = applySessionEvent(pending, { type: 'miss', at: NOW });
    expect(missed.ok && missed.session.status).toBe('missed');
  });
});
