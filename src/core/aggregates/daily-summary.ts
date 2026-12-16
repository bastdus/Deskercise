import type { ExerciseLog, Session } from '../schemas/history';
import { type DailySummary, LEGACY_SUMMARY_FIELDS } from '../schemas/summary';

export interface SummaryInput {
  localDate: string;
  deviceId: string;
  /** Every session of this date and device. */
  sessions: readonly Session[];
  /** The exercise logs of those sessions. */
  logs: readonly ExerciseLog[];
  /** Today's goal and day type, kept from the first counted session (docs/GAMIFICATION.md §5.1). */
  goal: number;
  workday: boolean;
  previous: DailySummary | undefined;
  now: number;
}

const FINISHED = new Set<Session['status']>(['completed', 'partial', 'abandoned']);

/** The same record with its keys sorted: a summary's JSON must not depend on the order of its rows. */
function sorted<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** JSON with object keys sorted at every level. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner !== null && typeof inner === 'object' && !Array.isArray(inner)
      ? sorted(inner as Record<string, unknown>)
      : inner,
  );
}

/**
 * The daily summary, rebuilt from the day's detailed rows (a few dozen at most): the same rows
 * always give the same counts, so writing twice is harmless.
 */
export function buildDailySummary(input: SummaryInput): DailySummary {
  const { sessions, logs, previous } = input;
  const done = logs.filter((log) => log.status === 'done');
  const counted = sessions.filter((session) => session.counted);
  const keepSnapshot = previous !== undefined && previous.counted > 0;
  return {
    localDate: input.localDate,
    deviceId: input.deviceId,
    reminders: sessions.filter((session) => session.trigger === 'reminder').length,
    completed: sessions.filter((session) => session.status === 'completed').length,
    partial: sessions.filter((session) => session.status === 'partial').length,
    skipped: sessions.filter((session) => session.status === 'skipped').length,
    missed: sessions.filter((session) => session.status === 'missed').length,
    manual: sessions.filter((session) => session.trigger === 'manual' && FINISHED.has(session.status)).length,
    counted: counted.length,
    exercisesDone: done.length,
    activeSeconds: sessions.reduce(
      (sum, session) => sum + (FINISHED.has(session.status) ? session.activeSeconds : 0),
      0,
    ),
    sessionXp: sessions.reduce((sum, session) => sum + (session.xp?.total ?? 0), 0),
    goalSnapshot: keepSnapshot ? previous.goalSnapshot : Math.min(16, Math.max(1, input.goal)),
    workdaySnapshot: previous?.workdaySnapshot ?? input.workday,
    detail: 'live',
    revision: (previous?.revision ?? 0) + 1,
    updatedAt: Math.max(input.now, (previous?.updatedAt ?? 0) + 1),
  };
}

/** Not counts: the bookkeeping, and the detail fields older summaries still hold (D78). */
const NOT_COUNTS = new Set<string>(['revision', 'updatedAt', ...LEGACY_SUMMARY_FIELDS]);

/**
 * True when nothing a summary counts has changed (so the write can be skipped), whatever the
 * order of its keys. An older summary is not rewritten only to drop its detail fields.
 */
export function sameCounts(a: DailySummary, b: DailySummary): boolean {
  const counts = (summary: DailySummary) =>
    canonical(Object.fromEntries(Object.entries(summary).filter(([key]) => !NOT_COUNTS.has(key))));
  return counts(a) === counts(b);
}
