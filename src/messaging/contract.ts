import { IMPORT_BATCH_ROWS } from '@/core/backup/batches';
import type { Diagnosis } from '@/core/durability/consistency';
import { SHARE_MAX_BYTES } from '@/core/exchange/limits';
import { ExerciseDraftSchema, ProgramDraftSchema } from '@/core/library/save';
import { CarryOverMapSchema } from '@/core/schemas/aggregates';
import {
  AchievementUnlockSchema,
  ExerciseLogSchema,
  MilestoneSchema,
  QuestInstanceSchema,
  type Session,
  SessionSchema,
  XpEventSchema,
} from '@/core/schemas/history';
import {
  ChallengeSchema,
  ExerciseSchema,
  ProgramSchema,
  TEXT_LIMITS,
  TIME_OFF_KINDS,
  TimeOffSchema,
} from '@/core/schemas/library';
import { InstantSchema, LocalDateSchema, MeasureSchema, UuidSchema } from '@/core/schemas/primitives';
import { SETTINGS_SECTIONS, SettingsSchema } from '@/core/schemas/settings';
import { DailySummarySchema } from '@/core/schemas/summary';
import { plainText } from '@/core/schemas/text';
import { z } from '@/core/schemas/zod';
import type { SessionPlan } from '@/core/session/plan';

/** What a finished break earned, for the completion screen. */
export interface BreakReward {
  bonuses: { id: string; kind: 'goal' | 'perfect-day'; amount: number }[];
  xpBefore: number;
  xpAfter: number;
  countedToday: number;
  goal: number;
  /** The streak as shown today. */
  streak: number;
}

/**
 * The typed command API between pages and the background, the single writer
 * (docs/ARCHITECTURE.md §7). Payloads are validated on arrival; results are plain data.
 */

const EmptyPayload = z.object({}).strict();

const batchRows = <T extends z.ZodType>(row: T) => z.array(row).max(IMPORT_BATCH_ROWS * 2);

/**
 * One batch of a backup being merged, rows as the database stores them. The page validated the
 * file already; the background checks every row again before writing it.
 */
const ImportBatchPayload = z
  .object({
    jobId: z.string().max(80),
    rows: z
      .object({
        exercises: batchRows(ExerciseSchema),
        programs: batchRows(ProgramSchema),
        timeOff: batchRows(TimeOffSchema),
        challenges: batchRows(ChallengeSchema),
        sessions: batchRows(SessionSchema),
        exerciseLogs: batchRows(ExerciseLogSchema),
        dailySummaries: batchRows(DailySummarySchema),
        xpEvents: batchRows(XpEventSchema),
        achievements: batchRows(AchievementUnlockSchema),
        milestones: batchRows(MilestoneSchema),
        quests: batchRows(QuestInstanceSchema),
      })
      .partial()
      .strict(),
    settings: SettingsSchema.optional(),
    carryOver: CarryOverMapSchema.optional(),
  })
  .strict()
  // A batch holds whole days, so one very busy day may go a little over the usual size.
  .refine((batch) => Object.values(batch.rows).reduce((sum, rows) => sum + rows.length, 0) <= IMPORT_BATCH_ROWS * 2, {
    error: 'import.batchTooLarge',
  });

const ImportJobPayload = z.object({ jobId: z.string().max(80) }).strict();

/** Partial sections; the merged settings are validated as a whole by the write. */
const SettingsPatchPayload = z.partialRecord(z.enum(SETTINGS_SECTIONS), z.record(z.string(), z.unknown()));

const SessionEndPayload = z
  .object({
    id: UuidSchema,
    /** What happened to each step shown; steps never reached are not listed. */
    steps: z
      .array(
        z
          .object({
            index: z.int().min(0).max(29),
            exerciseId: UuidSchema,
            status: z.enum(['done', 'skipped']),
            measure: MeasureSchema,
            activeSeconds: z.int().min(0).max(3600),
          })
          .strict(),
      )
      .max(30),
    activeSeconds: z.int().min(0).max(86_400),
  })
  .strict();

