import { exerciseSeconds } from '../library/duration';
import type { Exercise, Program } from '../schemas/library';
import type { Measure } from '../schemas/primitives';

export interface PlannedStep {
  index: number;
  exerciseId: string;
  measure: Measure;
  /** Estimated active seconds. */
  seconds: number;
}

export interface SessionPlan {
  programId: string;
  steps: PlannedStep[];
  restSeconds: number;
}

/** The steps of a session. Steps whose exercise is missing or deleted are left out. */
export function planSession(
  program: Pick<Program, 'id' | 'steps' | 'restSeconds'>,
  exercises: ReadonlyMap<string, Exercise>,
): SessionPlan {
  const available = program.steps.flatMap((step) => {
    const exercise = exercises.get(step.exerciseId);
    return exercise && exercise.deletedAt === undefined ? [{ step, exercise }] : [];
  });
  return {
    programId: program.id,
    restSeconds: program.restSeconds,
    steps: available.map(({ step, exercise }, index) => ({
      index,
      exerciseId: exercise.id,
      measure: step.measure ?? exercise.measure,
      seconds: exerciseSeconds(exercise, step.measure),
    })),
  };
}
