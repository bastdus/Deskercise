import { useTranslation } from 'react-i18next';
import { levelOf } from '@/core/gamification/levels';
import { mascotMood, mascotStage } from '@/core/gamification/mascot';
import { localDateOf } from '@/core/time/local-date';
import { readProgress } from '@/db/read/progress';
import { Card, CardContent, CardHeader, CardTitle } from '@/ui/components/ui/card';
import { LEVEL_RULES, SLEEPY_AFTER } from '@/ui/gamification/data';
import { GoalRing } from '@/ui/gamification/GoalRing';
import { LevelProgress } from '@/ui/gamification/LevelProgress';
import { Mascot } from '@/ui/gamification/Mascot';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { ScheduleForm } from '@/ui/schedule/ScheduleForm';
import { GamificationHelp } from './GamificationHelp';

const TABLES = ['dailySummaries', 'aggregates', 'settings', 'xpEvents'] as const;

/** "12 min", "3.5 h": active time in the unit that reads best. */
function formatActiveTime(seconds: number, locale: string): string {
  const minutes = seconds / 60;
  return minutes < 60
    ? new Intl.NumberFormat(locale, { style: 'unit', unit: 'minute', maximumFractionDigits: 0 }).format(minutes)
    : new Intl.NumberFormat(locale, { style: 'unit', unit: 'hour', maximumFractionDigits: 1 }).format(minutes / 60);
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col rounded-lg border bg-card px-3 py-2">
      <dt className="order-2 text-muted-foreground text-xs">{label}</dt>
      <dd className="order-1 font-semibold text-lg tabular-nums">{value}</dd>
    </div>
  );
}

/** Profile: the mascot, level, today's goal, streaks, lifetime counters and the workday. */
export function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const today = localDateOf(Date.now(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  const progress = useDbQuery(TABLES, (store) => readProgress(store, today), [today]);
  if (!progress) {
    return <p className="text-muted-foreground text-sm">{t('library.loading')}</p>;
  }
  const number = (value: number) => value.toLocaleString(locale);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-semibold text-2xl tracking-tight">{t('nav.profile')}</h1>
      <section aria-labelledby="profile-today" className="flex items-center gap-3">
        <GoalRing counted={progress.countedToday} goal={progress.goal} />
        <h2 id="profile-today" className="min-w-0 flex-1 font-semibold">
          {t('popup.progress', { done: progress.countedToday, goal: progress.goal })}
        </h2>
        <Mascot
          size={72}
          stage={mascotStage(levelOf(progress.totalXp, LEVEL_RULES).level)}
          mood={mascotMood({
            countedToday: progress.countedToday,
            goal: progress.goal,
            today,
            lastActiveDate: progress.lastActiveDate,
            calendar: { workdays: progress.workdays },
            sleepyAfter: SLEEPY_AFTER,
          })}
        />
      </section>
      <LevelProgress totalXp={progress.totalXp} />
      <section aria-labelledby="profile-lifetime" className="flex flex-col gap-2">
        <h2 id="profile-lifetime" className="font-semibold">
          {t('profile.lifetime')}
        </h2>
        <dl className="grid grid-cols-2 gap-2">
          <Stat value={number(progress.streak)} label={t('profile.streak')} />
          <Stat value={number(progress.lifetime.breaks)} label={t('profile.breaks')} />
          <Stat value={number(progress.lifetime.exercises)} label={t('profile.exercises')} />
          <Stat value={formatActiveTime(progress.lifetime.activeSeconds, locale)} label={t('profile.activeTime')} />
        </dl>
      </section>
      <GamificationHelp />
      {/* The workday sits with the goal it sets (D83). */}
      <Card>
        <CardHeader>
          <CardTitle>{t('schedule.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <ScheduleForm />
        </CardContent>
      </Card>
    </div>
  );
}
