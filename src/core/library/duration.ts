import type { Exercise, Program } from '../schemas/library';
import type { Measure } from '../schemas/primitives';

/** Seconds one round of a measure takes. Repetitions count `secondsPerRep` each. */
export function measureSeconds(measure: Measure): number {
  return measure.kind === 'duration' ? measure.seconds : measure.reps * measure.secondsPerRep;
}

/** Seconds an exercise takes, on both sides when it is done per side. */
export function exerciseSeconds(exercise: Pick<Exercise, 'measure' | 'perSide'>, override?: Measure): number {
  return measureSeconds(override ?? exercise.measure) * (exercise.perSide ? 2 : 1);
}

/**
 * Estimated length of a program: every step plus the rests between steps. Steps whose exercise
 * is missing count for nothing.
 */
export function programSeconds(
  program: Pick<Program, 'steps' | 'restSeconds'>,
  exercises: ReadonlyMap<string, Pick<Exercise, 'measure' | 'perSide'>>,
): number {
  let total = 0;
  for (const step of program.steps) {
    const exercise = exercises.get(step.exerciseId);
    total += exercise ? exerciseSeconds(exercise, step.measure) : 0;
  }
  return total + Math.max(0, program.steps.length - 1) * program.restSeconds;
}
