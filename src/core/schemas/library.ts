import {
  AccentSchema,
  BodyZoneSchema,
  hasNoDuplicates,
  InstantCodec,
  type InstantKind,
  InstantSchema,
  LocalDateSchema,
  LocaleSchema,
  MeasureSchema,
  UuidSchema,
} from './primitives';
import { plainText } from './text';
import {
  MAX_PROGRAM_STEPS,
  MAX_TRANSLATIONS,
  MAX_ZONES,
  REST_SECONDS,
  TEXT_LIMITS,
  TIME_OFF_KINDS,
} from './vocabulary';
import { z } from './zod';

export { MAX_PROGRAM_STEPS, MAX_TRANSLATIONS, TEXT_LIMITS };

/** Translated texts of an exercise or a program. Missing fields fall back to the main text. */
export const TranslationSchema = z.object({
  name: plainText(TEXT_LIMITS.name).optional(),
  instructions: plainText(TEXT_LIMITS.instructions, { multiline: true }).optional(),
});
export type Translation = z.infer<typeof TranslationSchema>;

export const TranslationsSchema = z
  .record(LocaleSchema, TranslationSchema)
  .refine((translations) => Object.keys(translations).length <= MAX_TRANSLATIONS, {
    error: 'translations.tooMany',
  })
  .meta({ maxProperties: MAX_TRANSLATIONS });

function exerciseSchema<I extends InstantKind>(instant: I) {
  return z.object({
    id: UuidSchema,
    createdAt: instant,
    updatedAt: instant,
    deletedAt: instant.optional(),
    name: plainText(TEXT_LIMITS.name),
    /** Step-by-step text; line breaks separate the steps. */
    instructions: plainText(TEXT_LIMITS.instructions, { multiline: true }),
    measure: MeasureSchema,
    /** The body zones it works, the main one first (D72). */
    zones: z.array(BodyZoneSchema).min(1).max(MAX_ZONES).refine(hasNoDuplicates, { error: 'list.duplicates' }),
    /** Doable in an open-plan office without standing out. */
    discreet: z.boolean(),
    translations: TranslationsSchema.optional(),
  });
}

export const ExerciseSchema = exerciseSchema(InstantSchema);
export const ExerciseWire = exerciseSchema(InstantCodec);
export type Exercise = z.output<typeof ExerciseSchema>;

export const ProgramStepSchema = z.object({
  exerciseId: UuidSchema,
  /** Overrides the exercise's own measure for this program. */
  measure: MeasureSchema.optional(),
});
export type ProgramStep = z.infer<typeof ProgramStepSchema>;

function programSchema<I extends InstantKind>(instant: I) {
  return z.object({
    id: UuidSchema,
    createdAt: instant,
    updatedAt: instant,
    deletedAt: instant.optional(),
    name: plainText(TEXT_LIMITS.name),
    steps: z.array(ProgramStepSchema).min(1).max(MAX_PROGRAM_STEPS),
    restSeconds: z.int().min(REST_SECONDS.min).max(REST_SECONDS.max).default(5),
    accent: AccentSchema.default('green'),
    translations: TranslationsSchema.optional(),
  });
}

export const ProgramSchema = programSchema(InstantSchema);
export const ProgramWire = programSchema(InstantCodec);
export type Program = z.output<typeof ProgramSchema>;

export { TIME_OFF_KINDS };

function timeOffSchema<I extends InstantKind>(instant: I) {
  return z
    .object({
      id: UuidSchema,
      from: LocalDateSchema,
      to: LocalDateSchema,
      kind: z.enum(TIME_OFF_KINDS),
      note: plainText(TEXT_LIMITS.note).optional(),
      createdAt: instant,
      updatedAt: instant,
      deletedAt: instant.optional(),
    })
    .refine((timeOff) => timeOff.from <= timeOff.to, { error: 'dates.endBeforeStart', path: ['to'] });
}

export const TimeOffSchema = timeOffSchema(InstantSchema);
export const TimeOffWire = timeOffSchema(InstantCodec);
export type TimeOff = z.output<typeof TimeOffSchema>;

export const ChallengeGoalSchema = z.discriminatedUnion('kind', [
  z.object({
    /** Complete the program on `count` distinct days. */
    kind: z.literal('program-days'),
    count: z.int().min(1).max(30),
    /** Days must be consecutive workdays (weekends and time off never break the run). */
    consecutiveWorkdays: z.boolean().default(false),
  }),
  z.object({
    /** Complete the program `count` times within `withinDays` days of accepting. */
    kind: z.literal('program-sessions'),
    count: z.int().min(1).max(50),
    withinDays: z.int().min(1).max(60),
  }),
]);
export type ChallengeGoal = z.infer<typeof ChallengeGoalSchema>;

function challengeSchema<I extends InstantKind>(instant: I) {
  return z
    .object({
      id: UuidSchema,
      createdAt: instant,
      updatedAt: instant,
      deletedAt: instant.optional(),
      name: plainText(TEXT_LIMITS.name),
      description: plainText(TEXT_LIMITS.description).optional(),
      programId: UuidSchema,
      goal: ChallengeGoalSchema,
      startsOn: LocalDateSchema.optional(),
      endsOn: LocalDateSchema.optional(),
      authorNickname: plainText(TEXT_LIMITS.nickname).optional(),
    })
    .refine((challenge) => !challenge.startsOn || !challenge.endsOn || challenge.startsOn <= challenge.endsOn, {
      error: 'dates.endBeforeStart',
      path: ['endsOn'],
    });
}

export const ChallengeSchema = challengeSchema(InstantSchema);
export const ChallengeWire = challengeSchema(InstantCodec);
export type Challenge = z.output<typeof ChallengeSchema>;
