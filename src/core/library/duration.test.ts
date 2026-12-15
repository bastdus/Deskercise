import { describe, expect, it } from 'vitest';
import type { Exercise } from '../schemas/library';
import { exerciseSeconds, measureSeconds, programSeconds } from './duration';

type Timed = Pick<Exercise, 'measure' | 'perSide'>;
const plank: Timed = { measure: { kind: 'duration', seconds: 30 }, perSide: false };
const lunge: Timed = { measure: { kind: 'reps', reps: 8, secondsPerRep: 3 }, perSide: true };

describe('durations', () => {
  it('measures durations and repetitions', () => {
    expect(measureSeconds(plank.measure)).toBe(30);
    expect(measureSeconds(lunge.measure)).toBe(24);
    expect(exerciseSeconds(lunge)).toBe(48);
    expect(exerciseSeconds(plank, { kind: 'duration', seconds: 45 })).toBe(45);
  });

  it('adds rests between steps and ignores missing exercises', () => {
    const exercises = new Map<string, Timed>([
      ['p', plank],
      ['l', lunge],
    ]);
    const steps = [{ exerciseId: 'p' }, { exerciseId: 'l' }, { exerciseId: 'gone' }];
    expect(programSeconds({ steps, restSeconds: 5 }, exercises)).toBe(30 + 48 + 2 * 5);
    expect(programSeconds({ steps: steps.slice(0, 1), restSeconds: 5 }, exercises)).toBe(30);
  });
});
