import type { AutoBackupFile, BackupReminder } from '@/core/backup/auto';
import type { DeskerciseDb } from './schema';

/** A command already applied, so a retried message returns the same result (docs/ARCHITECTURE.md §7). */
export interface RecentOp {
  opId: string;
  result: unknown;
}

export const RECENT_OPS_LIMIT = 200;

/** Shown once after the app restored data from the mirror, until the user dismisses it. */
export interface RecoveryNotice {
  kind: 'evicted' | 'partial-loss';
  at: number;
}

/** Typed values of the `meta` table. */
export interface MetaValues {
  deviceId: string;
  /** Device ids this browser used before a data loss started a new epoch. */
  previousDeviceIds: string[];
  installedAt: number;
  writeSeq: number;
  seedVersion: string;
  recentOps: RecentOp[];
  restoredFromMirrorAt: number;
  recoveryNotice: RecoveryNotice;
  lastBackupAt: number;
  /** Files the automatic backups saved, to keep only the last N (docs/STORAGE.md §11). */
  autoBackups: AutoBackupFile[];
  /** The last automatic backup that failed; cleared by the next one that works. */
  autoBackupFailedAt: number;
  /** The user's answer to "automatic backups are off". */
  backupReminder: BackupReminder;
  /** Set on a fresh install until the welcome in the popup is finished (D68). */
  onboardingPending: true;
}

export type MetaKey = keyof MetaValues;

export async function getMeta<K extends MetaKey>(db: DeskerciseDb, key: K): Promise<MetaValues[K] | undefined> {
  const row = await db.meta.get(key);
  return row?.value as MetaValues[K] | undefined;
}

export async function getMetaValues<K extends MetaKey>(
  db: DeskerciseDb,
  keys: readonly K[],
): Promise<Partial<Pick<MetaValues, K>>> {
  const rows = await db.meta.bulkGet([...keys]);
  const values: Partial<Pick<MetaValues, K>> = {};
  rows.forEach((row, index) => {
    const key = keys[index];
    if (row && key !== undefined) {
      values[key] = row.value as MetaValues[K];
    }
  });
  return values;
}

export async function setMeta<K extends MetaKey>(db: DeskerciseDb, key: K, value: MetaValues[K]): Promise<void> {
  await db.meta.put({ key, value });
}
