import { exerciseSeconds } from '../library/duration';
import type { Exercise, Program } from '../schemas/library';
import type { Measure } from '../schemas/primitives';

export interface PlannedStep {
  index: number;
  exerciseId: string;
  measure: Measure;
  perSide: boolean;
  /** Estimated active seconds, both sides included. */
  seconds: number;
}

export interface SessionPlan {
  programId: string;
  steps: PlannedStep[];
  restSeconds: number;
  /** True when discreet mode removed some steps. */
  discreetOnly: boolean;
}

/**
 * The steps of a break. Steps whose exercise is missing or deleted are left out. In discreet mode
 * only discreet exercises are kept, unless none is: a break is never empty.
 */
export function planSession(
  program: Pick<Program, 'id' | 'steps' | 'restSeconds'>,
  exercises: ReadonlyMap<string, Exercise>,
  options: { discreet: boolean },
): SessionPlan {
  const available = program.steps.flatMap((step) => {
    const exercise = exercises.get(step.exerciseId);
    return exercise && exercise.deletedAt === undefined ? [{ step, exercise }] : [];
  });
  const discreet = available.filter(({ exercise }) => exercise.discreet);
  const discreetOnly = options.discreet && discreet.length > 0 && discreet.length < available.length;
  const chosen = options.discreet && discreet.length > 0 ? discreet : available;
  return {
    programId: program.id,
    restSeconds: program.restSeconds,
    discreetOnly,
    steps: chosen.map(({ step, exercise }, index) => ({
      index,
      exerciseId: exercise.id,
      measure: step.measure ?? exercise.measure,
      perSide: exercise.perSide,
      seconds: exerciseSeconds(exercise, step.measure),
    })),
  };
}
