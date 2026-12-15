import {
  BodyZoneSchema,
  CountSchema,
  InstantCodec,
  type InstantKind,
  InstantSchema,
  LocalDateSchema,
  TagSchema,
  UuidSchema,
} from './primitives';
import { z } from './zod';

export const ZoneStatSchema = z.object({ count: CountSchema, seconds: CountSchema });

export const ExerciseStatSchema = z.object({
  count: CountSchema,
  reps: CountSchema,
  seconds: CountSchema,
  bestRepsInSession: CountSchema,
});

export const TagStatSchema = z.object({ count: CountSchema, reps: CountSchema });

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
    quickReflexes: CountSchema,
    maxCombo: CountSchema,
    discreetBreaks: CountSchema,
    firstStartMinute: z.int().min(0).max(1439).optional(),
    lastStartMinute: z.int().min(0).max(1439).optional(),
    byZone: z.partialRecord(BodyZoneSchema, ZoneStatSchema),
    byExercise: z.record(UuidSchema, ExerciseStatSchema),
    byProgram: z.record(UuidSchema, CountSchema),
    byTag: z.record(TagSchema, TagStatSchema),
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
