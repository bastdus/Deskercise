import { describe, expect, it } from 'vitest';
import {
  AUTO_BACKUP_RETRY_MS,
  autoBackupDue,
  BACKUP_REMINDER_SNOOZE_MS,
  backupReminderDue,
  pruneAutoBackups,
} from './auto';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const base = {
  settings: { auto: true, everyDays: 7 },
  lastBackupAt: undefined,
  lastFailureAt: undefined,
  hasHistory: true,
  now: NOW,
};

describe('automatic backups', () => {
  it('are due once the interval has passed since any backup, and only with some history', () => {
    expect(autoBackupDue(base)).toBe(true);
    expect(autoBackupDue({ ...base, hasHistory: false })).toBe(false);
    expect(autoBackupDue({ ...base, settings: { auto: false, everyDays: 7 } })).toBe(false);
    expect(autoBackupDue({ ...base, lastBackupAt: NOW - 6 * DAY })).toBe(false);
    expect(autoBackupDue({ ...base, lastBackupAt: NOW - 7 * DAY })).toBe(true);
    expect(autoBackupDue({ ...base, settings: { auto: true, everyDays: 1 }, lastBackupAt: NOW - DAY })).toBe(true);
  });

  it('wait a few hours after a failure before trying again', () => {
    expect(autoBackupDue({ ...base, lastFailureAt: NOW - AUTO_BACKUP_RETRY_MS + 1 })).toBe(false);
    expect(autoBackupDue({ ...base, lastFailureAt: NOW - AUTO_BACKUP_RETRY_MS })).toBe(true);
  });

  it('keep the newest files and delete the oldest', () => {
    const files = [3, 1, 4, 2].map((at) => ({ downloadId: at * 10, at }));
    expect(pruneAutoBackups(files, 2)).toEqual({
      kept: [
        { downloadId: 30, at: 3 },
        { downloadId: 40, at: 4 },
      ],
      removed: [
        { downloadId: 10, at: 1 },
        { downloadId: 20, at: 2 },
      ],
    });
    expect(pruneAutoBackups(files, 5).removed).toEqual([]);
  });
});

describe('the reminder when automatic backups are off', () => {
  it('shows until snoozed for a week or refused for good', () => {
    expect(backupReminderDue(true, undefined, NOW)).toBe(false);
    expect(backupReminderDue(false, undefined, NOW)).toBe(true);
    expect(backupReminderDue(false, { snoozedUntil: NOW + BACKUP_REMINDER_SNOOZE_MS }, NOW)).toBe(false);
    expect(backupReminderDue(false, { snoozedUntil: NOW }, NOW)).toBe(true);
    expect(backupReminderDue(false, { never: true }, NOW)).toBe(false);
  });
});
