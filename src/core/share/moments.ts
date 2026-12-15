import type { BodyZone } from '../schemas/primitives';
import type { DailySummary } from '../schemas/summary';
import type { LocalDate } from '../time/local-date';

/** "Today's wins": what the share card and its text are made of. */
export interface TodayWins {
  date: LocalDate;
  counted: number;
  goal: number;
  goalReached: boolean;
  perfectDay: boolean;
  activeMinutes: number;
  exercises: number;
  /** XP earned today: breaks and the day's bonuses. */
  xp: number;
  streak: number;
  level: number;
  topZone: BodyZone | undefined;
}

export interface TodayWinsInput {
  date: LocalDate;
  /** Today's summaries, one per device. */
  summaries: readonly Pick<DailySummary, 'counted' | 'activeSeconds' | 'exercisesDone' | 'sessionXp' | 'byZone'>[];
  /** Today's fact-keyed bonuses. */
  bonuses: readonly { id: string; amount: number }[];
  goal: number;
  streak: number;
  level: number;
}

export function todaysWins(input: TodayWinsInput): TodayWins {
  const sum = (pick: (summary: TodayWinsInput['summaries'][number]) => number) =>
    input.summaries.reduce((total, summary) => total + pick(summary), 0);
  const seconds = sum((summary) => summary.activeSeconds);
  const zones = new Map<BodyZone, number>();
  for (const summary of input.summaries) {
    for (const [zone, stat] of Object.entries(summary.byZone) as [BodyZone, { seconds: number } | undefined][]) {
      zones.set(zone, (zones.get(zone) ?? 0) + (stat?.seconds ?? 0));
    }
  }
  const topZone = [...zones.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  const counted = sum((summary) => summary.counted);
  return {
    date: input.date,
    counted,
    goal: input.goal,
    goalReached: input.goal > 0 && counted >= input.goal,
    perfectDay: input.bonuses.some((bonus) => bonus.id === `perfect:${input.date}`),
    activeMinutes: seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0,
    exercises: sum((summary) => summary.exercisesDone),
    xp: sum((summary) => summary.sessionXp) + input.bonuses.reduce((total, bonus) => total + bonus.amount, 0),
    streak: input.streak,
    level: input.level,
    topZone,
  };
}
