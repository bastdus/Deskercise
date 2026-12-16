import { Archive } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BACKUP_OPTIONS } from '@/core/schedule/options';
import { daysBetween, localDateOf } from '@/core/time/local-date';
import { readSettings } from '@/db/read/settings';
import { Button } from '@/ui/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';
import { useCommand } from '@/ui/hooks/use-command';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { downloadBlob } from '@/ui/lib/download';
import { AutoBackupSettings } from './AutoBackupSettings';
import { buildBackupFile, pageTimeZone } from './backup-file';
import { RestoreSection } from './RestoreSection';

type Kind = 'full' | 'incremental';
type Status = { tone: 'busy' | 'ok' | 'error'; text: string };

/** "today", "yesterday", "3 days ago", "2 months ago". */
function ago(instant: number, locale: string): string {
  const days = daysBetween(localDateOf(instant, pageTimeZone()), localDateOf(Date.now(), pageTimeZone()));
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  return days < 60 ? format.format(-days, 'day') : format.format(-Math.round(days / 30), 'month');
}

function megabytes(bytes: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 }).format(
    Math.max(bytes / 1_048_576, 0.1),
  );
}

/**
 * Download a backup of everything (docs/JSON_FORMAT.md §5). The page builds the file itself from
 * its read-only connection, a page of rows at a time, then tells the background it was saved.
 */
export function BackupCard() {
  const { t, i18n } = useTranslation();
  const { run } = useCommand();
  const [status, setStatus] = useState<Status>();
  const data = useDbQuery(
    ['meta', 'settings'],
    async (store) => {
      const [last, failed, settings] = await Promise.all([
        store.get<{ value: number }>('meta', 'lastBackupAt'),
        store.get<{ value: number }>('meta', 'autoBackupFailedAt'),
        readSettings(store),
      ]);
      return {
        lastBackupAt: last?.value,
        autoFailedAt: settings?.backup.auto ? failed?.value : undefined,
        compress: BACKUP_OPTIONS.compress,
      };
    },
    [],
  );
  const busy = status?.tone === 'busy';

  const download = async (kind: Kind) => {
    if (!data) {
      return;
    }
    setStatus({ tone: 'busy', text: t('backup.preparing') });
    try {
      const since = kind === 'incremental' ? (data.lastBackupAt ?? null) : null;
      const { file, fileName, until } = await buildBackupFile({ kind, since, compress: data.compress });
      await downloadBlob(fileName, file);
      await run('backup.recorded', { kind, until });
      setStatus({ tone: 'ok', text: t('backup.saved', { fileName, size: megabytes(file.size, i18n.language) }) });
    } catch (error) {
      console.error('Deskercise: backup failed', error);
      setStatus({ tone: 'error', text: t('backup.failed') });
    }
  };

  return (
    <Card id="backup" className="scroll-mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Archive aria-hidden="true" className="size-4 text-primary" />
          {t('backup.title')}
        </CardTitle>
        <CardDescription>{t('backup.description')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3">
        <p className="text-sm">
          {data?.lastBackupAt === undefined
            ? t('backup.never')
            : t('backup.last', { when: ago(data.lastBackupAt, i18n.language) })}
        </p>
        {data?.autoFailedAt === undefined ? null : (
          <p className="text-destructive text-sm">
            {t('backup.auto.failed', { when: ago(data.autoFailedAt, i18n.language) })}
          </p>
        )}
        <AutoBackupSettings />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!data || busy} onClick={() => void download('full')}>
            {t('backup.download')}
          </Button>
          {data?.lastBackupAt === undefined ? null : (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void download('incremental')}>
              {t('backup.downloadChanges')}
            </Button>
          )}
        </div>
        <p
          role="status"
          className={status?.tone === 'error' ? 'text-destructive text-sm' : 'text-muted-foreground text-sm'}
        >
          {status?.text}
        </p>
        <RestoreSection />
      </CardContent>
    </Card>
  );
}
