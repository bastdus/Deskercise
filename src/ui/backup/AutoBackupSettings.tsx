import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { readSettings } from '@/db/read/settings';
import { Checkbox, selectClassName } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { useDbQuery } from '@/ui/hooks/use-db-query';

type Choices = { auto: boolean; everyDays: number; keep: number };

const EVERY_DAYS = [1, 7, 14, 30] as const;
const KEEP = [3, 5, 10, 20] as const;

/** The choices offered, plus the current value when it came from elsewhere (an imported backup). */
function choices(values: readonly number[], current: number): number[] {
  return values.includes(current) ? [...values] : [...values, current].sort((a, b) => a - b);
}

/**
 * Automatic backups on or off (docs/STORAGE.md §11); with `details`, also how often and how many
 * files to keep. Onboarding shows the switch alone.
 */
export function AutoBackupSettings({ details = false }: { details?: boolean }) {
  const { t } = useTranslation();
  const { run } = useCommand();
  const everyId = useId();
  const keepId = useId();
  const stored = useDbQuery(['settings'], async (store) => (await readSettings(store))?.backup, []);
  // The choice shows at once; the stored value takes over when the background has saved it.
  const [pending, setPending] = useState<Partial<Choices>>({});
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new stored value is the signal to drop the pending one.
  useEffect(() => setPending({}), [stored]);
  if (!stored) {
    return null;
  }
  const backup = { ...stored, ...pending };
  const change = (patch: Partial<Choices>) => {
    setPending((current) => ({ ...current, ...patch }));
    void run('settings.update', { backup: patch });
  };
  const every = (days: number) => {
    switch (days) {
      case 1:
        return t('backup.auto.everyDay');
      case 7:
        return t('backup.auto.everyWeek');
      case 14:
        return t('backup.auto.everyTwoWeeks');
      case 30:
        return t('backup.auto.everyMonth');
      default:
        return t('backup.auto.everyDays', { count: days });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <Checkbox
        label={t('backup.auto.label')}
        checked={backup.auto}
        onChange={(event) => change({ auto: event.target.checked })}
      />
      {details && backup.auto ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <label htmlFor={everyId} className="sr-only">
            {t('backup.auto.frequency')}
          </label>
          <select
            id={everyId}
            className={selectClassName}
            value={backup.everyDays}
            onChange={(event) => change({ everyDays: Number(event.target.value) })}
          >
            {choices(EVERY_DAYS, backup.everyDays).map((days) => (
              <option key={days} value={days}>
                {every(days)}
              </option>
            ))}
          </select>
          <label htmlFor={keepId} className="sr-only">
            {t('backup.auto.keepLabel')}
          </label>
          <select
            id={keepId}
            className={selectClassName}
            value={backup.keep}
            onChange={(event) => change({ keep: Number(event.target.value) })}
          >
            {choices(KEEP, backup.keep).map((count) => (
              <option key={count} value={count}>
                {t('backup.auto.keep', { count })}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <p className="text-muted-foreground text-xs">{t('backup.auto.where')}</p>
    </div>
  );
}
