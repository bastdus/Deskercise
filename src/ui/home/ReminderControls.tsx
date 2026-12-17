import { Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { onLocalChange, readLocal } from '@/platform/storage';
import { Button } from '@/ui/components/ui/button';
import { useCommand } from '@/ui/hooks/use-command';
import { formatWhen, type ReminderStatus, readReminderStatus } from '@/ui/popup/status';

/** The scheduler state, kept up to date while the page is open. */
function useReminderStatus(): ReminderStatus {
  const [status, setStatus] = useState<ReminderStatus>({});
  useEffect(() => {
    void readLocal('runtime').then((raw) => setStatus(readReminderStatus(raw)));
    return onLocalChange('runtime', (raw) => setStatus(readReminderStatus(raw)));
  }, []);
  return status;
}

/** Starting the day (D81), then the next reminder and pausing reminders for today. */
export function ReminderControls() {
  const { t, i18n } = useTranslation();
  const status = useReminderStatus();
  const { run, pending, error } = useCommand();
  const now = Date.now();
  const paused = (status.pausedUntil ?? 0) > now;
  const day = (at: number) => new Date(at).toDateString();
  const started = status.dayStartedAt !== undefined && day(status.dayStartedAt) === day(now);
  const when = (at: number) => formatWhen(i18n.language, at, now);
  const line = paused
    ? t('popup.paused')
    : status.nextDueAt !== undefined
      ? t('popup.next', { time: when(status.nextDueAt) })
      : t('popup.noneScheduled');

  if (!started) {
    return (
      <section className="flex flex-col gap-2">
        <Button size="lg" disabled={pending} onClick={() => void run('schedule.startDay', {})}>
          <Play aria-hidden="true" />
          {t('popup.startDay')}
        </Button>
        <p className="text-muted-foreground text-sm">{t('popup.startDayHint')}</p>
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-2">
      <p className="text-muted-foreground text-sm">{line}</p>
      {paused ? (
        <Button variant="outline" disabled={pending} onClick={() => void run('schedule.resume', {})}>
          {t('popup.resume')}
        </Button>
      ) : (
        <Button variant="outline" disabled={pending} onClick={() => void run('schedule.pauseToday', {})}>
          {t('popup.pauseToday')}
        </Button>
      )}
      {/* `pnpm dev` only, to see a reminder without waiting for one; never in a release. */}
      {import.meta.env.DEV ? (
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => void run('dev.remindNow', {})}>
          Dev: remind now
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </section>
  );
}
