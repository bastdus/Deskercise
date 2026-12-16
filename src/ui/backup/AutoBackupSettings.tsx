import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { readSettings } from '@/db/read/settings';
import { Checkbox } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { useDbQuery } from '@/ui/hooks/use-db-query';

/** Automatic backups on or off: once a week, keeping the last 5 files (docs/STORAGE.md §11). */
export function AutoBackupSettings() {
  const { t } = useTranslation();
  const { run } = useCommand();
  const stored = useDbQuery(['settings'], async (store) => (await readSettings(store))?.backup.auto, []);
  // The choice shows at once; the stored value takes over when the background has saved it.
  const [pending, setPending] = useState<boolean>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new stored value is the signal to drop the pending one.
  useEffect(() => setPending(undefined), [stored]);
  if (stored === undefined) {
    return null;
  }
  const auto = pending ?? stored;

  return (
    <div className="flex flex-col gap-3">
      <Checkbox
        label={t('backup.auto.label')}
        checked={auto}
        onChange={(event) => {
          setPending(event.target.checked);
          void run('settings.update', { backup: { auto: event.target.checked } });
        }}
      />
      <p className="text-muted-foreground text-xs">{t('backup.auto.where')}</p>
    </div>
  );
}
