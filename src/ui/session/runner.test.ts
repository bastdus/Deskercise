import { describe, expect, it } from 'vitest';
import type { SessionPlan } from '@/core/session/plan';
import { runnerReducer, runnerReport, startRunner } from './runner';

const plan: SessionPlan = {
  programId: 'p',
  restSeconds: 5,
  discreetOnly: false,
  steps: [
    { index: 0, exerciseId: 'a', measure: { kind: 'duration', seconds: 10 }, perSide: false, seconds: 10 },
    { index: 1, exerciseId: 'b', measure: { kind: 'duration', seconds: 5 }, perSide: true, seconds: 10 },
    { index: 2, exerciseId: 'c', measure: { kind: 'reps', reps: 8, secondsPerRep: 3 }, perSide: false, seconds: 24 },
  ],
};

describe('session runner', () => {
  it('runs timed steps, both sides and rests on its own', () => {
    let state = startRunner(plan, 0);
    expect(state).toMatchObject({ phase: 'exercise', index: 0, remaining: 10_000 });
    state = runnerReducer(state, { type: 'tick', now: 10_000 });
    expect(state).toMatchObject({ phase: 'rest', remaining: 5000 });
    state = runnerReducer(state, { type: 'tick', now: 15_000 });
    expect(state).toMatchObject({ phase: 'exercise', index: 1, side: 0, remaining: 5000 });
    state = runnerReducer(state, { type: 'tick', now: 20_000 });
    expect(state).toMatchObject({ phase: 'exercise', index: 1, side: 1, remaining: 5000 });
    state = runnerReducer(state, { type: 'tick', now: 25_500 });
    expect(state).toMatchObject({ phase: 'rest' });
    state = runnerReducer(state, { type: 'done', now: 26_000 });
    // Repetitions wait for the user.
    expect(state).toMatchObject({ phase: 'exercise', index: 2, remaining: undefined });
    state = runnerReducer(state, { type: 'tick', now: 100_000 });
    expect(state.phase).toBe('exercise');
    state = runnerReducer(state, { type: 'done', now: 120_000 });
    expect(state.phase).toBe('finished');
    expect(runnerReport(state)).toEqual({
      activeSeconds: 10 + 10 + 94,
      steps: [
        { index: 0, exerciseId: 'a', status: 'done', measure: { kind: 'duration', seconds: 10 }, activeSeconds: 10 },
        { index: 1, exerciseId: 'b', status: 'done', measure: { kind: 'duration', seconds: 5 }, activeSeconds: 10 },
        {
          index: 2,
          exerciseId: 'c',
          status: 'done',
          measure: { kind: 'reps', reps: 8, secondsPerRep: 3 },
          activeSeconds: 94,
        },
      ],
    });
    // Nothing moves once finished.
    expect(runnerReducer(state, { type: 'skip', now: 200_000 }).results).toHaveLength(3);
  });

  it('pauses the clock', () => {
    let state = startRunner(plan, 0);
    state = runnerReducer(state, { type: 'togglePause', now: 2000 });
    state = runnerReducer(state, { type: 'tick', now: 60_000 });
    expect(state).toMatchObject({ paused: true, remaining: 8000, totalActiveMs: 2000 });
    state = runnerReducer(state, { type: 'togglePause', now: 61_000 });
    state = runnerReducer(state, { type: 'tick', now: 62_000 });
    expect(state).toMatchObject({ paused: false, remaining: 7000 });
  });

  it('skips steps and rests, and finishes early on demand', () => {
    let state = startRunner({ ...plan, restSeconds: 0 }, 0);
    state = runnerReducer(state, { type: 'skip', now: 3000 });
    expect(state).toMatchObject({ phase: 'exercise', index: 1 });
    state = runnerReducer(state, { type: 'done', now: 4000 });
    expect(state).toMatchObject({ index: 1, side: 1 });
    expect(runnerReport(state).steps).toEqual([
      { index: 0, exerciseId: 'a', status: 'skipped', measure: { kind: 'duration', seconds: 10 }, activeSeconds: 0 },
    ]);
    const withRest = runnerReducer(runnerReducer(startRunner(plan, 0), { type: 'done', now: 1 }), {
      type: 'skip',
      now: 2,
    });
    expect(withRest).toMatchObject({ phase: 'exercise', index: 1 });
  });

  it('finishes at once when nothing is planned', () => {
    expect(startRunner({ ...plan, steps: [] }, 0).phase).toBe('finished');
  });
});
