import { backupFileName } from '@/core/backup/encode';
import { systemClock } from '@/core/time/clock';
import { localDateOf } from '@/core/time/local-date';
import { backupChunks } from '@/db/read/backup';
import { textToGzip } from '@/platform/files';
import { appVersion } from '@/platform/runtime';
import { pageStore } from '@/ui/database';

export interface BackupFile {
  file: Blob;
  fileName: string;
  /** The instant the backup covers up to (`data.until`). */
  until: number;
}

/**
 * A backup file built by the page from its read-only connection, a page of rows at a time
 * (docs/JSON_FORMAT.md §5–6). A safety backup is a full one, named so it stands out.
 */
export async function buildBackupFile(options: {
  kind: 'full' | 'incremental';
  since: number | null;
  safety?: boolean;
}): Promise<BackupFile> {
  const now = Date.now();
  const chunks = backupChunks(await pageStore(), {
    kind: options.kind,
    since: options.since,
    now,
    appVersion: appVersion(),
  });
  const file = await textToGzip(chunks);
  const fileName = backupFileName(
    localDateOf(now, systemClock.timeZone()),
    options.safety ? 'safety-backup' : 'backup',
  );
  return { file, fileName, until: now };
}
