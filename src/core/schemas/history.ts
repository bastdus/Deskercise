import {
  BodyZoneSchema,
  ContentIdSchema,
  CountSchema,
  InstantCodec,
  type InstantKind,
  InstantSchema,
  LocalDateSchema,
  MeasureSchema,
  TagSchema,
  TimeZoneSchema,
  UuidSchema,
} from './primitives';
import { z } from './zod';

export const SESSION_TRIGGERS = ['reminder', 'manual', 'quest'] as const;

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
  completion: CountSchema,
  reflex: CountSchema,
  combo: CountSchema,
  paceFactor: z.number().min(0).max(1),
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
    comboIndex: CountSchema.optional(),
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
  /** Snapshots taken at completion time, so stats survive edits and deletions. */
  zone: BodyZoneSchema,
  tags: z.array(TagSchema).max(10),
  discreet: z.boolean(),
});
export type ExerciseLog = z.infer<typeof ExerciseLogSchema>;

export const XP_EVENT_KINDS = ['goal', 'perfect-day', 'streak', 'quest', 'badge', 'challenge', 'event'] as const;

function xpEventSchema<I extends InstantKind>(instant: I) {
  return z.object({
    /** Keyed by the fact, not the device: `goal:2026-12-15`, `badge:streak-7`… so it counts once. */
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

function achievementUnlockSchema<I extends InstantKind>(instant: I) {
  return z.object({
    /** Badge id. */
    id: ContentIdSchema,
    unlockedAt: instant,
    localDate: LocalDateSchema,
    deviceId: UuidSchema,
  });
}

export const AchievementUnlockSchema = achievementUnlockSchema(InstantSchema);
export const AchievementUnlockWire = achievementUnlockSchema(InstantCodec);
export type AchievementUnlock = z.output<typeof AchievementUnlockSchema>;

/** Known milestones. Stored ids stay open strings so backups from newer versions still import. */
export const MILESTONES = [
  'first-share',
  'first-export',
  'first-import',
  'first-backup',
  'program-shared',
  'friend-program-imported',
  'auto-backup-enabled',
] as const;
export type MilestoneId = (typeof MILESTONES)[number];

function milestoneSchema<I extends InstantKind>(instant: I) {
  return z.object({ id: ContentIdSchema, at: instant });
}

export const MilestoneSchema = milestoneSchema(InstantSchema);
export const MilestoneWire = milestoneSchema(InstantCodec);
export type Milestone = z.output<typeof MilestoneSchema>;

export const QUEST_KINDS = ['daily', 'weekly', 'challenge', 'event'] as const;

function questInstanceSchema<I extends InstantKind>(instant: I) {
  return z.object({
    /** `daily:<defId>:2026-12-15` · `weekly:<defId>:2026-W51` · `challenge:<uuid>` · `event:<eventId>:<defId>` */
    id: z
      .string()
      .max(160)
      .regex(/^[a-z]+:[A-Za-z0-9:._-]+$/),
    kind: z.enum(QUEST_KINDS),
    defId: z.string().max(60),
    from: LocalDateSchema,
    to: LocalDateSchema,
    target: z.int().min(1).max(100_000),
    progress: CountSchema,
    status: z.enum(['active', 'completed', 'expired']),
    completedAt: instant.optional(),
    rewardXp: z.int().min(0).max(1000),
  });
}

export const QuestInstanceSchema = questInstanceSchema(InstantSchema);
export const QuestInstanceWire = questInstanceSchema(InstantCodec);
export type QuestInstance = z.output<typeof QuestInstanceSchema>;
