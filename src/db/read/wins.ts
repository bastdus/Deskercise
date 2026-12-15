import { type LevelRules, levelOf } from '@/core/gamification/levels';
import type { Settings } from '@/core/schemas/settings';
import type { DailySummary } from '@/core/schemas/summary';
import { type TodayWins, todaysWins } from '@/core/share/moments';
import type { LocalDate } from '@/core/time/local-date';
import { readProgress } from './progress';
import { readSettings } from './settings';
import type { ReadStore } from './store';

export interface ShareView {
  wins: TodayWins;
  share: Settings['share'];
}

const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0);

/** Today's wins for the share card, read without Zod like the popup (D36, D40). */
export async function readTodayWins(
  store: ReadStore,
  today: LocalDate,
  rules: { retroDays: number; minCountedBreaks: number; levels: LevelRules },
): Promise<ShareView | undefined> {
  const range = IDBKeyRange.only(today);
  const [progress, summaries, events, settings] = await Promise.all([
    readProgress(store, today, rules),
    store.getAll<DailySummary>('dailySummaries', { index: 'localDate', range }),
    store.getAll<{ id: unknown; amount: unknown }>('xpEvents', { index: 'localDate', range }),
    readSettings(store),
  ]);
  if (!progress || !settings) {
    return undefined;
  }
  const wins = todaysWins({
    date: today,
    summaries: summaries.map((summary) => ({
      counted: count(summary.counted),
      activeSeconds: count(summary.activeSeconds),
      exercisesDone: count(summary.exercisesDone),
      sessionXp: count(summary.sessionXp),
      byZone: typeof summary.byZone === 'object' && summary.byZone !== null ? summary.byZone : {},
    })),
    bonuses: events.flatMap((event) =>
      typeof event.id === 'string' ? [{ id: event.id, amount: count(event.amount) }] : [],
    ),
    goal: progress.goal,
    streak: progress.streak,
    level: levelOf(progress.totalXp, rules.levels).level,
  });
  return { wins, share: settings.share };
}
