import { measureSeconds } from '../library/duration';
import type { Session, SessionXp } from '../schemas/history';
import type { Measure } from '../schemas/primitives';
import type { GamificationRules } from '../schemas/rules';

type XpRules = Pick<GamificationRules, 'xp' | 'bonuses'>;

/** A step done in a break, with what its XP depends on. */
export interface DoneStep {
  measure: Measure;
  perSide: boolean;
  difficulty: 1 | 2 | 3;
}

/** XP of one exercise done: its planned length, scaled by difficulty, within bounds (docs/GAMIFICATION.md §3). */
export function exerciseXp(step: DoneStep, rules: XpRules): number {
  const seconds = measureSeconds(step.measure) * (step.perSide ? 2 : 1);
  const raw = Math.round((seconds / 60) * rules.xp.perMinute * rules.xp.difficulty[step.difficulty]);
  return Math.min(rules.xp.maxPerExercise, Math.max(rules.xp.minPerExercise, raw));
}

const MINUTE = 60_000;

/**
 * The n-th answered reminder in a row today, this one included: reminders ordered by time, the
 * run stops at a skipped, missed or not-counted one. Breaks taken by hand do not interrupt it.
 */
export function comboIndex(session: Session, todaysSessions: readonly Session[]): number {
  if (session.trigger !== 'reminder' || !session.counted) {
    return 0;
  }
  const at = (item: Session) => item.remindedAt ?? item.createdAt;
  const reminders = todaysSessions
    .filter((item) => item.trigger === 'reminder' && item.id !== session.id && at(item) < at(session))
    .sort((a, b) => at(b) - at(a));
  let index = 1;
  for (const previous of reminders) {
    if (previous.status === 'pending' || previous.status === 'in-progress') {
      continue;
    }
    if (!previous.counted) {
      break;
    }
    index += 1;
  }
  return index;
}

export interface SessionReward {
  xp: SessionXp;
  comboIndex: number;
}

/**
 * XP of a finished break. `todaysSessions` are the other breaks of the same day (any state).
 * Done exercises always earn their XP; reflex and combo need a counted break; close breaks earn
 * less, and after the daily cap of XP-earning breaks, breaks still count but earn nothing.
 */
export function sessionReward(
  session: Session,
  doneSteps: readonly DoneStep[],
  todaysSessions: readonly Session[],
  rules: XpRules,
): SessionReward {
  const others = todaysSessions.filter((item) => item.id !== session.id);
  const earning = others.filter((item) => (item.xp?.total ?? 0) > 0).length;
  const combo = comboIndex(session, others);
  const zero: SessionXp = { exercises: 0, completion: 0, reflex: 0, combo: 0, paceFactor: 1, total: 0 };
  if (earning >= rules.xp.maxXpBreaksPerDay) {
    return { xp: zero, comboIndex: combo };
  }

  const started = session.startedAt ?? session.createdAt;
  const tooClose = others.some(
    (item) =>
      item.counted &&
      item.endedAt !== undefined &&
      item.endedAt <= started &&
      started - item.endedAt < rules.xp.pace.minGapMinutes * MINUTE,
  );
  const paceFactor = tooClose ? rules.xp.pace.factor : 1;
  const exercises = doneSteps.reduce((sum, step) => sum + exerciseXp(step, rules), 0);
  const completion = session.stepsTotal > 0 && session.stepsDone === session.stepsTotal ? rules.xp.completionBonus : 0;
  const { quickReflex } = rules.bonuses;
  const reflex =
    session.counted &&
    session.trigger === 'reminder' &&
    session.remindedAt !== undefined &&
    (quickReflex.afterSnooze || session.snoozeCount === 0) &&
    started - session.remindedAt <= quickReflex.withinSeconds * 1000
      ? quickReflex.xp
      : 0;
  const comboXp = combo > 1 ? rules.bonuses.combo.xpPerStep * Math.min(combo - 1, rules.bonuses.combo.maxSteps) : 0;
  const base = Math.round((exercises + completion) * paceFactor);
  return {
    xp: { exercises, completion, reflex, combo: comboXp, paceFactor, total: base + reflex + comboXp },
    comboIndex: combo,
  };
}

export interface DayBonusInput {
  localDate: string;
  /** Counted breaks today, every device included, this one included. */
  countedToday: number;
  /** The day's goal (frozen at its first counted break, never above the daily cap). */
  goal: number;
  /** Reminders skipped or missed today before now. */
  interruptions: number;
  /** Fact ids already granted. */
  granted: ReadonlySet<string>;
}

export interface BonusFact {
  id: string;
  kind: 'goal' | 'perfect-day';
  amount: number;
}

/** Daily goal and perfect day, each granted once per day and never taken back. */
export function dayBonuses(input: DayBonusInput, rules: Pick<GamificationRules, 'bonuses'>): BonusFact[] {
  const goalId = `goal:${input.localDate}`;
  if (input.goal < 1 || input.countedToday < input.goal || input.granted.has(goalId)) {
    return [];
  }
  const facts: BonusFact[] = [{ id: goalId, kind: 'goal', amount: rules.bonuses.dailyGoal }];
  const perfectId = `perfect:${input.localDate}`;
  if (input.interruptions === 0 && !input.granted.has(perfectId)) {
    facts.push({ id: perfectId, kind: 'perfect-day', amount: rules.bonuses.perfectDay });
  }
  return facts;
}
