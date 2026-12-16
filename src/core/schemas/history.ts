import {
  CountSchema,
  InstantCodec,
  type InstantKind,
  InstantSchema,
  LocalDateSchema,
  MeasureSchema,
  TimeZoneSchema,
  UuidSchema,
} from './primitives';
import { z } from './zod';

export const SESSION_TRIGGERS = ['reminder', 'manual'] as const;

/**
 * pending ──start──► in-progress ──complete──► completed | partial
 *    │  └─snooze─► pending                     └─close/timeout─► abandoned
 *    ├──skip──► skipped
 *    └──next reminder or end of day──► missed
 */
export const SESSION_STATUSES = [
  'pending',
  'in-progress',
  'completed',
  'partial',
  'skipped',
  'missed',
  'abandoned',
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const SessionXpSchema = z.object({
  exercises: CountSchema,
  total: CountSchema,
});
export type SessionXp = z.infer<typeof SessionXpSchema>;

function sessionSchema<I extends InstantKind>(instant: I) {
  return z.object({
    /** Idempotency key for every session command. */
    id: UuidSchema,
    deviceId: UuidSchema,
    programId: UuidSchema.nullable(),
    trigger: z.enum(SESSION_TRIGGERS),
    status: z.enum(SESSION_STATUSES),
    remindedAt: instant.optional(),
    snoozeCount: CountSchema.max(100).default(0),
    startedAt: instant.optional(),
    endedAt: instant.optional(),
    localDate: LocalDateSchema,
    tz: TimeZoneSchema,
    /** Minutes after local midnight when the break started. */
    startMinute: z.int().min(0).max(1439).optional(),
    stepsTotal: CountSchema.max(30),
    stepsDone: CountSchema.max(30),
    activeSeconds: CountSchema.max(86_400),
    /** Completed, or partial with enough steps done: counts for the goal, the streak and combos. */
    counted: z.boolean(),
    xp: SessionXpSchema.nullable(),
    createdAt: instant,
    updatedAt: instant,
  });
}

export const SessionSchema = sessionSchema(InstantSchema);
export const SessionWire = sessionSchema(InstantCodec);
export type Session = z.output<typeof SessionSchema>;

/** `<sessionId>:<index>`: deterministic, so writing a log twice is harmless. */
export const ExerciseLogIdSchema = z.string().regex(/^[0-9a-fA-F-]{36}:\d{1,2}$/);

export const ExerciseLogSchema = z.object({
  id: ExerciseLogIdSchema,
  sessionId: UuidSchema,
  deviceId: UuidSchema,
  localDate: LocalDateSchema,
  exerciseId: UuidSchema,
  index: CountSchema.max(29),
  status: z.enum(['done', 'skipped']),
  measure: MeasureSchema,
  activeSeconds: CountSchema.max(3600),
  xp: CountSchema,
});
export type ExerciseLog = z.infer<typeof ExerciseLogSchema>;

/**
 * Snapshots of logs written before D78. Nothing reads them: backups leave them out and validation
 * drops them.
 */
export const LEGACY_LOG_FIELDS = ['zone', 'tags', 'discreet'] as const;

/** `perfect-day` is no longer granted (D77): older histories keep theirs, and their XP. */
export const XP_EVENT_KINDS = ['goal', 'streak', 'perfect-day'] as const;

function xpEventSchema<I extends InstantKind>(instant: I) {
  return z.object({
    /** Keyed by the fact, not the device: `goal:2026-12-15`, `streak:2026-12-15`… so it counts once. */
    id: z
      .string()
      .max(160)
      .regex(/^[a-z-]+:[A-Za-z0-9:._-]+$/),
    kind: z.enum(XP_EVENT_KINDS),
    amount: z.int().min(0).max(1000),
    localDate: LocalDateSchema,
    deviceId: UuidSchema,
    at: instant,
  });
}

export const XpEventSchema = xpEventSchema(InstantSchema);
export const XpEventWire = xpEventSchema(InstantCodec);
export type XpEvent = z.output<typeof XpEventSchema>;
