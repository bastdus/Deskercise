import { describe, expect, it } from 'vitest';
import { ExerciseSchema, ProgramSchema } from '../schemas/library';
import { upgradeLegacyExercise, upgradeLegacyLibrary, upgradeLegacyProgram } from './legacy';

const oldExercise = {
  id: '0199a8e0-0000-7000-8000-000000000001',
  createdAt: 0,
  updatedAt: 0,
  name: 'Neck tilt',
  instructions: 'Tilt, then switch sides.',
  measure: { kind: 'duration', seconds: 20 },
  perSide: true,
  difficulty: 2,
  bodyZone: 'neck',
  secondaryZones: ['shoulders', 'neck'],
  discreet: true,
  position: 'seated',
  equipment: ['chair'],
  tags: ['stretch'],
  safetyNote: 'Go slowly.',
  translations: { fr: { name: 'Inclinaison', safetyNote: 'Doucement.' } },
};

const oldProgram = {
  id: '0199a8e0-0000-7000-8000-100000000001',
  createdAt: 0,
  updatedAt: 0,
  name: 'Neck',
  description: 'For the neck.',
  steps: [{ exerciseId: oldExercise.id }],
  restSeconds: 5,
  tags: ['neck'],
  accent: 'green',
  translations: { fr: { name: 'Cou', description: 'Pour le cou.' } },
};

describe('legacy library items', () => {
  it('turns the main and secondary zones into one list, and both sides into one longer timer', () => {
    expect(upgradeLegacyExercise(oldExercise)).toEqual({
      id: oldExercise.id,
      createdAt: 0,
      updatedAt: 0,
      name: 'Neck tilt',
      instructions: 'Tilt, then switch sides.',
      measure: { kind: 'duration', seconds: 40 },
      zones: ['neck', 'shoulders'],
      discreet: true,
      translations: { fr: { name: 'Inclinaison' } },
    });
    expect(ExerciseSchema.safeParse(upgradeLegacyExercise(oldExercise)).success).toBe(true);
  });

  it('keeps repetitions, and leaves current items alone', () => {
    const reps = { ...oldExercise, measure: { kind: 'reps', reps: 10, secondsPerRep: 2 } };
    expect(upgradeLegacyExercise(reps)).toMatchObject({ measure: reps.measure });
    const current = upgradeLegacyExercise(oldExercise);
    expect(upgradeLegacyExercise(current)).toBe(current);
    expect(upgradeLegacyExercise('nonsense')).toBe('nonsense');
  });

  it('drops program descriptions and tags', () => {
    const upgraded = upgradeLegacyProgram(oldProgram);
    expect(upgraded).not.toHaveProperty('description');
    expect(upgraded).not.toHaveProperty('tags');
    expect(upgraded).toMatchObject({ translations: { fr: { name: 'Cou' } } });
    expect(ProgramSchema.safeParse(upgraded).success).toBe(true);
  });

  it('upgrades every item of a file or backup section', () => {
    expect(
      upgradeLegacyLibrary({ exercise: oldExercise, exercises: [oldExercise], programs: [oldProgram], other: 1 }),
    ).toMatchObject({
      exercise: { zones: ['neck', 'shoulders'] },
      exercises: [{ zones: ['neck', 'shoulders'] }],
      programs: [{ name: 'Neck' }],
      other: 1,
    });
  });
});
