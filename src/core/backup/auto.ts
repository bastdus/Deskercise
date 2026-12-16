/** Automatic backups (docs/STORAGE.md §11): when one is due, which files to delete, the reminder. */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** After a failed automatic backup, wait this long before trying again. */
export const AUTO_BACKUP_RETRY_MS = 6 * HOUR;
/** "Not now" on the reminder hides it this long. */
export const BACKUP_REMINDER_SNOOZE_MS = 7 * DAY;

/** A file an automatic backup saved: its download id, to delete it once N newer ones exist. */
export interface AutoBackupFile {
  downloadId: number;
  at: number;
}

export interface AutoBackupState {
  settings: { auto: boolean; everyDays: number };
  /** The latest backup of any kind, manual ones included. */
  lastBackupAt: number | undefined;
  lastFailureAt: number | undefined;
  /** No break recorded yet: nothing worth a file. */
  hasHistory: boolean;
  now: number;
}

export function autoBackupDue(state: AutoBackupState): boolean {
  if (!(state.settings.auto && state.hasHistory)) {
    return false;
  }
  if (state.lastFailureAt !== undefined && state.now - state.lastFailureAt < AUTO_BACKUP_RETRY_MS) {
    return false;
  }
  return state.lastBackupAt === undefined || state.now - state.lastBackupAt >= state.settings.everyDays * DAY;
}

/** The files to keep and the ones to delete, oldest first, so that `keep` remain. */
export function pruneAutoBackups(
  files: readonly AutoBackupFile[],
  keep: number,
): { kept: AutoBackupFile[]; removed: AutoBackupFile[] } {
  const sorted = [...files].sort((a, b) => a.at - b.at);
  const cut = Math.max(sorted.length - keep, 0);
  return { kept: sorted.slice(cut), removed: sorted.slice(0, cut) };
}

/** What the user chose on the "automatic backups are off" reminder. */
export interface BackupReminder {
  snoozedUntil?: number;
  never?: boolean;
}

/** The reminder shows while automatic backups are off, at most once a week, unless refused for good. */
export function backupReminderDue(auto: boolean, reminder: BackupReminder | undefined, now: number): boolean {
  if (auto || reminder?.never) {
    return false;
  }
  return reminder?.snoozedUntil === undefined || now >= reminder.snoozedUntil;
}
