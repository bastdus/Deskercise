import { BACKUP_REMINDER_SNOOZE_MS } from '@/core/backup/auto';
import { setMeta } from '@/db/meta';
import type { CommandHandlers } from '@/messaging/server';
import { CommandFailure } from '@/messaging/server';
import { type AutoBackup, RECORD_BACKUP_TABLES, recordBackup } from '../auto-backup';
import type { BackupImport } from '../backup-import';

type BackupCommands =
  | 'backup.recorded'
  | 'backup.reminder'
  | 'dev.autoBackup'
  | 'import.begin'
  | 'import.batch'
  | 'import.commit'
  | 'import.cancel';

import type { BackgroundContext } from '../context';

/**
 * A page saved a backup file: remember when (the next incremental backup starts there, Settings
 * shows "Last backup: …"), and unlock the one-time "First backup" badge (0 XP).
 */
export function backupHandlers(
  { db, clock, commit, writable }: BackgroundContext,
  {
    imports,
    autoBackup,
    afterImport,
  }: { imports: BackupImport; autoBackup: AutoBackup; afterImport: () => Promise<void> },
  options: { devCommands: boolean },
): Pick<CommandHandlers, BackupCommands> {
  return {
    'import.begin': async (payload, { opId }) => {
      await writable();
      const { result, writeSeq } = await imports.begin(payload, opId);
      return { jobId: result, writeSeq };
    },
    'import.batch': async ({ jobId, ...batch }, { opId }) => {
      await writable();
      const { result, writeSeq } = await imports.mergeBatch(jobId, batch, opId);
      return { ...result, writeSeq };
    },
    'import.commit': async ({ jobId }, { opId }) => {
      await writable();
      const { result, writeSeq } = await imports.finish(jobId, 'done', opId);
      await afterImport();
      return { ...result, writeSeq };
    },
    'import.cancel': async ({ jobId }, { opId }) => {
      await writable();
      const { result, writeSeq } = await imports.finish(jobId, 'cancelled', opId);
      await afterImport();
      return { ...result, writeSeq };
    },
    'backup.recorded': async ({ until }, { opId }) => {
      await writable();
      const { result, writeSeq } = await commit(
        RECORD_BACKUP_TABLES,
        () => recordBackup(db, { until, now: clock.now(), timeZone: clock.timeZone() }),
        opId,
      );
      return { ...result, writeSeq };
    },
    'backup.reminder': async ({ answer }, { opId }) => {
      await writable();
      const now = clock.now();
      const { writeSeq } = await commit(
        ['meta'],
        () =>
          setMeta(
            db,
            'backupReminder',
            answer === 'never' ? { never: true } : { snoozedUntil: now + BACKUP_REMINDER_SNOOZE_MS },
          ),
        opId,
      );
      return { writeSeq };
    },
    'dev.autoBackup': async () => {
      if (!options.devCommands) {
        throw new CommandFailure({ code: 'invalid', messageKey: 'errors.invalidRequest' });
      }
      return { outcome: await autoBackup.run({ force: true }) };
    },
  };
}
