import { levelOf } from '@/core/gamification/levels';
import { mascotMood, mascotStage } from '@/core/gamification/mascot';
import { systemClock } from '@/core/time/clock';
import { localDateOf } from '@/core/time/local-date';
import { readProgress } from '@/db/read/progress';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { LEVEL_RULES, SLEEPY_AFTER } from './data';

const TABLES = ['dailySummaries', 'aggregates', 'settings', 'xpEvents'] as const;

/** Today's progress, with the level and the mascot it gives; undefined while it loads. */
export function useProgress() {
  const today = localDateOf(systemClock.now(), systemClock.timeZone());
  const progress = useDbQuery(TABLES, (store) => readProgress(store, today), [today]);
  if (!progress) {
    return undefined;
  }
  const { level } = levelOf(progress.totalXp, LEVEL_RULES);
  return {
    ...progress,
    level,
    mascot: {
      stage: mascotStage(level),
      mood: mascotMood({
        countedToday: progress.countedToday,
        goal: progress.goal,
        today,
        lastActiveDate: progress.lastActiveDate,
        calendar: { workdays: progress.workdays },
        sleepyAfter: SLEEPY_AFTER,
      }),
    },
  };
}
