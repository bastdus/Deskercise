import type { Session, SessionXp } from '../schemas/history';
import type { GamificationRules } from '../schemas/rules';
import { goalId } from './streak';

type XpRules = Pick<GamificationRules, 'xp' | 'bonuses'>;

/** An exercise done in a session: its place among the session's `stepsTotal` exercises. */
export interface DoneStep {
  index: number;
}

/**
 * The share of a session's XP that exercise `index` of `total` earns once done: the session's XP
 * split evenly, the rounding spread so that all of them add up to it exactly (D75). A skipped
 * exercise earns nothing; a skipped rest changes nothing.
 */
export function exerciseShare(index: number, total: number, rules: XpRules): number {
  if (total < 1 || index < 0 || index >= total) {
    return 0;
  }
  const at = (position: number) => Math.floor((rules.xp.perSession * position) / total);
  return at(index + 1) - at(index);
}

export interface SessionReward {
  xp: SessionXp;
}

/**
 * XP of a finished session: the shares of the exercises done (D75). After the daily cap of
 * XP-earning sessions, sessions still count for the goal but earn nothing.
 */
export function sessionReward(
  session: Session,
  doneSteps: readonly DoneStep[],
  todaysSessions: readonly Session[],
  rules: XpRules,
): SessionReward {
  const earning = todaysSessions.filter((item) => item.id !== session.id && (item.xp?.total ?? 0) > 0).length;
  if (earning >= rules.xp.maxXpBreaksPerDay) {
    return { xp: { exercises: 0, total: 0 } };
  }
  const exercises = doneSteps.reduce((sum, step) => sum + exerciseShare(step.index, session.stepsTotal, rules), 0);
  return { xp: { exercises, total: exercises } };
}

export interface DayBonusInput {
  localDate: string;
  /** Counted breaks today, every device included, this one included. */
  countedToday: number;
  /** The day's goal (frozen at its first counted break, never above the daily cap). */
  goal: number;
  /** Fact ids already granted. */
  granted: ReadonlySet<string>;
}

export interface BonusFact {
  id: string;
  kind: 'goal' | 'streak';
  amount: number;
}

/** The daily goal, granted once per day and never taken back. */
export function dayBonuses(input: DayBonusInput, rules: Pick<GamificationRules, 'bonuses'>): BonusFact[] {
  const id = goalId(input.localDate);
  if (input.goal < 1 || input.countedToday < input.goal || input.granted.has(id)) {
    return [];
  }
  return [{ id, kind: 'goal', amount: rules.bonuses.dailyGoal }];
}
