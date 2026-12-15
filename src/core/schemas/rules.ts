import { LocaleSchema, TimeOfDaySchema } from './primitives';
import { plainText } from './text';
import { z } from './zod';

const Positive = z.int().positive();
const Xp = z.int().min(0).max(1000);

/** Every tunable number of the gamification (`data/rules/gamification.json`, docs/GAMIFICATION.md). */
export const GamificationRulesSchema = z.object({
  version: z.literal(1),
  xp: z.object({
    perMinute: Positive,
    difficulty: z.object({ '1': z.number().positive(), '2': z.number().positive(), '3': z.number().positive() }),
    minPerExercise: Xp,
    maxPerExercise: Xp,
    completionBonus: Xp,
    /** Share of steps done for a partial break to count. */
    countedThreshold: z.number().min(0).max(1),
    pace: z.object({ minGapMinutes: Positive, factor: z.number().min(0).max(1) }),
    maxXpBreaksPerDay: Positive,
  }),
  bonuses: z.object({
    quickReflex: z.object({ withinSeconds: Positive, xp: Xp, afterSnooze: z.boolean() }),
    combo: z.object({ xpPerStep: Xp, maxSteps: Positive }),
    dailyGoal: Xp,
    perfectDay: Xp,
  }),
  levels: z.object({
    base: Positive,
    exponent: z.number().min(1).max(4),
    max: Positive,
    starEveryXp: Positive,
  }),
  streak: z.object({
    minCountedBreaks: Positive,
    freezeEvery: Positive,
    maxFreezes: z.int().min(0).max(10),
    retroTimeOffDays: z.int().min(0).max(60),
  }),
  quests: z.object({
    dailyCount: z.int().min(0).max(10),
    weeklyCount: z.int().min(0).max(10),
    dailyXp: Xp,
    weeklyXp: Xp,
    rerollsPerDay: z.int().min(0).max(10),
  }),
  challenges: z.object({ xpPerUnit: Xp, maxXp: Xp }),
  badgeXp: z.object({
    common: Xp,
    uncommon: Xp,
    rare: Xp,
    epic: Xp,
    legendary: Xp,
  }),
  dayPredicates: z.object({
    'early-bird': z.object({ startBefore: TimeOfDaySchema }),
    'afternoon-hero': z.object({ startBetween: z.tuple([TimeOfDaySchema, TimeOfDaySchema]) }),
    'night-owl': z.object({ startAfter: TimeOfDaySchema }),
  }),
  mascot: z.object({ sleepyAfterInactiveWorkdays: Positive }),
});
export type GamificationRules = z.infer<typeof GamificationRulesSchema>;

/** Tunable numbers of the reminder engine (`data/rules/scheduler.json`). */
export const SchedulerRulesSchema = z.object({
  version: z.literal(1),
  alarms: z.object({
    /** Day rollover, re-arming the reminder, toolbar badge refresh. */
    tickMinutes: z.int().min(1).max(60),
    maintenanceHours: z.int().min(1).max(24),
    maintenanceDelayMinutes: z.int().min(1).max(60),
  }),
  /** "Discreet for a while" duration. */
  discreetForMinutes: z.int().min(15).max(480),
  /** A break that started but was neither finished nor closed is abandoned after this delay. */
  abandonAfterMinutes: z.int().min(5).max(240),
});
export type SchedulerRules = z.infer<typeof SchedulerRulesSchema>;

/** A title per level threshold, translated (`data/levels.json`). */
export const LevelTitlesSchema = z.object({
  version: z.literal(1),
  titles: z
    .array(
      z.object({
        level: z.int().min(1).max(100),
        title: z
          .record(LocaleSchema, plainText(40))
          .refine((title) => 'en' in title, { error: 'title.englishRequired' }),
      }),
    )
    .min(1)
    .refine((titles) => titles.every((entry, index) => index === 0 || entry.level > (titles[index - 1]?.level ?? 0)), {
      error: 'levels.notAscending',
    })
    .refine((titles) => titles[0]?.level === 1, { error: 'levels.mustStartAtOne' }),
});
export type LevelTitles = z.infer<typeof LevelTitlesSchema>;
