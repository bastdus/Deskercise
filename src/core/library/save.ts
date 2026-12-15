import { ExerciseSchema, ProgramSchema } from '../schemas/library';
import type { ExerciseRow, ProgramRow } from '../schemas/rows';
import type { z } from '../schemas/zod';

/** What the editor sends: everything but the identity and the timestamps. */
export const ExerciseDraftSchema = ExerciseSchema.omit({ id: true, createdAt: true, updatedAt: true, deletedAt: true });
export type ExerciseDraft = z.input<typeof ExerciseDraftSchema>;

export const ProgramDraftSchema = ProgramSchema.omit({ id: true, createdAt: true, updatedAt: true, deletedAt: true });
export type ProgramDraft = z.input<typeof ProgramDraftSchema>;

interface SaveContext {
  now: number;
  newId: () => string;
}

type Row = ExerciseRow | ProgramRow;

function saved<R extends Row>(existing: R | undefined, draft: object, context: SaveContext): R {
  if (!existing) {
    const id = context.newId();
    return { ...draft, id, createdAt: context.now, updatedAt: context.now, origin: 'user', userModified: false } as R;
  }
  return {
    ...draft,
    id: existing.id,
    createdAt: existing.createdAt,
    // Never move backwards, even if the clock did: newest `updatedAt` wins in merges.
    updatedAt: Math.max(context.now, existing.updatedAt + 1),
    origin: existing.origin,
    // A built-in the user changed is no longer updated by app releases.
    userModified: existing.userModified || existing.origin === 'builtin',
    ...(existing.importedAt === undefined ? {} : { importedAt: existing.importedAt }),
  } as R;
}

/** A new exercise, or the edited version of an existing one. A deleted one comes back. */
export function savedExercise(existing: ExerciseRow | undefined, draft: unknown, context: SaveContext): ExerciseRow {
  return saved(existing, ExerciseDraftSchema.parse(draft), context);
}

export function savedProgram(existing: ProgramRow | undefined, draft: unknown, context: SaveContext): ProgramRow {
  return saved(existing, ProgramDraftSchema.parse(draft), context);
}

/** Deletions are soft: the row stays as a tombstone so merges and imports know about it. */
export function deletedRow<R extends Row>(row: R, now: number): R {
  return {
    ...row,
    deletedAt: now,
    updatedAt: Math.max(now, row.updatedAt + 1),
    userModified: row.userModified || row.origin === 'builtin',
  };
}

export const MAX_ACTIVE_PROGRAMS = 10;

export type ActiveProgramsError = 'lastActiveProgram' | 'tooManyActivePrograms';

/** The rotation after turning a program on or off. At least one, at most ten. */
export function nextActivePrograms(
  activeIds: readonly string[],
  programId: string,
  active: boolean,
): { ok: true; activeIds: string[] } | { ok: false; error: ActiveProgramsError } {
  const without = activeIds.filter((id) => id !== programId);
  if (!active) {
    return without.length === 0 ? { ok: false, error: 'lastActiveProgram' } : { ok: true, activeIds: without };
  }
  if (activeIds.includes(programId)) {
    return { ok: true, activeIds: [...activeIds] };
  }
  return without.length >= MAX_ACTIVE_PROGRAMS
    ? { ok: false, error: 'tooManyActivePrograms' }
    : { ok: true, activeIds: [...without, programId] };
}
