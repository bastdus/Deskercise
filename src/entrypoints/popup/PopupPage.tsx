import { Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Session } from '@/core/schemas/history';
import { localDateOf } from '@/core/time/local-date';
import { readSettings } from '@/db/read/settings';
import { openOptionsPage, openSessionPage } from '@/platform/runtime';
import { onLocalChange, readLocal } from '@/platform/storage';
import { Logo } from '@/ui/components/Logo';
import { Button } from '@/ui/components/ui/button';
import { useCommand } from '@/ui/hooks/use-command';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { formatWhen, type ReminderStatus, readReminderStatus } from '@/ui/popup/status';
import { RecoveryNotice } from '@/ui/recovery/RecoveryNotice';

const TABLES = ['sessions', 'settings'] as const;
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
  const data = useDbQuery(
    TABLES,
    async (store) => {
      const today = localDateOf(Date.now(), Intl.DateTimeFormat().resolvedOptions().timeZone);
      const [settings, sessions] = await Promise.all([
        readSettings(store),
        store.getAll<Session>('sessions', { index: 'localDate', range: IDBKeyRange.only(today) }),
      ]);
      return { settings, counted: sessions.filter((session) => session.counted).length };
    },
    [],
  );

  const now = Date.now();
  const paused = (status.pausedUntil ?? 0) > now;
  const discreet = (status.discreetUntil ?? 0) > now;
  const goal = data?.settings?.goal.dailyBreaks ?? 0;
  const counted = data?.counted ?? 0;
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
        <h1 id="popup-today" className="font-semibold text-base">
          {t('popup.title')}
        </h1>
        {data && (
          <>
            <p className="text-sm">{t('popup.progress', { done: counted, goal })}</p>
            <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.min(100, (counted / Math.max(1, goal)) * 100)}%` }}
              />
            </div>
          </>
        )}
        <p className="text-muted-foreground text-sm">{line}</p>
        {discreet && status.discreetUntil !== undefined && (
          <p className="text-muted-foreground text-sm">
            {t('popup.discreetUntil', { time: when(status.discreetUntil) })}
          </p>
        )}
      </section>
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
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <p className="text-muted-foreground text-xs">{t('common.privacy')}</p>
    </main>
  );
}
