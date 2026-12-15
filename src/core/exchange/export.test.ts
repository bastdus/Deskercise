import { describe, expect, it } from 'vitest';
import { programFile } from '../../../tests/fixtures/exchange';
import type { Exercise } from '../schemas/library';
import { ExportError, exportExercises, exportPrograms } from './export';
import { parseShareText } from './parse';

function fixture() {
  const result = parseShareText(JSON.stringify(programFile()));
  if (!result.ok) {
    throw new Error('fixture expected to be valid');
  }
  return result.contents;
}

const options = { appVersion: '0.1.0', now: Date.UTC(2026, 11, 15, 16, 42, 7) };

describe('share export', () => {
  const { exercises, programs } = fixture();
  const library = new Map<string, Exercise>(exercises.map((exercise) => [exercise.id, exercise]));

  it('round-trips a program with every exercise it uses', () => {
    const local = programs.map((program) => ({ ...program, origin: 'user', userModified: false, importedAt: 5 }));
    const exported = exportPrograms(local, library, { ...options, nickname: 'Camille' });
    expect(exported.fileName).toBe('deskercise-program-leg-burner.json');
    expect(exported.text.endsWith('}\n')).toBe(true);
    expect(exported.text).toContain('\n  "format": "deskercise"');
    const raw = JSON.parse(exported.text);
    expect(raw).toMatchObject({
      $schema: 'https://bastdus.github.io/Deskercise/schemas/v1/program.schema.json',
      type: 'program',
      exportedAt: '2026-12-15T16:42:07.000Z',
      author: { nickname: 'Camille' },
    });
    expect(raw.data.program).not.toHaveProperty('origin');
    const reread = parseShareText(exported.text);
    expect(reread.ok && reread.contents.programs).toEqual(programs);
    expect(reread.ok && reread.contents.exercises).toEqual(exercises);
    expect(reread.ok && reread.unknownFields).toEqual([]);
  });

  it('exports one or several exercises without the nickname unless asked', () => {
    const one = exportExercises(exercises.slice(0, 1), options);
    expect(one.fileName).toBe('deskercise-exercise-chair-squats.json');
    expect(JSON.parse(one.text).author).toEqual({});
    const many = exportExercises(exercises, options);
    expect(many.fileName).toBe('deskercise-exercises.json');
    const reread = parseShareText(many.text);
    expect(reread.ok && reread.contents.exercises).toEqual(exercises);
  });

  it('never exports deletion marks', () => {
    const [first] = exercises;
    if (!first) {
      throw new Error('fixture');
    }
    const exported = exportExercises([{ ...first, deletedAt: 1 }], options);
    expect(JSON.parse(exported.text).data.exercise).not.toHaveProperty('deletedAt');
  });

  it('refuses empty exports and programs with missing exercises', () => {
    expect(() => exportExercises([], options)).toThrow(ExportError);
    expect(() => exportPrograms(programs, new Map(), options)).toThrow(ExportError);
    expect(() => exportPrograms([], library, options)).toThrow(ExportError);
  });

  it('exports several programs into one file', () => {
    const second = {
      ...programs[0],
      id: '019b2183-5a3e-7c41-9d2f-3b8e6a0c1d23',
      name: 'Second',
    } as (typeof programs)[0];
    const exported = exportPrograms([...programs, second], library, options);
    expect(exported.fileName).toBe('deskercise-programs.json');
    const reread = parseShareText(exported.text);
    expect(reread.ok && reread.contents.programs).toHaveLength(2);
    expect(reread.ok && reread.contents.exercises).toHaveLength(2);
  });
});
