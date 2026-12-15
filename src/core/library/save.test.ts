import { describe, expect, it } from 'vitest';
import type { ExerciseRow } from '../schemas/rows';
import { activeAfterDeletion, deletedRow, savedExercise, savedProgram } from './save';

const draft = {
  name: 'Wrist circles',
  instructions: 'Circle both wrists slowly.',
  measure: { kind: 'duration', seconds: 30 },
  difficulty: 1,
  bodyZone: 'wrists-hands',
  discreet: true,
  position: 'either',
};
const context = { now: 1000, newId: () => '0199a8e0-0000-7000-8000-0000000000aa' };

describe('saving library items', () => {
  it('creates a user exercise with defaults', () => {
    const row = savedExercise(undefined, draft, context);
    expect(row).toMatchObject({
      id: '0199a8e0-0000-7000-8000-0000000000aa',
      createdAt: 1000,
      updatedAt: 1000,
      origin: 'user',
      userModified: false,
      perSide: false,
      tags: [],
    });
  });

  it('keeps identity, marks edited built-ins and never moves updatedAt backwards', () => {
    const builtin = { ...savedExercise(undefined, draft, context), origin: 'builtin', updatedAt: 5000 } as ExerciseRow;
    const edited = savedExercise(builtin, { ...draft, name: 'Wrist rolls' }, context);
    expect(edited).toMatchObject({
      id: builtin.id,
      createdAt: 1000,
      updatedAt: 5001,
      userModified: true,
      name: 'Wrist rolls',
    });
  });

  it('brings a deleted item back when it is saved again', () => {
    const row = deletedRow(savedExercise(undefined, draft, context), 2000);
    expect(row.deletedAt).toBe(2000);
    expect(savedExercise(row, draft, { ...context, now: 3000 }).deletedAt).toBeUndefined();
  });

  it('rejects invalid drafts', () => {
    expect(() => savedExercise(undefined, { ...draft, name: '' }, context)).toThrow();
    expect(() => savedProgram(undefined, { name: 'Empty', steps: [] }, context)).toThrow();
  });
});

describe('deleting a program used for reminders', () => {
  it('refuses to delete the only selected program', () => {
    expect(activeAfterDeletion(['a', 'b'], 'b')).toEqual({ ok: true, activeIds: ['a'] });
    expect(activeAfterDeletion(['a'], 'b')).toEqual({ ok: true, activeIds: ['a'] });
    expect(activeAfterDeletion(['a'], 'a')).toEqual({ ok: false, error: 'selectedProgram' });
  });
});
