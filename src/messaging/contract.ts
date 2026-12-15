import type { Diagnosis } from '@/core/durability/consistency';
import { SHARE_MAX_BYTES } from '@/core/exchange/limits';
import { ExerciseDraftSchema, ProgramDraftSchema } from '@/core/library/save';
import { UuidSchema } from '@/core/schemas/primitives';
import { SETTINGS_SECTIONS } from '@/core/schemas/settings';
import { z } from '@/core/schemas/zod';

/**
 * The typed command API between pages and the background, the single writer
 * (docs/ARCHITECTURE.md §7). Payloads are validated on arrival; results are plain data.
 */

const EmptyPayload = z.object({}).strict();

/** Partial sections; the merged settings are validated as a whole by the write. */
const SettingsPatchPayload = z.partialRecord(z.enum(SETTINGS_SECTIONS), z.record(z.string(), z.unknown()));

export const COMMAND_PAYLOADS = {
  /** Wait until the background is ready and report the startup diagnosis. Read-only. */
  'app.status': EmptyPayload,
  'settings.update': SettingsPatchPayload,
  'recovery.restoreFromMirror': EmptyPayload,
  'recovery.dismissNotice': EmptyPayload,
  /**
   * Delete the database and set it up again. The background then restores the essentials from
   * the mirror when one exists. Allowed in safe mode; pages ask for a double confirmation first.
   */
  'recovery.resetDatabase': z.object({ confirm: z.literal(true) }).strict(),
  /** Create (no id) or update an exercise. Texts are already placed in the right language. */
  'exercise.save': z.object({ id: UuidSchema.optional(), exercise: ExerciseDraftSchema }).strict(),
  'exercise.delete': z.object({ id: UuidSchema }).strict(),
  'program.save': z.object({ id: UuidSchema.optional(), program: ProgramDraftSchema }).strict(),
  'program.delete': z.object({ id: UuidSchema }).strict(),
  /** Add a program to the reminder rotation, or remove it (at least one, at most ten). */
  'program.setActive': z.object({ id: UuidSchema, active: z.boolean() }).strict(),
  /**
   * Import a share file. The background parses and plans it again: the page's preview is never
   * trusted. `choices` maps item keys (`exercise:<id>`) to actions.
   */
  'exchange.import': z
    .object({
      text: z.string().max(SHARE_MAX_BYTES),
      choices: z.record(z.string().max(80), z.enum(['add', 'skip', 'replace', 'keep-both', 'restore'])),
    })
    .strict(),
} as const;

export type CommandName = keyof typeof COMMAND_PAYLOADS;
export type CommandPayload<C extends CommandName> = z.input<(typeof COMMAND_PAYLOADS)[C]>;

export interface AppStatus {
  diagnosis: Diagnosis;
  /** The database cannot be used: reminders run from the mirrored settings, nothing is written. */
  safeMode: boolean;
  mirrorAvailable: boolean;
}

export interface CommandResults {
  'app.status': AppStatus;
  'settings.update': { writeSeq: number };
  'recovery.restoreFromMirror': { writeSeq: number; badgesRestored: number };
  'recovery.dismissNotice': { writeSeq: number };
  'recovery.resetDatabase': AppStatus;
  'exercise.save': { id: string; writeSeq: number };
  'exercise.delete': { writeSeq: number };
  'program.save': { id: string; writeSeq: number };
  'program.delete': { writeSeq: number };
  'program.setActive': { activeIds: string[]; writeSeq: number };
  'exchange.import': {
    writeSeq: number;
    counts: Record<'added' | 'updated' | 'restored' | 'copied' | 'skipped', number>;
  };
}

export const COMMAND_ERROR_CODES = ['invalid', 'unknown-command', 'safe-mode', 'unavailable', 'internal'] as const;
export type CommandErrorCode = (typeof COMMAND_ERROR_CODES)[number];

export interface CommandError {
  code: CommandErrorCode;
  /** Translation key under `errors.` for the message shown to the user. */
  messageKey: string;
  details?: string;
}

export type CommandResponse<C extends CommandName> =
  { ok: true; result: CommandResults[C] } | { ok: false; error: CommandError };

export const CommandRequestSchema = z.object({
  kind: z.literal('deskercise/command'),
  cmd: z.enum(Object.keys(COMMAND_PAYLOADS) as [CommandName, ...CommandName[]]),
  opId: z.uuid(),
  payload: z.unknown(),
});
export type CommandRequest = z.infer<typeof CommandRequestSchema>;
