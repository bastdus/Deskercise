/**
 * Reminder and backup options that are no longer settings (D79): one sensible value for everyone,
 * so Settings only asks what really differs from person to person.
 */
export const REMINDER_OPTIONS = {
  /** "Remind me in 10 min". */
  snoozeMinutes: 10,
  /** Idle this long, the computer counts as away (`idle.setDetectionInterval`). */
  idleThresholdMinutes: 5,
  /** Reminders a day at most, whatever the goal. */
  maxPerDay: 24,
  /** Sessions open in a small window. */
  openIn: 'window',
  /** Notifications close on their own. */
  requireInteraction: false,
} as const;

export const BACKUP_OPTIONS = {
  /** Automatic backups, once a week. */
  everyDays: 7,
  /** Automatic backup files kept in Downloads/Deskercise. */
  keep: 5,
  /** Backups are gzipped. */
  compress: true,
} as const;

/** Months of detailed history kept before days are rolled up. */
export const DETAIL_MONTHS = 12;
