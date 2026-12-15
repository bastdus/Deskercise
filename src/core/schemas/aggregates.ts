import { addDays, type LocalDate } from '../time/local-date';
import { CountSchema, LocalDateSchema, UuidSchema } from './primitives';
import { CarryOverSchema } from './summary';
import { z } from './zod';

/** Lifetime totals of one device, kept in the `aggregates` table under `totals`. */
export const DeviceTotalsSchema = z.object({
  breaks: CountSchema,
  countedBreaks: CountSchema,
  exercises: CountSchema,
  activeSeconds: CountSchema,
  sessionXp: CountSchema,
  bonusXp: CountSchema,
});
export type DeviceTotals = z.infer<typeof DeviceTotalsSchema>;

export const TotalsSchema = z.object({ devices: z.record(UuidSchema, DeviceTotalsSchema) });
export type Totals = z.infer<typeof TotalsSchema>;

export const EMPTY_TOTALS: Totals = { devices: {} };

/** Frozen per-device progress restored from the mirror (`aggregates` key `carryOver`). */
export const CarryOverMapSchema = z.record(UuidSchema, CarryOverSchema);
export type CarryOverMap = z.infer<typeof CarryOverMapSchema>;

const streakCore = {
  /** Last local date whose outcome is final. */
  evaluatedThrough: LocalDateSchema,
  current: CountSchema,
  best: CountSchema,
  freezes: z.int().min(0).max(10),
  /** Active workdays counted toward the next freeze. */
  earnProgress: CountSchema,
  lastActiveDate: LocalDateSchema.optional(),
};

/** The streak checkpoint (`aggregates` key `streak`), advanced by the streak fold. */
export const StreakStateSchema = z.object({
  ...streakCore,
  /** Missed workdays covered by a freeze (most recent first, capped). */
  frozenDates: z.array(LocalDateSchema).max(366),
  /** Missed workdays that ended a streak (most recent first, capped). */
  resetDates: z.array(LocalDateSchema).max(60).optional(),
  /**
   * The streak as it was a couple of weeks back: days marked as time off afterwards are folded
   * again from here (docs/GAMIFICATION.md §6.4).
   */
  anchor: z.object(streakCore).optional(),
});
export type StreakState = z.infer<typeof StreakStateSchema>;

/** A streak that has not started: everything before `today` is settled. */
export function initialStreak(today: LocalDate): StreakState {
  return { evaluatedThrough: addDays(today, -1), current: 0, best: 0, freezes: 0, earnProgress: 0, frozenDates: [] };
}
