import { describe, expect, it } from 'vitest';
import { exerciseWire, programWire } from '../../../tests/fixtures/exchange';
import { ChallengeWire, ExerciseSchema, ExerciseWire, MAX_TRANSLATIONS, ProgramWire, TimeOffWire } from './library';
import { z } from './zod';

describe('exercise', () => {
  it('decodes a file exercise into a database row and encodes it back', () => {
    const row = ExerciseWire.parse(exerciseWire());
    expect(row.createdAt).toBe(Date.UTC(2026, 9, 1));
    expect(ExerciseSchema.safeParse(row).success).toBe(true);
    expect(z.encode(ExerciseWire, row)).toEqual(exerciseWire());
  });

  it('fills in defaults', () => {
    const { perSide, secondaryZones, equipment, tags, ...minimal } = exerciseWire();
    expect(ExerciseWire.parse(minimal)).toMatchObject({ perSide: false, secondaryZones: [], equipment: [], tags: [] });
  });

  it('strips unknown fields', () => {
    expect(ExerciseWire.parse(exerciseWire({ image: 'pic.png' }))).not.toHaveProperty('image');
  });

  it('rejects invalid values', () => {
    const invalid = [
      { difficulty: 4 },
      { bodyZone: 'tail' },
      { tags: ['squat', 'squat'] },
      { secondaryZones: ['hips', 'core', 'legs', 'arms'] },
      { equipment: ['dumbbell'] },
      { name: 'x'.repeat(81) },
      { instructions: 'x'.repeat(1001) },
      { createdAt: 1_790_812_800_000 },
    ];
    for (const overrides of invalid) {
      expect(ExerciseWire.safeParse(exerciseWire(overrides)).success, JSON.stringify(overrides)).toBe(false);
    }
  });

  it('limits translations and their locale keys', () => {
    const many = Object.fromEntries(
      Array.from({ length: MAX_TRANSLATIONS + 1 }, (_, index) => [
        `l${String.fromCharCode(97 + index)}`,
        { name: 'x' },
      ]),
    );
    expect(ExerciseWire.safeParse(exerciseWire({ translations: many })).success).toBe(false);
    expect(ExerciseWire.safeParse(exerciseWire({ translations: { 'not a locale': { name: 'x' } } })).success).toBe(
      false,
    );
    const polluted = ExerciseWire.parse(
      JSON.parse(JSON.stringify(exerciseWire()).replace('"fr":', '"__proto__":{},"fr":')),
    );
    expect(Object.keys(polluted.translations ?? {})).toEqual(['fr']);
    expect(Object.getPrototypeOf(polluted.translations)).toBe(Object.prototype);
  });
});

describe('program', () => {
  it('needs between 1 and 30 steps', () => {
    expect(ProgramWire.safeParse(programWire()).success).toBe(true);
    expect(ProgramWire.safeParse(programWire({ steps: [] })).success).toBe(false);
    const step = { exerciseId: '0199a8e0-0000-7000-8000-000000000022' };
    expect(ProgramWire.safeParse(programWire({ steps: Array(31).fill(step) })).success).toBe(false);
  });

  it('uses a colour token, never an image', () => {
    const { accent, ...withoutAccent } = programWire();
    expect(ProgramWire.parse(withoutAccent).accent).toBe('green');
    expect(ProgramWire.safeParse(programWire({ accent: 'https://example.org/bg.png' })).success).toBe(false);
  });
});

describe('time off and challenges', () => {
  const base = { createdAt: '2026-12-15T00:00:00.000Z', updatedAt: '2026-12-15T00:00:00.000Z' };

  it('requires date ranges in order', () => {
    const timeOff = { ...base, id: '019b2183-5a3e-7c41-9d2f-3b8e6a0c1d23', kind: 'vacation', from: '2026-12-24' };
    expect(TimeOffWire.safeParse({ ...timeOff, to: '2027-01-02' }).success).toBe(true);
    expect(TimeOffWire.safeParse({ ...timeOff, to: '2026-12-23' }).success).toBe(false);
  });

  it('accepts the two challenge goals', () => {
    const challenge = {
      ...base,
      id: '019b2190-1c2d-7e3f-8a4b-5c6d7e8f9a0b',
      name: 'Leg Week',
      programId: '019b2183-5a3e-7c41-9d2f-3b8e6a0c1d22',
    };
    expect(ChallengeWire.parse({ ...challenge, goal: { kind: 'program-days', count: 5 } }).goal).toEqual({
      kind: 'program-days',
      count: 5,
      consecutiveWorkdays: false,
    });
    expect(
      ChallengeWire.safeParse({ ...challenge, goal: { kind: 'program-sessions', count: 10, withinDays: 14 } }).success,
    ).toBe(true);
    expect(ChallengeWire.safeParse({ ...challenge, goal: { kind: 'program-days', count: 31 } }).success).toBe(false);
    expect(
      ChallengeWire.safeParse({
        ...challenge,
        goal: { kind: 'program-days', count: 5 },
        startsOn: '2027-02-01',
        endsOn: '2027-01-31',
      }).success,
    ).toBe(false);
  });
});
