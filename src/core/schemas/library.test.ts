import { describe, expect, it } from 'vitest';
import { exerciseWire, programWire } from '../../../tests/fixtures/exchange';
import { ExerciseSchema, ExerciseWire, MAX_TRANSLATIONS, ProgramWire } from './library';
import { z } from './zod';

describe('exercise', () => {
  it('decodes a file exercise into a database row and encodes it back', () => {
    const row = ExerciseWire.parse(exerciseWire());
    expect(row.createdAt).toBe(Date.UTC(2026, 9, 1));
    expect(ExerciseSchema.safeParse(row).success).toBe(true);
    expect(z.encode(ExerciseWire, row)).toEqual(exerciseWire());
  });

  it('strips unknown fields', () => {
    expect(ExerciseWire.parse(exerciseWire({ image: 'pic.png' }))).not.toHaveProperty('image');
  });

  it('rejects invalid values', () => {
    const invalid = [
      { zones: [] },
      { zones: ['tail'] },
      { zones: ['legs', 'legs'] },
      { zones: ['hips', 'core', 'legs', 'arms', 'neck'] },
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
