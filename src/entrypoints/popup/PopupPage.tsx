import { Flame, Settings, Share2, Snowflake } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { levelOf } from '@/core/gamification/levels';
import { mascotMood, mascotStage } from '@/core/gamification/mascot';
import { localDateOf } from '@/core/time/local-date';
import { readProgress } from '@/db/read/progress';
import { readSettings } from '@/db/read/settings';
import { openExtensionPage, openOptionsPage, openSessionPage } from '@/platform/runtime';
import { onLocalChange, readLocal } from '@/platform/storage';
import { Logo } from '@/ui/components/Logo';
import { Button } from '@/ui/components/ui/button';
import { AwayCard } from '@/ui/gamification/AwayCard';
import { LEVEL_RULES, SLEEPY_AFTER, STREAK_RULES } from '@/ui/gamification/data';
import { GoalRing } from '@/ui/gamification/GoalRing';
import { LevelProgress } from '@/ui/gamification/LevelProgress';
import { Mascot } from '@/ui/gamification/Mascot';
import { useCommand } from '@/ui/hooks/use-command';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { formatWhen, type ReminderStatus, readReminderStatus } from '@/ui/popup/status';
import { RecoveryNotice } from '@/ui/recovery/RecoveryNotice';

const TABLES = ['dailySummaries', 'aggregates', 'settings', 'timeOff'] as const;
const DISCREET_MINUTES = 120;

/** The scheduler state, kept up to date while the popup is open. */
function useReminderStatus(): ReminderStatus {
  const [status, setStatus] = useState<ReminderStatus>({});
  useEffect(() => {
    void readLocal('runtime').then((raw) => setStatus(readReminderStatus(raw)));
    return onLocalChange('runtime', (raw) => setStatus(readReminderStatus(raw)));
  }, []);
  return status;
}

export function PopupPage() {
  const { t, i18n } = useTranslation();
  const status = useReminderStatus();
  const { run, pending, error } = useCommand();
  const today = localDateOf(Date.now(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  const data = useDbQuery(
    TABLES,
    async (store) => {
      const [settings, progress] = await Promise.all([
        readSettings(store),
        readProgress(store, today, {
          retroDays: STREAK_RULES.retroTimeOffDays,
          minCountedBreaks: STREAK_RULES.minCountedBreaks,
        }),
      ]);
      return { settings, progress };
    },
    [today],
  );

  const now = Date.now();
  const paused = (status.pausedUntil ?? 0) > now;
  const discreet = (status.discreetUntil ?? 0) > now;
  const progress = data?.progress;
  const when = (at: number) => formatWhen(i18n.language, at, now);
  const line = paused
    ? t('popup.paused')
    : status.nextDueAt !== undefined
      ? t('popup.next', { time: when(status.nextDueAt) })
      : t('popup.noneScheduled');

  return (
    <main className="flex w-80 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Logo />
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('common.openApp')}
          title={t('common.openApp')}
          onClick={() => void openOptionsPage()}
        >
          <Settings aria-hidden="true" />
        </Button>
      </header>
      <RecoveryNotice compact />
      <section aria-labelledby="popup-today" className="flex flex-col gap-2">
        {progress && (
          <div className="flex items-center gap-3">
            <GoalRing counted={progress.countedToday} goal={progress.goal} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <h1 id="popup-today" className="font-semibold text-base">
                {t('popup.title')}
              </h1>
              <p className="text-sm">{t('popup.progress', { done: progress.countedToday, goal: progress.goal })}</p>
              <p className="flex items-center gap-1 text-muted-foreground text-sm">
                <Flame aria-hidden className="size-4 text-orange-500" />
                {t('gamification.streak', { count: progress.streak })}
                {progress.freezes > 0 && (
                  <span
                    className="ml-1 inline-flex items-center gap-0.5"
                    title={t('gamification.freezes', { count: progress.freezes })}
                  >
                    <Snowflake aria-hidden className="size-3.5 text-sky-500" />
                    <span className="sr-only">{t('gamification.freezes', { count: progress.freezes })}</span>
                    <span aria-hidden>{progress.freezes}</span>
                  </span>
                )}
              </p>
            </div>
            <Mascot
              size={60}
              stage={mascotStage(levelOf(progress.totalXp, LEVEL_RULES).level)}
              mood={mascotMood({
                countedToday: progress.countedToday,
                goal: progress.goal,
                today,
                lastActiveDate: progress.lastActiveDate,
                calendar: { workdays: progress.workdays, timeOff: progress.timeOff },
                sleepyAfter: SLEEPY_AFTER,
              })}
            />
          </div>
        )}
        {progress && <LevelProgress totalXp={progress.totalXp} />}
        <p className="text-muted-foreground text-sm">{line}</p>
        {discreet && status.discreetUntil !== undefined && (
          <p className="text-muted-foreground text-sm">
            {t('popup.discreetUntil', { time: when(status.discreetUntil) })}
          </p>
        )}
      </section>
      {progress && <AwayCard dates={progress.recentMisses} />}
      <Button
        onClick={() =>
          void openSessionPage(undefined, data?.settings?.reminders.openIn ?? 'window').then(() => window.close())
        }
      >
        {t('popup.breakNow')}
      </Button>
      <div className="grid grid-cols-2 gap-2">
        {paused ? (
          <Button variant="outline" disabled={pending} onClick={() => void run('schedule.resume', {})}>
            {t('popup.resume')}
          </Button>
        ) : (
          <Button variant="outline" disabled={pending} onClick={() => void run('schedule.pauseToday', {})}>
            {t('popup.pauseToday')}
          </Button>
        )}
        <Button
          variant="outline"
          disabled={pending || discreet}
          onClick={() => void run('schedule.discreetFor', { minutes: DISCREET_MINUTES })}
        >
          {t('popup.discreet')}
        </Button>
      </div>
      {progress && progress.countedToday > 0 && (
        <Button variant="ghost" onClick={() => void openExtensionPage('/share.html').then(() => window.close())}>
          <Share2 aria-hidden />
          {t('shareCard.open')}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <p className="text-muted-foreground text-xs">{t('common.privacy')}</p>
    </main>
  );
}
