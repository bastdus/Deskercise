import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { EXERCISE_ID, envelope, exerciseWire, programFile } from '../../../tests/fixtures/exchange';
import { jsonDepth, SHARE_MAX_BYTES } from './limits';
import { findMediaProblems, looksLikeMediaKey } from './media-guard';
import { parseShareText } from './parse';

const text = (value: unknown) => JSON.stringify(value);

describe('share file parsing', () => {
  it('reads a self-contained program file', () => {
    const result = parseShareText(text(programFile()));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.contents.type).toBe('program');
      expect(result.contents.programs).toHaveLength(1);
      expect(result.contents.exercises.map((exercise) => exercise.id)).toContain(EXERCISE_ID);
      expect(result.contents.authorNickname).toBe('Camille');
      expect(result.contents.programs[0]?.updatedAt).toBe(Date.parse('2026-12-15T16:40:00.000Z'));
      expect(result.unknownFields).toEqual([]);
    }
  });

  it('strips unknown fields and lists them', () => {
    const file = envelope('exercise', { exercise: exerciseWire({ mood: 'happy' }) }, { generator: 'my-tool' });
    const result = parseShareText(text(file));
    expect(result.ok && result.unknownFields).toEqual(['data.exercise.mood', 'generator']);
    expect(result.ok && 'mood' in (result.contents.exercises[0] ?? {})).toBe(false);
  });

  it.each([
    ['not JSON', '{ nope', 'import.notJson'],
    ['another format', text({ format: 'other' }), 'import.notDeskercise'],
    ['a JSON array', '[]', 'import.notDeskercise'],
    ['a newer version', text({ ...programFile(), schemaVersion: 2 }), 'import.newerVersion'],
    ['a backup', text(envelope('backup', {})), 'import.backupNotSupported'],
    ['a challenge', text(envelope('challenge', {})), 'import.challengeNotSupported'],
    ['an unknown type', text(envelope('poster', {})), 'import.unknownType'],
  ])('rejects %s', (_label, input, key) => {
    const result = parseShareText(input);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.issues[0]?.key).toBe(key);
  });

  it('rejects files over 1 MB before parsing them', () => {
    const result = parseShareText(' '.repeat(SHARE_MAX_BYTES + 1));
    expect(!result.ok && result.issues).toEqual([{ key: 'import.tooLarge', params: { maxKb: 1024 } }]);
  });

  it('rejects files nested too deeply', () => {
    let deep: unknown = 'x';
    for (let level = 0; level < 12; level++) {
      deep = { deep };
    }
    const result = parseShareText(text(envelope('exercise', { exercise: exerciseWire({ extra: deep }) })));
    expect(!result.ok && result.issues[0]?.key).toBe('import.tooDeep');
  });

  it('rejects the whole file when it carries media', () => {
    for (const exercise of [
      exerciseWire({ thumbnailUrl: 'https://example.com/a' }),
      exerciseWire({ notes: 'data:image/png;base64,AAAA' }),
      exerciseWire({ description2: 'see https://example.com/pose.gif' }),
    ]) {
      const result = parseShareText(text(envelope('exercise', { exercise })));
      expect(!result.ok && result.issues[0]?.key).toBe('import.media');
    }
  });

  it('names the item and field of validation errors', () => {
    const file = envelope('exercises', {
      exercises: [
        exerciseWire(),
        exerciseWire({ id: '019b2180-77aa-7b10-a9c3-000000000001', instructions: 'Lift. '.repeat(200) }),
      ],
    });
    const result = parseShareText(text(file));
    expect(!result.ok && result.issues[0]).toEqual({
      key: 'text.tooLong',
      item: { kind: 'exercise', position: 2, name: 'Chair squats' },
      field: 'instructions',
      params: { max: 1000 },
    });
  });

  it('reports steps that point to a missing exercise', () => {
    const file = programFile();
    (file.data as { exercises: unknown[] }).exercises.pop();
    const result = parseShareText(text(file));
    expect(!result.ok && result.issues[0]).toMatchObject({
      key: 'steps.unknownExercise',
      item: { kind: 'program', name: 'Leg Burner' },
      field: 'steps.1.exerciseId',
    });
  });

  it('never throws, whatever the input', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.json(),
          fc.jsonValue().map((value) => text(envelope('program', value as Record<string, unknown>))),
        ),
        (input) => {
          const result = parseShareText(input);
          expect(typeof result.ok).toBe('boolean');
        },
      ),
      { numRuns: 300 },
    );
  });

  it('survives arbitrary mutations of a valid file', () => {
    const base = programFile();
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.constantFrom('name', 'steps', 'measure', 'id', 'tags'), fc.jsonValue())),
        (edits) => {
          const program = { ...(base.data as { program: Record<string, unknown> }).program };
          for (const [key, value] of edits) {
            program[key] = value;
          }
          const result = parseShareText(text({ ...base, data: { ...(base.data as object), program } }));
          expect(typeof result.ok).toBe('boolean');
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('limits and the media guard', () => {
  it('measures JSON depth', () => {
    expect(jsonDepth('x')).toBe(0);
    expect(jsonDepth({ a: [1, { b: 2 }] })).toBe(3);
    // With a limit, counting stops early: the result only says "deeper than the limit".
    expect(jsonDepth({ a: { b: { c: {} } } }, 2)).toBeGreaterThan(2);
  });

  it.each([
    ['image', true],
    ['coverImage', true],
    ['thumbnail_url', true],
    ['avatar-small', true],
    ['instructions', false],
    ['imagination', false],
    ['accent', false],
  ])('%s looks like media: %s', (key, expected) => {
    expect(looksLikeMediaKey(key)).toBe(expected);
  });

  it('reports paths', () => {
    expect(findMediaProblems({ list: [{ logo: 'x' }], note: 'data:image/png;base64,AA' })).toEqual([
      { path: 'list[0].logo', reason: 'media-field' },
      { path: 'note', reason: 'media-text' },
    ]);
  });
});
