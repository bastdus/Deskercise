import { Flame } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { levelOf, titleFor } from '@/core/gamification/levels';
import { mascotMood, mascotStage } from '@/core/gamification/mascot';
import { localDateOf } from '@/core/time/local-date';
import { readProgress } from '@/db/read/progress';
import { LEVEL_RULES, LEVEL_TITLES, SLEEPY_AFTER, STREAK_RULES } from '@/ui/gamification/data';
import { GoalRing } from '@/ui/gamification/GoalRing';
import { Mascot } from '@/ui/gamification/Mascot';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { routeHash } from '@/ui/router';

const TABLES = ['dailySummaries', 'aggregates', 'settings', 'timeOff'] as const;

/** Today's goal, level, streak and mascot on one line; the Profile tab has the rest. */
export function ProfileSummary() {
  const { t, i18n } = useTranslation();
  const today = localDateOf(Date.now(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  const progress = useDbQuery(
    TABLES,
    (store) =>
      readProgress(store, today, {
        retroDays: STREAK_RULES.retroTimeOffDays,
        minCountedBreaks: STREAK_RULES.minCountedBreaks,
      }),
    [today],
  );
  if (!progress) {
    return <div className="h-14" />;
  }
  const { level, levelStart, nextLevelAt } = levelOf(progress.totalXp, LEVEL_RULES);
  const share = nextLevelAt === undefined ? 1 : (progress.totalXp - levelStart) / (nextLevelAt - levelStart);
  return (
    <a
      href={routeHash({ screen: 'profile' })}
      aria-label={t('nav.profile')}
      className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2 shadow-sm outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <GoalRing counted={progress.countedToday} goal={progress.goal} size={44} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2 text-sm">
          <span className="truncate">
            <span className="font-semibold">{t('gamification.level', { level })}</span>
            <span className="text-muted-foreground"> · {titleFor(level, LEVEL_TITLES, i18n.language)}</span>
          </span>
          <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 font-medium tabular-nums">
            <Flame aria-hidden="true" className="size-4 text-orange-500" />
            <span className="sr-only">{t('gamification.streak', { count: progress.streak })}</span>
            <span aria-hidden="true">{progress.streak}</span>
          </span>
        </span>
        <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
          <span
            className="block h-full rounded-full bg-amber-500"
            style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }}
          />
        </span>
      </span>
      <Mascot
        size={40}
        stage={mascotStage(level)}
        mood={mascotMood({
          countedToday: progress.countedToday,
          goal: progress.goal,
          today,
          lastActiveDate: progress.lastActiveDate,
          calendar: { workdays: progress.workdays, timeOff: progress.timeOff },
          sleepyAfter: SLEEPY_AFTER,
        })}
      />
    </a>
  );
}
