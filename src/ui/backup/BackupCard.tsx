import { Archive } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { backupFileName } from '@/core/backup/encode';
import { daysBetween, localDateOf } from '@/core/time/local-date';
import { backupChunks } from '@/db/read/backup';
import { readSettings } from '@/db/read/settings';
import { textToFile } from '@/platform/files';
import { appVersion } from '@/platform/runtime';
import { Button } from '@/ui/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';
import { pageStore } from '@/ui/database';
import { useCommand } from '@/ui/hooks/use-command';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { downloadBlob } from '@/ui/lib/download';
import { RestoreSection } from './RestoreSection';

type Kind = 'full' | 'incremental';
type Status = { tone: 'busy' | 'ok' | 'error'; text: string };

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** "today", "yesterday", "3 days ago", "2 months ago". */
function ago(instant: number, locale: string): string {
  const days = daysBetween(localDateOf(instant, timeZone()), localDateOf(Date.now(), timeZone()));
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
      const [last, settings] = await Promise.all([
        store.get<{ value: number }>('meta', 'lastBackupAt'),
        readSettings(store),
      ]);
      return { lastBackupAt: last?.value, compress: settings?.backup.compress ?? true };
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
      const now = Date.now();
      const since = kind === 'incremental' ? (data.lastBackupAt ?? null) : null;
      const chunks = backupChunks(await pageStore(), { kind, since, now, appVersion: appVersion() });
      const file = await textToFile(chunks, { gzip: data.compress });
      const fileName = backupFileName(localDateOf(now, timeZone()), data.compress);
      downloadBlob(fileName, file);
      await run('backup.recorded', { kind, until: now });
      setStatus({ tone: 'ok', text: t('backup.saved', { fileName, size: megabytes(file.size, i18n.language) }) });
    } catch (error) {
      console.error('Deskercise: backup failed', error);
      setStatus({ tone: 'error', text: t('backup.failed') });
    }
  };

  return (
    <Card>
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
