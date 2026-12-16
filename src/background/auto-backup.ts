import { autoBackupDue, pruneAutoBackups } from '@/core/backup/auto';
import { backupFileName } from '@/core/backup/encode';
import { BACKUP_OPTIONS } from '@/core/schedule/options';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import { localDateOf } from '@/core/time/local-date';
import { getMeta, getMetaValues, setMeta } from '@/db/meta';
import { backupChunks } from '@/db/read/backup';
import { openReadStore } from '@/db/read/store';
import type { DeskerciseDb } from '@/db/schema';
import type { BackupDownloads } from '@/platform/downloads';
import { textToFile } from '@/platform/files';
import type { IdleState } from '@/platform/reminders';
import type { BackgroundContext } from './context';

/** Automatic backups go into their own folder of Downloads, so the user finds them together. */
export const AUTO_BACKUP_FOLDER = 'Deskercise';
/** The user counts as at the computer if active within this many seconds. */
const ACTIVE_SECONDS = 5 * 60;

export const RECORD_BACKUP_TABLES = ['meta', 'milestones', 'achievements'] as const;

/**
 * A backup file was saved, covering data up to `until`: remember when (never in the future,
 * never backwards), and unlock the one-time "First backup" badge (0 XP). Runs inside a write
 * unit holding `RECORD_BACKUP_TABLES`.
 */
export async function recordBackup(
  db: DeskerciseDb,
  { until, now, timeZone }: { until: number; now: number; timeZone: string },
): Promise<{ firstBackup: boolean; lastBackupAt: number }> {
  const previous = (await getMeta(db, 'lastBackupAt')) ?? 0;
  const lastBackupAt = Math.max(previous, Math.min(until, now));
  await setMeta(db, 'lastBackupAt', lastBackupAt);
  if (await db.milestones.get('first-backup')) {
    return { firstBackup: false, lastBackupAt };
  }
  await db.milestones.put({ id: 'first-backup', at: now });
  if (!(await db.achievements.get('first-backup'))) {
    await db.achievements.put({
      id: 'first-backup',
      unlockedAt: now,
      localDate: localDateOf(now, timeZone),
      deviceId: (await getMeta(db, 'deviceId')) ?? '',
    });
  }
  return { firstBackup: true, lastBackupAt };
}

export type AutoBackupOutcome = 'saved' | 'not-due' | 'away' | 'failed' | 'busy';

export interface AutoBackupDeps {
  downloads: BackupDownloads;
  idleState: (thresholdSeconds: number) => Promise<IdleState>;
  appVersion: string;
}

/**
 * The `backup` alarm's work (docs/STORAGE.md §11): when a backup is due and the user is at the
 * computer, write a full backup the way the options page does, save it into Downloads/Deskercise,
 * then delete the automatic files beyond the last N. A failure waits a few hours to try again.
 */
export function createAutoBackup({ db, clock, commit, writable }: BackgroundContext, deps: AutoBackupDeps) {
  let running = false;

  async function save(compress: boolean): Promise<{ downloadId: number; at: number }> {
    const now = clock.now();
    const store = await openReadStore(db.name, () => store.close());
    try {
      const chunks = backupChunks(store, { kind: 'full', since: null, now, appVersion: deps.appVersion });
      const file = await textToFile(chunks, { gzip: compress });
      const name = backupFileName(localDateOf(now, clock.timeZone()), compress);
      return { downloadId: await deps.downloads.save(file, `${AUTO_BACKUP_FOLDER}/${name}`), at: now };
    } finally {
      store.close();
    }
  }

  /** `force` skips the due and presence checks (the E2E builds' `dev.autoBackup`). */
  async function run({ force = false }: { force?: boolean } = {}): Promise<AutoBackupOutcome> {
    if (running) {
      return 'busy';
    }
    running = true;
    try {
      const settings = (await db.settings.get(SETTINGS_ROW_ID))?.backup;
      if (!settings) {
        return 'not-due';
      }
      const meta = await getMetaValues(db, ['lastBackupAt', 'autoBackupFailedAt']);
      const due = autoBackupDue({
        settings: { auto: settings.auto, everyDays: BACKUP_OPTIONS.everyDays },
        lastBackupAt: meta.lastBackupAt,
        lastFailureAt: meta.autoBackupFailedAt,
        hasHistory: (await db.sessions.count()) > 0 || (await db.dailySummaries.count()) > 0,
        now: clock.now(),
      });
      if (!(force || due)) {
        return 'not-due';
      }
      if (!force && (await deps.idleState(ACTIVE_SECONDS)) !== 'active') {
        return 'away';
      }
      await writable();
      let saved: { downloadId: number; at: number };
      try {
        saved = await save(BACKUP_OPTIONS.compress);
      } catch (error) {
        console.warn('Deskercise: automatic backup failed', error);
        await commit(['meta'], () => setMeta(db, 'autoBackupFailedAt', clock.now()));
        return 'failed';
      }
      const { result: removed } = await commit(RECORD_BACKUP_TABLES, async () => {
        await recordBackup(db, { until: saved.at, now: clock.now(), timeZone: clock.timeZone() });
        await db.meta.delete('autoBackupFailedAt');
        const files = pruneAutoBackups([...((await getMeta(db, 'autoBackups')) ?? []), saved], BACKUP_OPTIONS.keep);
        await setMeta(db, 'autoBackups', files.kept);
        return files.removed;
      });
      for (const file of removed) {
        await deps.downloads.remove(file.downloadId);
      }
      return 'saved';
    } finally {
      running = false;
    }
  }

  return { run };
}

export type AutoBackup = ReturnType<typeof createAutoBackup>;
