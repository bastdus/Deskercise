import type { Measure } from '@/core/schemas/primitives';
import type { PlannedStep, SessionPlan } from '@/core/session/plan';

/** What happened to a step, as `session.complete` and `session.abandon` expect it. */
export interface StepResult {
  index: number;
  exerciseId: string;
  status: 'done' | 'skipped';
  measure: Measure;
  activeSeconds: number;
}

export interface RunnerState {
  plan: SessionPlan;
  phase: 'exercise' | 'rest' | 'finished';
  index: number;
  /** 0 for the only or first side, 1 for the second side. */
  side: 0 | 1;
  /** Milliseconds left in a timed part or a rest; undefined for repetitions (the user says when). */
  remaining: number | undefined;
  paused: boolean;
  /** `performance.now()` at the last update. */
  lastNow: number;
  stepActiveMs: number;
  totalActiveMs: number;
  results: StepResult[];
}

export type RunnerAction =
  | { type: 'tick'; now: number }
  | { type: 'togglePause'; now: number }
  /** The current part is done (or the rest is over). */
  | { type: 'done'; now: number }
  | { type: 'skip'; now: number };

const partLength = (step: PlannedStep): number | undefined =>
  step.measure.kind === 'duration' ? step.measure.seconds * 1000 : undefined;

const toSeconds = (ms: number, max: number) => Math.max(0, Math.min(max, Math.round(ms / 1000)));

function startStep(state: RunnerState, index: number): RunnerState {
  const step = state.plan.steps[index];
  if (!step) {
    return { ...state, phase: 'finished', remaining: undefined };
  }
  return { ...state, phase: 'exercise', index, side: 0, remaining: partLength(step), stepActiveMs: 0 };
}

export function startRunner(plan: SessionPlan, now: number): RunnerState {
  return startStep(
    {
      plan,
      phase: 'exercise',
      index: 0,
      side: 0,
      remaining: undefined,
      paused: false,
      lastNow: now,
      stepActiveMs: 0,
      totalActiveMs: 0,
      results: [],
    },
    0,
  );
}

function endStep(state: RunnerState, status: StepResult['status']): RunnerState {
  const step = state.plan.steps[state.index];
  if (!step) {
    return state;
  }
  const result: StepResult = {
    index: step.index,
    exerciseId: step.exerciseId,
    status,
    measure: step.measure,
    activeSeconds: status === 'done' ? toSeconds(state.stepActiveMs, 3600) : 0,
  };
  const next = { ...state, results: [...state.results, result] };
  const isLast = state.index >= state.plan.steps.length - 1;
  if (isLast) {
    return { ...next, phase: 'finished', remaining: undefined };
  }
  return state.plan.restSeconds > 0
    ? { ...next, phase: 'rest', remaining: state.plan.restSeconds * 1000 }
    : startStep(next, state.index + 1);
}

/** The current part is over: the second side comes next, or the step ends. */
function partDone(state: RunnerState): RunnerState {
  const step = state.plan.steps[state.index];
  if (step?.perSide && state.side === 0) {
    return { ...state, side: 1, remaining: partLength(step) };
  }
  return endStep(state, 'done');
}

/** Let time pass: count active time and end timed parts and rests that ran out. */
function advance(state: RunnerState, now: number): RunnerState {
  const elapsed = Math.max(0, now - state.lastNow);
  let next: RunnerState = { ...state, lastNow: now };
  if (state.paused || state.phase === 'finished') {
    return next;
  }
  if (state.phase === 'exercise') {
    // A timed part stops counting when it runs out, even if the page noticed late.
    const counted = state.remaining === undefined ? elapsed : Math.min(elapsed, state.remaining);
    next = { ...next, stepActiveMs: next.stepActiveMs + counted, totalActiveMs: next.totalActiveMs + counted };
  }
  if (next.remaining === undefined) {
    return next;
  }
  const remaining = next.remaining - elapsed;
  if (remaining > 0) {
    return { ...next, remaining };
  }
  return next.phase === 'rest' ? startStep(next, next.index + 1) : partDone({ ...next, remaining: 0 });
}

export function runnerReducer(state: RunnerState, action: RunnerAction): RunnerState {
  // A finished break no longer changes: late key presses must not look like news.
  if (state.phase === 'finished') {
    return state;
  }
  const current = advance(state, action.now);
  if (current.phase === 'finished') {
    return current;
  }
  switch (action.type) {
    case 'tick':
      return current;
    case 'togglePause':
      return { ...current, paused: !current.paused };
    case 'done':
      return current.phase === 'rest'
        ? startStep({ ...current, paused: false }, current.index + 1)
        : partDone({ ...current, paused: false });
    case 'skip':
      return current.phase === 'rest'
        ? startStep({ ...current, paused: false }, current.index + 1)
        : endStep({ ...current, paused: false }, 'skipped');
    default:
      return current;
  }
}

/** The payload of `session.complete` or `session.abandon`. */
export function runnerReport(state: RunnerState) {
  return { steps: state.results, activeSeconds: toSeconds(state.totalActiveMs, 86_400) };
}
