import type { ExerciseRow, ProgramRow } from '@/core/schemas/rows';
import type { ReadStore } from './store';

export interface Library {
  /** Every exercise, deleted ones included (programs may still point to them). */
  exercises: ExerciseRow[];
  /** Programs that are not deleted. */
  programs: ProgramRow[];
  /** Every program, deleted ones included (imports compare with them). */
  allPrograms: ProgramRow[];
}

/** The library for the options page: a few hundred rows at most, read in one go. */
export async function readLibrary(store: ReadStore): Promise<Library> {
  const [exercises, programs] = await Promise.all([
    store.getAll<ExerciseRow>('exercises'),
    store.getAll<ProgramRow>('programs'),
  ]);
  return { exercises, programs: programs.filter((program) => program.deletedAt === undefined), allPrograms: programs };
}
