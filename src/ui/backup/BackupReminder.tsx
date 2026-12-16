import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type BackupReminder as Answer, backupReminderDue } from '@/core/backup/auto';
import { readSettings } from '@/db/read/settings';
import { sendCommand } from '@/messaging/client';
import { Button } from '@/ui/components/ui/button';
import { useDbQuery } from '@/ui/hooks/use-db-query';

/**
 * A gentle reminder while automatic backups are off (docs/STORAGE.md §11): turn them on, ask
 * again in a week, or never ask again.
 */
export function BackupReminder() {
  const { t } = useTranslation();
  const [hidden, setHidden] = useState(false);
  const due = useDbQuery(
    ['settings', 'meta'],
    async (store) => {
      const [settings, reminder] = await Promise.all([
        readSettings(store),
        store.get<{ key: string; value: Answer }>('meta', 'backupReminder'),
      ]);
      return settings !== undefined && backupReminderDue(settings.backup.auto, reminder?.value, Date.now());
    },
    [],
  );
  if (!due || hidden) {
    return null;
  }
  const answer = (command: () => Promise<unknown>) => {
    setHidden(true);
    command().catch((error: unknown) => console.error('Deskercise: could not save the answer', error));
  };
  return (
    <section
      aria-labelledby="backup-reminder-title"
      className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-accent/40 p-4 text-sm"
    >
      <h2 id="backup-reminder-title" className="flex items-center gap-2 font-semibold">
        <ShieldAlert aria-hidden="true" className="size-4 text-primary" />
        {t('backup.reminder.title')}
      </h2>
      <p>{t('backup.reminder.text')}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => answer(() => sendCommand('settings.update', { backup: { auto: true } }))}>
          {t('backup.reminder.turnOn')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => answer(() => sendCommand('backup.reminder', { answer: 'later' }))}
        >
          {t('backup.reminder.later')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => answer(() => sendCommand('backup.reminder', { answer: 'never' }))}
        >
          {t('backup.reminder.never')}
        </Button>
      </div>
    </section>
  );
}
