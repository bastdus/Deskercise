import { instantToIso, isoToInstant } from '../time/instant';
import { z } from './zod';

/** UUID (the app generates v7, which sorts by creation time; any RFC 9562 version is accepted). */
export const UuidSchema = z.uuid();

/** Epoch milliseconds, as stored in the database. */
export const InstantSchema = z.int().nonnegative().max(8_640_000_000_000_000);

/** An instant written as an ISO 8601 UTC string in files, decoded to epoch milliseconds. */
export const InstantCodec = z.codec(z.iso.datetime(), InstantSchema, {
  decode: isoToInstant,
  encode: instantToIso,
});

/**
 * Entity schemas are built twice from one definition: with `InstantSchema` for the database
 * and in-memory values, and with `InstantCodec` for exchange files.
 */
export type InstantKind = typeof InstantSchema | typeof InstantCodec;

/** A calendar date in the user's time zone: `YYYY-MM-DD`. */
export const LocalDateSchema = z.iso.date();

/** A wall-clock time: `HH:mm`. */
export const TimeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** An IANA time zone name such as `Europe/Paris` (checked by shape; Intl resolves it at runtime). */
export const TimeZoneSchema = z
  .string()
  .max(64)
  .regex(/^[A-Za-z][A-Za-z0-9_+\-/]*$/);

/** A language tag such as `fr` or `pt-BR`. */
export const LocaleSchema = z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/);

/** A kebab-case tag such as `squat` or `upper-body`. */
export const TagSchema = z
  .string()
  .max(30)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

/** A kebab-case identifier for built-in definitions: badges, quests, cosmetics, events, milestones. */
export const ContentIdSchema = z
  .string()
  .max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const SemverSchema = z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/);

/** A host name such as `mastodon.social` (no scheme, no path). */
export const HostnameSchema = z
  .string()
  .max(253)
  .regex(/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i);

/** A non-negative counter. */
export const CountSchema = z.int().nonnegative();

export const BODY_ZONES = [
  'neck',
  'shoulders',
  'upper-back',
  'lower-back',
  'chest',
  'arms',
  'wrists-hands',
  'core',
  'hips',
  'legs',
  'ankles-feet',
  'eyes',
  'full-body',
] as const;
export const BodyZoneSchema = z.enum(BODY_ZONES);
export type BodyZone = z.infer<typeof BodyZoneSchema>;

/** 1 = easy, 2 = medium, 3 = hard. */
export const DifficultySchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type Difficulty = z.infer<typeof DifficultySchema>;

/** Office furniture an exercise uses. An empty list means no equipment at all. */
export const EQUIPMENT = ['chair', 'desk', 'wall'] as const;
export const EquipmentSchema = z.enum(EQUIPMENT);
export type Equipment = z.infer<typeof EquipmentSchema>;

export const POSITIONS = ['seated', 'standing', 'either'] as const;
export const PositionSchema = z.enum(POSITIONS);
export type Position = z.infer<typeof PositionSchema>;

/** Colour tokens for programs (a UI token, never an image). */
export const ACCENTS = ['green', 'blue', 'violet', 'amber', 'rose', 'slate'] as const;
export const AccentSchema = z.enum(ACCENTS);
export type Accent = z.infer<typeof AccentSchema>;

/** How an exercise is measured: a duration, or a number of repetitions. */
export const MeasureSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('duration'),
    seconds: z.int().min(5).max(600),
  }),
  z.object({
    kind: z.literal('reps'),
    reps: z.int().min(1).max(100),
    secondsPerRep: z.int().min(1).max(20).default(3),
  }),
]);
export type Measure = z.infer<typeof MeasureSchema>;

/** Arrays used as sets (tags, zones…) must not repeat values. */
export function hasNoDuplicates(values: readonly unknown[]): boolean {
  return new Set(values).size === values.length;
}

/** A list used as a set: no duplicates, at most `max` items, empty by default. */
export function setOf<T extends z.ZodType>(item: T, max: number) {
  return z.array(item).max(max).refine(hasNoDuplicates, { error: 'list.duplicates' }).default([]);
}
