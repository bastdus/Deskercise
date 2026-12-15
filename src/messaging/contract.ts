import type { Diagnosis } from '@/core/durability/consistency';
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
