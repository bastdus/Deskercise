import { FILE_SCHEMAS, FORMAT, SCHEMA_VERSION, SHARE_LIMITS, schemaUrl } from '../schemas/envelope';
import type { Exercise, Program } from '../schemas/library';
import { z } from '../schemas/zod';
import { shareFileName } from './filenames';

export interface ExportOptions {
  appVersion: string;
  now: number;
  /** Only when the user opts in for this export. */
  nickname?: string | undefined;
}

export interface ShareExport {
  fileName: string;
  /** Pretty-printed JSON, readable and hand-editable (docs/JSON_FORMAT.md §6). */
  text: string;
}

export class ExportError extends Error {
  override readonly name = 'ExportError';
}

/** Shared items carry only shared fields: local metadata and deletion marks stay home. */
function exportedExercise(exercise: Exercise): Exercise {
  const { deletedAt: _deletedAt, ...rest } = exercise as Exercise & Record<string, unknown>;
  const { origin: _o, userModified: _u, importedAt: _i, ...shared } = rest;
  return shared as Exercise;
}

function exportedProgram(program: Program): Program {
  const { deletedAt: _deletedAt, ...rest } = program as Program & Record<string, unknown>;
  const { origin: _o, userModified: _u, importedAt: _i, ...shared } = rest;
  return shared as Program;
}

function header(type: 'exercise' | 'exercises' | 'program' | 'programs', options: ExportOptions) {
  return {
    $schema: schemaUrl(type),
    format: FORMAT,
    schemaVersion: SCHEMA_VERSION,
    type,
    exportedAt: options.now,
    appVersion: options.appVersion,
    author: options.nickname ? { nickname: options.nickname } : {},
  };
}

function serialize(type: keyof typeof FILE_SCHEMAS, value: unknown): string {
  // Encoding through the schema turns instants into ISO strings and re-checks every rule.
  const encoded = z.encode(FILE_SCHEMAS[type] as z.ZodType, value);
  return `${JSON.stringify(encoded, null, 2)}\n`;
}

export function exportExercises(exercises: readonly Exercise[], options: ExportOptions): ShareExport {
  if (exercises.length === 0 || exercises.length > SHARE_LIMITS.exercises) {
    throw new ExportError(`Expected 1 to ${SHARE_LIMITS.exercises} exercises`);
  }
  const items = exercises.map(exportedExercise);
  const [first] = items;
  if (items.length === 1 && first) {
    return {
      fileName: shareFileName('exercise', first.name),
      text: serialize('exercise', { ...header('exercise', options), data: { exercise: first } }),
    };
  }
  return {
    fileName: shareFileName('exercises', ''),
    text: serialize('exercises', { ...header('exercises', options), data: { exercises: items } }),
  };
}

/**
 * Programs are shared self-contained: every exercise their steps use is included, built-in ones
 * too, so the file works on any install (docs/JSON_FORMAT.md §2).
 */
export function exportPrograms(
  programs: readonly Program[],
  library: ReadonlyMap<string, Exercise>,
  options: ExportOptions,
): ShareExport {
  if (programs.length === 0 || programs.length > SHARE_LIMITS.programs) {
    throw new ExportError(`Expected 1 to ${SHARE_LIMITS.programs} programs`);
  }
  const exercises = new Map<string, Exercise>();
  for (const program of programs) {
    for (const step of program.steps) {
      const exercise = library.get(step.exerciseId);
      if (!exercise) {
        throw new ExportError(`Program ${program.id} uses a missing exercise`);
      }
      exercises.set(exercise.id, exportedExercise(exercise));
    }
  }
  const items = programs.map(exportedProgram);
  const [first] = items;
  if (items.length === 1 && first) {
    return {
      fileName: shareFileName('program', first.name),
      text: serialize('program', {
        ...header('program', options),
        data: { program: first, exercises: [...exercises.values()] },
      }),
    };
  }
  return {
    fileName: shareFileName('programs', ''),
    text: serialize('programs', {
      ...header('programs', options),
      data: { programs: items, exercises: [...exercises.values()] },
    }),
  };
}
