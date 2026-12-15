import { seedVersion } from '@/core/content/seed';
import { BuiltinProgramFileSchema } from '@/core/schemas/content';
import { ExerciseFileSchema } from '@/core/schemas/envelope';
import type { Builtins } from '@/db/write/seed';

/** Raw JSON of the built-in content, bundled into the background only. */
const exerciseFiles = import.meta.glob<unknown>('../../data/exercises/*.json', { eager: true, import: 'default' });
const programFiles = import.meta.glob<unknown>('../../data/programs/*.json', { eager: true, import: 'default' });

/** Programs active on a new install. Discreet mode is used on demand, not in the rotation. */
/** The program reminders use on a new install (one at a time, D31). */
export const DEFAULT_PROGRAM_SLUGS = ['full-body'] as const;

function slugOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1, -'.json'.length);
}

let cached: (Builtins & { defaultProgramIds: string[] }) | undefined;

/**
 * Parse the bundled content (validated in CI by `pnpm check:data`, parsed again here so a broken
 * file can never reach the database). Parsed once per worker lifetime.
 */
export function loadBuiltins(): Builtins & { defaultProgramIds: string[] } {
  if (cached) {
    return cached;
  }
  const exercises = Object.values(exerciseFiles).map((raw) => ExerciseFileSchema.parse(raw).data.exercise);
  const programsBySlug = Object.entries(programFiles).map(
    ([path, raw]) => [slugOf(path), BuiltinProgramFileSchema.parse(raw).data.program] as const,
  );
  const programs = programsBySlug.map(([, program]) => program);
  const defaultProgramIds = programsBySlug
    .filter(([slug]) => (DEFAULT_PROGRAM_SLUGS as readonly string[]).includes(slug))
    .map(([, program]) => program.id);
  cached = { exercises, programs, version: seedVersion([...exercises, ...programs]), defaultProgramIds };
  return cached;
}