export const COMMAND_PAYLOADS = {
  /** Wait until the background is ready and report the startup diagnosis. Read-only. */
  'app.status': EmptyPayload,
  'settings.update': SettingsPatchPayload,
  'recovery.restoreFromMirror': EmptyPayload,
  'recovery.dismissNotice': EmptyPayload,
  /** The welcome in the popup is finished (D68). */
  'onboarding.finish': EmptyPayload,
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
  /** Make this program the one reminders use (one at a time, D31). */
  'program.select': z.object({ id: UuidSchema }).strict(),
  /**
   * Import a share file. The background parses and plans it again: the page's preview is never
   * trusted. `choices` maps item keys (`exercise:<id>`) to actions.
   */
  /** Start the break of a reminder (`id`), or a new break now (no id). Returns the steps. */
  'session.start': z.object({ id: UuidSchema.optional() }).strict(),
  /** End a break: all steps done (`complete`), or the page was closed early (`abandon`). */
  'session.complete': SessionEndPayload,
  'session.abandon': SessionEndPayload,
  'session.skip': z.object({ id: UuidSchema }).strict(),
  'session.snooze': z.object({ id: UuidSchema }).strict(),
  /** No reminders until midnight. */
  'schedule.pauseToday': EmptyPayload,
  'schedule.resume': EmptyPayload,
  /** Breaks keep only discreet exercises for a while ("I'm in a meeting room"). */
  'schedule.discreetFor': z.object({ minutes: z.int().min(15).max(480) }).strict(),
  'timeOff.add': z
    .object({
      from: LocalDateSchema,
      to: LocalDateSchema,
      kind: z.enum(TIME_OFF_KINDS),
      note: plainText(TEXT_LIMITS.note).optional(),
    })
    .strict()
    .refine((range) => range.from <= range.to, { error: 'dates.endBeforeStart', path: ['to'] }),
  'timeOff.remove': z.object({ id: UuidSchema }).strict(),
  /** "Were you away?": mark recent missed workdays as days off; the streak is mended. */
  'streak.markAway': z.object({ dates: z.array(LocalDateSchema).min(1).max(30) }).strict(),
  /** Development and E2E builds only: show a reminder now. Refused in release builds. */
  'dev.remindNow': EmptyPayload,
  /** A share card left the page (shared, copied, saved or posted): unlocks "First share" once. */
  'share.recorded': EmptyPayload,
  /** A backup file was saved; `until` is the instant it covers up to (its `data.until`). */
  'backup.recorded': z.object({ kind: z.enum(['full', 'incremental']), until: InstantSchema }).strict(),
  /** The answer to "automatic backups are off": ask again in a week, or never. */
  'backup.reminder': z.object({ answer: z.enum(['later', 'never']) }).strict(),
  /** E2E and development builds: run an automatic backup now, due or not. */
  'dev.autoBackup': EmptyPayload,
  'import.begin': z
    .object({
      source: z.enum(['backup', 'rescue']),
      kind: z.enum(['full', 'incremental']),
      /** `replace` empties the user's data first: the page downloads a safety backup before. */
      mode: z.enum(['merge', 'replace']),
      total: z.int().min(0).max(10_000_000),
    })
    .strict()
    // Only a full backup stands for everything: changes alone would leave the rest empty.
    .refine((payload) => payload.mode === 'merge' || payload.kind === 'full', { path: ['mode'] }),
  'import.batch': ImportBatchPayload,
  'import.commit': ImportJobPayload,
  'import.cancel': ImportJobPayload,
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
  'onboarding.finish': { writeSeq: number };
  'recovery.resetDatabase': AppStatus;
  'exercise.save': { id: string; writeSeq: number };
  'exercise.delete': { writeSeq: number };
  'program.save': { id: string; writeSeq: number };
  'program.delete': { writeSeq: number };
  'program.select': { activeIds: string[]; writeSeq: number };
  'session.start': { session: Session; plan: SessionPlan };
  'session.complete': { session: Session; reward: BreakReward };
  'session.abandon': { session: Session; reward: BreakReward };
  'session.skip': { writeSeq?: number };
  'session.snooze': { until: number };
  'schedule.pauseToday': { until: number };
  'schedule.resume': Record<string, never>;
  'schedule.discreetFor': { until: number };
  'timeOff.add': { id: string; writeSeq: number };
  'timeOff.remove': { writeSeq: number };
  'streak.markAway': { writeSeq: number };
  'dev.remindNow': Record<string, never>;
  'share.recorded': { firstShare: boolean; writeSeq: number };
  'backup.recorded': { firstBackup: boolean; lastBackupAt: number; writeSeq: number };
  'backup.reminder': { writeSeq: number };
  'dev.autoBackup': { outcome: 'saved' | 'not-due' | 'away' | 'failed' | 'busy' };
  'import.begin': { jobId: string; writeSeq: number };
  'import.batch': { done: number; total: number; writeSeq: number };
  /** Items added and updated by the whole import (sessions, library, badges, bonus XP). */
  'import.commit': { added: number; updated: number; writeSeq: number };
  'import.cancel': { added: number; updated: number; writeSeq: number };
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
