import { planSeed } from '@/core/content/seed';
import type { Exercise, Program } from '@/core/schemas/library';
import { getMeta, setMeta } from '../meta';
import type { DeskerciseDb } from '../schema';

export interface Builtins {
  exercises: readonly Exercise[];
  programs: readonly Program[];
  version: string;
}

/**
 * Add new built-in exercises and programs, and update the ones the user never touched. Runs
 * inside a write unit (tables: exercises, programs, meta). Returns the number of rows written.
 */
export async function seedBuiltins(db: DeskerciseDb, builtins: Builtins): Promise<number> {
  if ((await getMeta(db, 'seedVersion')) === builtins.version) {
    return 0;
  }
  const [exercises, programs] = await Promise.all([
    db.exercises.bulkGet(builtins.exercises.map((exercise) => exercise.id)),
    db.programs.bulkGet(builtins.programs.map((program) => program.id)),
  ]);
  const exerciseRows = planSeed(builtins.exercises, new Map(exercises.flatMap((row) => (row ? [[row.id, row]] : []))));
  const programRows = planSeed(builtins.programs, new Map(programs.flatMap((row) => (row ? [[row.id, row]] : []))));
  await db.exercises.bulkPut(exerciseRows);
  await db.programs.bulkPut(programRows);
  await setMeta(db, 'seedVersion', builtins.version);
  return exerciseRows.length + programRows.length;
}
