import { describe, expect, it } from 'vitest';
import levels from '../../data/levels.json';
import gamification from '../../data/rules/gamification.json';
import scheduler from '../../data/rules/scheduler.json';
import { EXERCISE_ID, envelope, exerciseWire, PROGRAM_ID } from '../../tests/fixtures/exchange';
import { type ContentFile, validateContent } from './content';

const LANGUAGES = ['en', 'fr'] as const;

function files(overrides: { exercise?: object; program?: object; extra?: ContentFile[] } = {}): ContentFile[] {
  const exercise = exerciseWire({
    translations: { fr: { name: 'Squats sur chaise', instructions: 'Levez-vous.' } },
    ...overrides.exercise,
  });
  const { $schema, ...programEnvelope } = envelope('program', {
    program: {
      id: PROGRAM_ID,
      createdAt: '2026-12-15T00:00:00.000Z',
      updatedAt: '2026-12-15T00:00:00.000Z',
      name: 'Leg Burner',
      steps: [{ exerciseId: EXERCISE_ID }],
      translations: { fr: { name: 'Brûle-jambes' } },
      ...overrides.program,
    },
  });
  return [
    { path: 'data/exercises/chair-squats.json', json: envelope('exercise', { exercise }) },
    { path: 'data/programs/leg-burner.json', json: programEnvelope },
    { path: 'data/levels.json', json: levels },
    { path: 'data/rules/gamification.json', json: gamification },
    { path: 'data/rules/scheduler.json', json: scheduler },
    ...(overrides.extra ?? []),
  ];
}

const problemsOf = (input: ContentFile[]) =>
  validateContent(input, LANGUAGES).problems.map((p) => `${p.path}: ${p.message}`);

describe('validateContent', () => {
  it('accepts valid content', () => {
    const report = validateContent(files(), LANGUAGES);
    expect(report.problems).toEqual([]);
    expect(report.exercises).toHaveLength(1);
    expect(report.programs[0]).not.toHaveProperty('path');
  });

  it('reports unknown fields instead of silently dropping them', () => {
    expect(problemsOf(files({ exercise: { instruction: 'typo' } }))).toEqual([
      'data/exercises/chair-squats.json: unknown field "data.exercise.instruction"',
    ]);
  });

  it('requires file names to match the English name', () => {
    expect(problemsOf(files({ program: { name: 'Leg Day' } }))).toEqual([
      'data/programs/leg-burner.json: file name should be leg-day.json (slug of the English name)',
    ]);
  });

  it('requires complete translations in supported languages only', () => {
    expect(
      problemsOf(files({ exercise: { translations: { fr: { name: 'Squats' }, de: { name: 'Kniebeugen' } } } })),
    ).toEqual([
      'data/exercises/chair-squats.json: translation "de" is not a supported language other than English',
      'data/exercises/chair-squats.json: missing fr translation of "instructions"',
    ]);
  });

  it('checks program references and id uniqueness', () => {
    expect(problemsOf(files({ program: { steps: [{ exerciseId: PROGRAM_ID }] } }))).toEqual([
      `data/programs/leg-burner.json: step 1 uses ${PROGRAM_ID}, which is not a built-in exercise`,
    ]);
    expect(problemsOf(files({ program: { id: EXERCISE_ID } }))).toContain(
      `data/programs/leg-burner.json: id ${EXERCISE_ID} is already used by data/exercises/chair-squats.json`,
    );
  });

  it('rejects deleted built-ins, schema errors, stray files and missing rule files', () => {
    expect(problemsOf(files({ exercise: { deletedAt: '2026-12-16T00:00:00.000Z' } }))).toEqual([
      'data/exercises/chair-squats.json: built-in content cannot be deleted or updated before creation',
    ]);
    expect(problemsOf(files({ exercise: { difficulty: 9 } }))[0]).toMatch(
      /^data\/exercises\/chair-squats\.json: data\.exercise\.difficulty: /,
    );
    expect(problemsOf(files({ extra: [{ path: 'data/notes.json', json: {} }] }))).toEqual([
      'data/notes.json: unexpected file in data/',
    ]);
    const withoutScheduler = files().filter((file) => file.path !== 'data/rules/scheduler.json');
    expect(problemsOf(withoutScheduler)).toEqual(['data/rules/scheduler.json: required file is missing']);
  });

  it('requires every level title in every language', () => {
    const partial = { version: 1, titles: [{ level: 1, title: { en: 'Chair Potato' } }] };
    const input = files().map((file) => (file.path === 'data/levels.json' ? { ...file, json: partial } : file));
    expect(problemsOf(input)).toEqual(['data/levels.json: level 1: missing fr title']);
  });
});
