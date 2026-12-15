import { envelope } from './envelope';
import { ProgramWire } from './library';
import { z } from './zod';

/**
 * Built-in programs in `data/programs/` use the `program` envelope without the `exercises` list:
 * their steps point to the built-in exercises of `data/exercises/`, checked by `pnpm check:data`.
 * Exercises in `data/exercises/` are plain `exercise` files (`ExerciseFileSchema`).
 */
export const BuiltinProgramFileSchema = envelope('program', z.object({ program: ProgramWire }));
