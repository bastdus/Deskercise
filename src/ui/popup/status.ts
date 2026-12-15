/** What the popup shows of the scheduler state (`storage.local` → `runtime`), read without Zod. */
export interface ReminderStatus {
  nextDueAt?: number;
  pausedUntil?: number;
  discreetUntil?: number;
}

const instant = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;

export function readReminderStatus(raw: unknown): ReminderStatus {
  if (typeof raw !== 'object' || raw === null) {
    return {};
  }
  const record = raw as Record<string, unknown>;
  const status: ReminderStatus = {};
  for (const key of ['nextDueAt', 'pausedUntil', 'discreetUntil'] as const) {
    const value = instant(record[key]);
    if (value !== undefined) {
      status[key] = value;
    }
  }
  return status;
}

/** "14:25" today, "Wed 09:45" on another day. */
export function formatWhen(locale: string, at: number, now: number, timeZone?: string): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const sameDay = day.format(at) === day.format(now);
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    ...(sameDay ? {} : { weekday: 'short' }),
  }).format(at);
}
