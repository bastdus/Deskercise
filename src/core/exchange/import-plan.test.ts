import { describe, expect, it } from 'vitest';
import { EXERCISE_ID, OTHER_EXERCISE_ID, PROGRAM_ID, programFile } from '../../../tests/fixtures/exchange';
import type { ExerciseRow, ProgramRow } from '../schemas/rows';
import {
  applyImportPlan,
  canonicalContent,
  copyName,
  type LocalLibrary,
  planImport,
  resolveActions,
} from './import-plan';
import { parseShareText, type ShareContents } from './parse';

const NOW = Date.UTC(2026, 11, 20);

function contents(): ShareContents {
  const result = parseShareText(JSON.stringify(programFile()));
  if (!result.ok) {
    throw new Error('fixture expected to be valid');
  }
  return result.contents;
}

function library(exercises: ExerciseRow[] = [], programs: ProgramRow[] = []): LocalLibrary {
  return {
    exercises: new Map(exercises.map((row) => [row.id, row])),
    programs: new Map(programs.map((row) => [row.id, row])),
  };
}

function ids(): () => string {
  let next = 0;
  return () => `0199a8e0-0000-7000-8000-0000000f${String(++next).padStart(4, '0')}`;
}

describe('import plan', () => {
  const file = contents();
  const [squats, wallSit] = file.exercises;
  const [program] = file.programs;
  if (!squats || !wallSit || !program) {
    throw new Error('fixture');
  }
  const asRow = <T extends object>(item: T, extra: Partial<ExerciseRow> = {}) =>
    ({ ...item, origin: 'builtin', userModified: false, ...extra }) as T & ExerciseRow;

  it('classifies every item', () => {
    const local = library(
      [asRow(squats), asRow({ ...wallSit, name: 'Old name', updatedAt: wallSit.updatedAt - 1 })],
      [{ ...program, name: 'Mine', updatedAt: program.updatedAt + 1, origin: 'user', userModified: false }],
    );
    const plan = planImport(file, local);
    expect(plan.exercises.map((item) => [item.key, item.status, item.choices[0]])).toEqual([
      [`exercise:${EXERCISE_ID}`, 'same', 'skip'],
      [`exercise:${OTHER_EXERCISE_ID}`, 'update', 'replace'],
    ]);
    expect(plan.programs.map((item) => [item.status, item.choices])).toEqual([
      ['older', ['skip', 'replace', 'keep-both']],
    ]);
  });

  it('ignores timestamps and key order when comparing content', () => {
    expect(canonicalContent({ b: 1, a: [{ d: 2, c: 3 }], updatedAt: 5 })).toBe(
      canonicalContent({ a: [{ c: 3, d: 2 }], b: 1, updatedAt: 9, origin: 'builtin' }),
    );
  });

  it('adds new items with their original ids and timestamps', () => {
    const plan = planImport(file, library());
    const writes = applyImportPlan(plan, {}, { now: NOW, newId: ids(), local: library() });
    expect(writes.counts).toMatchObject({ added: 3, skipped: 0 });
    expect(writes.programs[0]).toMatchObject({ id: PROGRAM_ID, origin: 'imported', importedAt: NOW });
    expect(writes.programs[0]?.updatedAt).toBe(program.updatedAt);
  });

  it('always writes the exercises a written program needs', () => {
    const plan = planImport(file, library());
    const actions = resolveActions(plan, { [`exercise:${EXERCISE_ID}`]: 'skip' });
    expect(actions.get(`exercise:${EXERCISE_ID}`)).toBe('add');
    const skipped = resolveActions(plan, { [`exercise:${EXERCISE_ID}`]: 'skip', [`program:${PROGRAM_ID}`]: 'skip' });
    expect(skipped.get(`exercise:${EXERCISE_ID}`)).toBe('skip');
  });

  it('ignores actions that are not allowed for an item', () => {
    const local = library([asRow(squats), asRow(wallSit)]);
    const actions = resolveActions(planImport(file, local), { [`exercise:${EXERCISE_ID}`]: 'replace' });
    expect(actions.get(`exercise:${EXERCISE_ID}`)).toBe('skip');
  });

  it('keeps both copies and re-points program steps', () => {
    const local = library(
      [
        asRow(
          { ...squats, name: 'Chair squats', instructions: 'Mine.', updatedAt: squats.updatedAt - 1 },
          { origin: 'user' },
        ),
      ],
      [],
    );
    const plan = planImport(file, local);
    const writes = applyImportPlan(
      plan,
      { [`exercise:${EXERCISE_ID}`]: 'keep-both' },
      { now: NOW, newId: ids(), local },
    );
    const copy = writes.exercises.find((row) => row.name === 'Chair squats (2)');
    expect(copy).toMatchObject({ createdAt: NOW, updatedAt: NOW, origin: 'imported' });
    expect(copy?.id).not.toBe(EXERCISE_ID);
    expect(copy?.translations).toBeUndefined();
    expect(writes.programs[0]?.steps[0]?.exerciseId).toBe(copy?.id);
    expect(writes.counts.copied).toBe(1);
  });

  it('restores a deleted item so it wins over the deletion', () => {
    const local = library([asRow({ ...squats, deletedAt: NOW - 10, updatedAt: NOW - 10 }, { userModified: true })]);
    const plan = planImport(file, local);
    expect(plan.exercises[0]?.status).toBe('deleted');
    const writes = applyImportPlan(plan, { [`exercise:${EXERCISE_ID}`]: 'restore' }, { now: NOW, newId: ids(), local });
    const restored = writes.exercises.find((row) => row.id === EXERCISE_ID);
    expect(restored?.deletedAt).toBeUndefined();
    expect(restored?.updatedAt).toBe(NOW);
    expect(restored).toMatchObject({ origin: 'builtin', userModified: true });
  });

  it('marks a replaced built-in as modified so app updates leave it alone', () => {
    const local = library([asRow({ ...wallSit, name: 'Older', updatedAt: wallSit.updatedAt - 1 })]);
    const writes = applyImportPlan(planImport(file, local), {}, { now: NOW, newId: ids(), local });
    expect(writes.exercises.find((row) => row.id === OTHER_EXERCISE_ID)).toMatchObject({
      origin: 'builtin',
      userModified: true,
      name: 'Desk wall sit',
    });
  });

  it('numbers copies and keeps names within the limit', () => {
    expect(copyName('Neck rolls', new Set(['neck rolls (2)']))).toBe('Neck rolls (3)');
    const long = 'x'.repeat(80);
    expect(copyName(long, new Set())).toHaveLength(80);
  });
});
