/**
 * Fixed vocabularies and limits of the data model, without Zod: pages import them for forms and
 * filters without bundling the schemas. The schemas in this folder are built from them.
 */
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
export type BodyZone = (typeof BODY_ZONES)[number];

/** Colour tokens for programs (a UI token, never an image). */
export const ACCENTS = ['green', 'blue', 'violet', 'amber', 'rose', 'slate'] as const;
export type Accent = (typeof ACCENTS)[number];

export const TEXT_LIMITS = {
  name: 80,
  instructions: 1000,
  description: 500,
  nickname: 40,
  note: 80,
} as const;

export const MAX_TRANSLATIONS = 20;
export const MAX_PROGRAM_STEPS = 30;
/** Body zones an exercise works, at least one. */
export const MAX_ZONES = 4;
export const MAX_TAGS = 10;
export const MEASURE_LIMITS = {
  seconds: { min: 5, max: 600 },
  reps: { min: 1, max: 100 },
  secondsPerRep: { min: 1, max: 20 },
} as const;
export const REST_SECONDS = { min: 0, max: 60 } as const;

/** Kinds of time off: no reminders on those days, and streaks are kept (docs/GAMIFICATION.md). */
export const TIME_OFF_KINDS = ['vacation', 'holiday', 'sick', 'rest'] as const;
export type TimeOffKind = (typeof TIME_OFF_KINDS)[number];

export const SHARE_FORMATS = ['square', 'story', 'landscape'] as const;
export type ShareFormat = (typeof SHARE_FORMATS)[number];
