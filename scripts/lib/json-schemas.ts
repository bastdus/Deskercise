/**
 * Builds the public JSON Schemas (draft 2020-12) of the exchange format from the Zod schemas.
 * Used by scripts/gen-schemas.ts and tested. See docs/JSON_FORMAT.md §10.
 */

import {
  DeskerciseFileSchema,
  FILE_SCHEMAS,
  type FileType,
  SCHEMA_VERSION,
  schemaUrl,
} from '../../src/core/schemas/envelope';
import {
  AchievementUnlockWire,
  ExerciseLogSchema,
  MilestoneWire,
  QuestInstanceWire,
  SessionWire,
  XpEventWire,
} from '../../src/core/schemas/history';
import {
  ChallengeGoalSchema,
  ChallengeWire,
  ExerciseWire,
  ProgramStepSchema,
  ProgramWire,
  TimeOffWire,
  TranslationSchema,
} from '../../src/core/schemas/library';
import { MeasureSchema } from '../../src/core/schemas/primitives';
import { SettingsWire } from '../../src/core/schemas/settings';
import { DailySummaryWire } from '../../src/core/schemas/summary';
import { z } from '../../src/core/schemas/zod';

type JsonSchema = Record<string, unknown>;

/** Named definitions, so shared shapes appear once under `$defs` instead of being repeated. */
function definitions() {
  const registry = z.registry<{ id: string; description?: string }>();
  const named: [z.ZodType, string, string][] = [
    [ExerciseWire, 'Exercise', 'An exercise. Text only: no images, audio or video.'],
    [ProgramWire, 'Program', 'An ordered list of exercises.'],
    [ProgramStepSchema, 'ProgramStep', 'One step of a program, with an optional measure override.'],
    [MeasureSchema, 'Measure', 'A duration in seconds, or a number of repetitions.'],
    [TranslationSchema, 'Translation', 'Translated texts; missing fields fall back to the main text.'],
    [ChallengeWire, 'Challenge', 'A program plus a goal. The XP reward is computed by the app.'],
    [ChallengeGoalSchema, 'ChallengeGoal', 'What a challenge asks for.'],
    [TimeOffWire, 'TimeOff', 'Vacation, holiday, sick day or rest day.'],
    [SettingsWire, 'Settings', 'All settings, one section per topic, each with its own updatedAt.'],
    [SessionWire, 'Session', 'One break or reminder outcome.'],
    [ExerciseLogSchema, 'ExerciseLog', 'One exercise done or skipped during a break.'],
    [DailySummaryWire, 'DailySummary', 'Totals of one day on one device.'],
    [XpEventWire, 'XpEvent', 'A bonus, keyed by the fact it rewards.'],
    [AchievementUnlockWire, 'AchievementUnlock', 'A badge unlock.'],
    [MilestoneWire, 'Milestone', 'A one-time milestone such as the first share.'],
    [QuestInstanceWire, 'QuestInstance', 'A daily, weekly, challenge or event quest.'],
  ];
  for (const [schema, id, description] of named) {
    registry.add(schema, { id, description });
  }
  return registry;
}

/** Published schemas are strict: unknown properties are errors for tools that generate files. */
function strictObjects(ctx: { jsonSchema: JsonSchema }): void {
  const schema = ctx.jsonSchema;
  if (schema.type === 'object' && schema.properties && schema.additionalProperties === undefined) {
    schema.additionalProperties = false;
  }
}

const TITLES: Record<FileType | 'deskercise', string> = {
  deskercise: 'Any Deskercise file',
  exercise: 'Deskercise exercise',
  exercises: 'Deskercise exercises',
  program: 'Deskercise program',
  programs: 'Deskercise programs',
  challenge: 'Deskercise challenge',
  backup: 'Deskercise backup',
};

function toJsonSchema(name: FileType | 'deskercise', schema: z.ZodType): JsonSchema {
  const generated = z.toJSONSchema(schema, {
    target: 'draft-2020-12',
    io: 'input',
    metadata: definitions(),
    override: strictObjects,
    unrepresentable: 'throw',
  }) as JsonSchema;
  const { $schema, ...rest } = generated;
  return {
    $schema,
    $id: schemaUrl(name),
    title: TITLES[name],
    description: `Deskercise exchange format v${SCHEMA_VERSION}. Specification: https://github.com/bastdus/Deskercise/blob/main/docs/JSON_FORMAT.md`,
    ...rest,
  };
}

/** File name → JSON Schema, for every published schema. */
export function buildJsonSchemas(): Map<string, JsonSchema> {
  const schemas = new Map<string, JsonSchema>();
  schemas.set('deskercise.schema.json', toJsonSchema('deskercise', DeskerciseFileSchema));
  for (const [type, schema] of Object.entries(FILE_SCHEMAS) as [FileType, z.ZodType][]) {
    schemas.set(`${type}.schema.json`, toJsonSchema(type, schema));
  }
  return schemas;
}

/** Stable, formatter-friendly output. */
export function serializeJsonSchema(schema: JsonSchema): string {
  return `${JSON.stringify(schema, null, 2)}\n`;
}
