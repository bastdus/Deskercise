import { CountSchema, InstantCodec, type InstantKind, InstantSchema, LocalDateSchema, UuidSchema } from './primitives';
import { z } from './zod';

/**
 * Detail fields of summaries written before D78. Nothing reads them: backups leave them out and
 * validation drops them.
 */
export const LEGACY_SUMMARY_FIELDS = [
  'discreetBreaks',
  'firstStartMinute',
  'lastStartMinute',
  'byZone',
  'byExercise',
  'byProgram',
  'byTag',
] as const;

/**
 * One row per `(localDate, deviceId)`: the durable, merge-safe aggregate. Built at each write,
 * recomputable from detailed rows while they exist, authoritative once they are rolled up.
 */
function dailySummarySchema<I extends InstantKind>(instant: I) {
  return z.object({
    localDate: LocalDateSchema,
    deviceId: UuidSchema,
    reminders: CountSchema,
    completed: CountSchema,
    partial: CountSchema,
    skipped: CountSchema,
    missed: CountSchema,
    manual: CountSchema,
    /** Breaks that count for the goal and the streak. */
    counted: CountSchema,
    exercisesDone: CountSchema,
    activeSeconds: CountSchema,
    /** XP earned in sessions. Bonuses live in fact-keyed XP events. */
    sessionXp: CountSchema,
    goalSnapshot: z.int().min(1).max(16),
    workdaySnapshot: z.boolean(),
    detail: z.enum(['live', 'rolled-up']),
    revision: CountSchema,
    updatedAt: instant,
  });
}

export const DailySummarySchema = dailySummarySchema(InstantSchema);
export const DailySummaryWire = dailySummarySchema(InstantCodec);
export type DailySummary = z.output<typeof DailySummarySchema>;

/** Per-device progress restored from the mirror or sync when the detailed history is missing. */
export const CarryOverSchema = z.object({
  xp: CountSchema,
  breaks: CountSchema,
  activeSeconds: CountSchema,
});
export type CarryOver = z.infer<typeof CarryOverSchema>;
