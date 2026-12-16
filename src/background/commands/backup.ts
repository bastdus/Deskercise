import { localDateOf } from '@/core/time/local-date';
import { getMeta, setMeta } from '@/db/meta';
import type { CommandHandlers } from '@/messaging/server';
import type { BackgroundContext } from '../context';

/**
 * A page saved a backup file: remember when (the next incremental backup starts there, Settings
 * shows "Last backup: …"), and unlock the one-time "First backup" badge (0 XP).
 */
export function backupHandlers({
  db,
  clock,
  commit,
  writable,
}: BackgroundContext): Pick<CommandHandlers, 'backup.recorded'> {
  return {
    'backup.recorded': async ({ until }, { opId }) => {
      await writable();
      const now = clock.now();
      const { result, writeSeq } = await commit(
        ['meta', 'milestones', 'achievements'],
        async () => {
          // Never in the future, never backwards: a stale page cannot move the date back.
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
              localDate: localDateOf(now, clock.timeZone()),
              deviceId: (await getMeta(db, 'deviceId')) ?? '',
            });
          }
          return { firstBackup: true, lastBackupAt };
        },
        opId,
      );
      return { ...result, writeSeq };
    },
  };
}
