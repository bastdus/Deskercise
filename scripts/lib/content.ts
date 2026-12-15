/**
 * Checks for the built-in content in data/ (used by scripts/validate-data.ts, and tested).
 * Beyond schema validation: unknown fields, unique ids, file names, program references, and
 * complete translations in every supported language.
 */
import { slugify } from '../../src/core/exchange/filenames';
import { findUnknownFields } from '../../src/core/exchange/unknown-fields';
import { BuiltinProgramFileSchema } from '../../src/core/schemas/content';
import { ExerciseFileSchema } from '../../src/core/schemas/envelope';
import type { Exercise, Program, Translation } from '../../src/core/schemas/library';
import { GamificationRulesSchema, LevelTitlesSchema, SchedulerRulesSchema } from '../../src/core/schemas/rules';
import type { z } from '../../src/core/schemas/zod';

export interface ContentFile {
  /** Path relative to the repository root, with forward slashes. */
  path: string;
  json: unknown;
}

export interface ContentProblem {
  path: string;
  message: string;
}

export interface ContentReport {
  problems: ContentProblem[];
  exercises: Exercise[];
  programs: Program[];
}

const SINGLE_FILES: Record<string, z.ZodType> = {
  'data/levels.json': LevelTitlesSchema,
  'data/rules/gamification.json': GamificationRulesSchema,
  'data/rules/scheduler.json': SchedulerRulesSchema,
};

function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
}

/** Parse strictly: schema errors and stripped (unknown) fields are both problems. */
function parseStrict<T extends z.ZodType>(
  schema: T,
  file: ContentFile,
  problems: ContentProblem[],
): z.output<T> | null {
  const result = schema.safeParse(file.json);
  if (!result.success) {
    problems.push(...formatIssues(result.error).map((message) => ({ path: file.path, message })));
    return null;
  }
  for (const field of findUnknownFields(file.json, result.data)) {
    problems.push({ path: file.path, message: `unknown field "${field}"` });
  }
  return result.data;
}

function checkTranslations(
  path: string,
  item: { translations?: Record<string, Translation> | undefined } & Partial<Record<keyof Translation, string>>,
  fields: readonly (keyof Translation)[],
  languages: readonly string[],
  problems: ContentProblem[],
): void {
  const translations = item.translations ?? {};
  for (const locale of Object.keys(translations)) {
    if (!languages.includes(locale) || locale === 'en') {
      problems.push({ path, message: `translation "${locale}" is not a supported language other than English` });
    }
  }
  for (const language of languages) {
    if (language === 'en') {
      continue;
    }
    for (const field of fields) {
      if (item[field] !== undefined && translations[language]?.[field] === undefined) {
        problems.push({ path, message: `missing ${language} translation of "${field}"` });
      }
    }
  }
}

function checkFileName(path: string, name: string, problems: ContentProblem[]): void {
  const expected = `${slugify(name)}.json`;
  if (!path.endsWith(`/${expected}`)) {
    problems.push({ path, message: `file name should be ${expected} (slug of the English name)` });
  }
}

export function validateContent(files: readonly ContentFile[], languages: readonly string[]): ContentReport {
  const problems: ContentProblem[] = [];
  const exercises: Exercise[] = [];
  const programs: (Program & { path: string })[] = [];
  const idOwners = new Map<string, string>();
  const claimId = (id: string, path: string) => {
    const owner = idOwners.get(id);
    if (owner) {
      problems.push({ path, message: `id ${id} is already used by ${owner}` });
    }
    idOwners.set(id, path);
  };

  for (const file of files) {
    const single = SINGLE_FILES[file.path];
    if (single) {
      const parsed = parseStrict(single, file, problems);
      if (parsed && file.path === 'data/levels.json') {
        for (const entry of (parsed as z.output<typeof LevelTitlesSchema>).titles) {
          for (const language of languages) {
            if (!entry.title[language]) {
              problems.push({ path: file.path, message: `level ${entry.level}: missing ${language} title` });
            }
          }
        }
      }
    } else if (/^data\/exercises\/[^/]+\.json$/.test(file.path)) {
      const exercise = parseStrict(ExerciseFileSchema, file, problems)?.data.exercise;
      if (exercise) {
        exercises.push(exercise);
        claimId(exercise.id, file.path);
        checkFileName(file.path, exercise.name, problems);
        checkTranslations(file.path, exercise, ['name', 'instructions', 'safetyNote'], languages, problems);
        if (exercise.deletedAt !== undefined || exercise.createdAt > exercise.updatedAt) {
          problems.push({ path: file.path, message: 'built-in content cannot be deleted or updated before creation' });
        }
      }
    } else if (/^data\/programs\/[^/]+\.json$/.test(file.path)) {
      const program = parseStrict(BuiltinProgramFileSchema, file, problems)?.data.program;
      if (program) {
        programs.push({ ...program, path: file.path });
        claimId(program.id, file.path);
        checkFileName(file.path, program.name, problems);
        checkTranslations(file.path, program, ['name', 'description'], languages, problems);
        if (program.deletedAt !== undefined || program.createdAt > program.updatedAt) {
          problems.push({ path: file.path, message: 'built-in content cannot be deleted or updated before creation' });
        }
      }
    } else {
      problems.push({ path: file.path, message: 'unexpected file in data/' });
    }
  }

  const exerciseIds = new Set(exercises.map((exercise) => exercise.id));
  for (const { path, steps } of programs) {
    steps.forEach((step, index) => {
      if (!exerciseIds.has(step.exerciseId)) {
        problems.push({ path, message: `step ${index + 1} uses ${step.exerciseId}, which is not a built-in exercise` });
      }
    });
  }
  for (const path of Object.keys(SINGLE_FILES)) {
    if (!files.some((file) => file.path === path)) {
      problems.push({ path, message: 'required file is missing' });
    }
  }

  return { problems, exercises, programs: programs.map(({ path: _path, ...program }) => program) };
}
