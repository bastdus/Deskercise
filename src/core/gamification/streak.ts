import type { StreakState } from '../schemas/aggregates';
import type { GamificationRules } from '../schemas/rules';
import { addDays, type LocalDate } from '../time/local-date';

type StreakRules = GamificationRules['streak'];
type StreakCore = NonNullable<StreakState['anchor']>;

/** What the fold needs to know about each date. */
export interface DayFacts {
  /** At least `minCountedBreaks` counted breaks that day. */
  isActive(date: LocalDate): boolean;
  /** A working weekday that is not time off. */
  isWorkday(date: LocalDate): boolean;
}

const MAX_FROZEN = 366;
const MAX_RESETS = 60;

function core(state: StreakState): StreakCore {
  const { evaluatedThrough, current, best, freezes, earnProgress, lastActiveDate } = state;
  return { evaluatedThrough, current, best, freezes, earnProgress, ...(lastActiveDate ? { lastActiveDate } : {}) };
}

/**
 * The streak fold (docs/GAMIFICATION.md §6.3), from the day after `evaluatedThrough` to
 * `through`. Never goes backwards: a clock set back evaluates nothing twice.
 */
export function foldStreak(state: StreakState, through: LocalDate, days: DayFacts, rules: StreakRules): StreakState {
  let next: StreakState = { ...state, frozenDates: [...state.frozenDates], resetDates: [...(state.resetDates ?? [])] };
  for (let date = addDays(state.evaluatedThrough, 1); date <= through; date = addDays(date, 1)) {
    if (days.isActive(date)) {
      const current = next.current + 1;
      let { earnProgress, freezes } = next;
      if (days.isWorkday(date)) {
        earnProgress += 1;
        if (earnProgress >= rules.freezeEvery) {
          earnProgress = 0;
          freezes = Math.min(freezes + 1, rules.maxFreezes);
        }
      }
      next = { ...next, current, best: Math.max(next.best, current), earnProgress, freezes, lastActiveDate: date };
    } else if (days.isWorkday(date)) {
      if (next.freezes > 0) {
        next = { ...next, freezes: next.freezes - 1, frozenDates: [date, ...next.frozenDates].slice(0, MAX_FROZEN) };
      } else if (next.current > 0 || next.earnProgress > 0) {
        next = {
          ...next,
          current: 0,
          earnProgress: 0,
          resetDates: [date, ...(next.resetDates ?? [])].slice(0, MAX_RESETS),
        };
      }
    }
    next.evaluatedThrough = date;
  }
  return next;
}

/** Fold up to `through`, and move the anchor along so it stays `retroTimeOffDays` behind. */
export function advanceStreak(state: StreakState, through: LocalDate, days: DayFacts, rules: StreakRules): StreakState {
  if (through <= state.evaluatedThrough) {
    return state;
  }
  const folded = foldStreak(state, through, days, rules);
  const anchorTarget = addDays(through, -rules.retroTimeOffDays);
  let anchor = state.anchor ?? core(state);
  if (anchor.evaluatedThrough < anchorTarget) {
    anchor = core(foldStreak({ ...anchor, frozenDates: [] }, anchorTarget, days, rules));
  }
  return { ...folded, anchor };
}

/**
 * Fold the recent days again from the anchor, after days were marked as time off: freezes come
 * back and a broken streak is mended. The best streak never goes down.
 */
export function refoldStreak(state: StreakState, days: DayFacts, rules: StreakRules): StreakState {
  const { anchor } = state;
  if (!anchor) {
    return state;
  }
  const older = (dates: readonly LocalDate[] | undefined) =>
    (dates ?? []).filter((date) => date <= anchor.evaluatedThrough);
  const refolded = foldStreak(
    { ...anchor, frozenDates: older(state.frozenDates), resetDates: older(state.resetDates) },
    state.evaluatedThrough,
    days,
    rules,
  );
  return { ...refolded, best: Math.max(state.best, refolded.best), anchor };
}

/** The streak shown today: today never breaks anything, and an active today adds one. */
export function displayedStreak(state: StreakState, todayActive: boolean): number {
  return state.current + (todayActive ? 1 : 0);
}

/** Workdays of the last `withinDays` days that a freeze covered or that ended the streak. */
export function recentMisses(state: StreakState, today: LocalDate, withinDays: number): LocalDate[] {
  const since = addDays(today, -withinDays);
  return [...new Set([...state.frozenDates, ...(state.resetDates ?? [])])]
    .filter((date) => date >= since && date < today)
    .sort();
}
