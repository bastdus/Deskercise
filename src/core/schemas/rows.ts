import { SETTINGS_ROW_ID } from './keys';
import { ExerciseSchema, ProgramSchema } from './library';
import { InstantSchema } from './primitives';
import { SettingsSchema } from './settings';
import { z } from './zod';

/** Where a library item comes from. Local only: never exported. */
export const ORIGINS = ['builtin', 'user', 'imported'] as const;
export type Origin = (typeof ORIGINS)[number];

const localMeta = {
  origin: z.enum(ORIGINS),
  /** A built-in the user edited or deleted: app releases no longer update it. */
  userModified: z.boolean(),
  importedAt: InstantSchema.optional(),
};

export const ExerciseRowSchema = ExerciseSchema.extend(localMeta);
export type ExerciseRow = z.output<typeof ExerciseRowSchema>;

export const ProgramRowSchema = ProgramSchema.extend(localMeta);
export type ProgramRow = z.output<typeof ProgramRowSchema>;

export const SettingsRowSchema = SettingsSchema.extend({ id: z.literal(SETTINGS_ROW_ID) });
export type SettingsRow = z.output<typeof SettingsRowSchema>;
