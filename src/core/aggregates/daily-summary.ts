import type { ExerciseLog, Session } from '../schemas/history';
import type { BodyZone } from '../schemas/primitives';
import type { DailySummary } from '../schemas/summary';

export interface SummaryInput {
  localDate: string;
  deviceId: string;
  /** Every session of this date and device. */
  sessions: readonly Session[];
  /** The exercise logs of those sessions. */
  logs: readonly ExerciseLog[];
  /** Today's goal and day type, kept from the first counted break (docs/GAMIFICATION.md §6.1). */
  goal: number;
  workday: boolean;
  previous: DailySummary | undefined;
  now: number;
}

const FINISHED = new Set<Session['status']>(['completed', 'partial', 'abandoned']);

/**
 * The daily summary, rebuilt from the day's detailed rows (a few dozen at most): the same rows
 * always give the same counts, so writing twice is harmless.
 */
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

export function buildDailySummary(input: SummaryInput): DailySummary {
  const { sessions, logs, previous } = input;
  const done = logs.filter((log) => log.status === 'done');
  const counted = sessions.filter((session) => session.counted);
  const started = sessions.flatMap((session) => (session.startMinute === undefined ? [] : [session.startMinute]));
  const logsBySession = new Map<string, ExerciseLog[]>();
  for (const log of done) {
    logsBySession.set(log.sessionId, [...(logsBySession.get(log.sessionId) ?? []), log]);
  }

  const byZone: DailySummary['byZone'] = {};
  const byExercise: DailySummary['byExercise'] = {};
  const byTag: DailySummary['byTag'] = {};
  for (const log of done) {
    const reps = log.measure.kind === 'reps' ? log.measure.reps : 0;
    const zone = byZone[log.zone as BodyZone] ?? { count: 0, seconds: 0 };
    byZone[log.zone as BodyZone] = { count: zone.count + 1, seconds: zone.seconds + log.activeSeconds };
    const exercise = byExercise[log.exerciseId] ?? { count: 0, reps: 0, seconds: 0, bestRepsInSession: 0 };
    byExercise[log.exerciseId] = {
      count: exercise.count + 1,
      reps: exercise.reps + reps,
      seconds: exercise.seconds + log.activeSeconds,
      bestRepsInSession: Math.max(exercise.bestRepsInSession, reps),
    };
    for (const tag of log.tags) {
      const stat = byTag[tag] ?? { count: 0, reps: 0 };
      byTag[tag] = { count: stat.count + 1, reps: stat.reps + reps };
    }
  }
  const byProgram: DailySummary['byProgram'] = {};
  for (const session of counted) {
    if (session.programId) {
      byProgram[session.programId] = (byProgram[session.programId] ?? 0) + 1;
    }
  }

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
    quickReflexes: sessions.filter((session) => (session.xp?.reflex ?? 0) > 0).length,
    maxCombo: sessions.reduce((max, session) => Math.max(max, session.comboIndex ?? 0), 0),
    discreetBreaks: counted.filter((session) => {
      const sessionLogs = logsBySession.get(session.id) ?? [];
      return sessionLogs.length > 0 && sessionLogs.every((log) => log.discreet);
    }).length,
    ...(started.length > 0 ? { firstStartMinute: Math.min(...started), lastStartMinute: Math.max(...started) } : {}),
    byZone: sorted(byZone),
    byExercise: sorted(byExercise),
    byProgram: sorted(byProgram),
    byTag: sorted(byTag),
    goalSnapshot: keepSnapshot ? previous.goalSnapshot : Math.min(16, Math.max(1, input.goal)),
    workdaySnapshot: previous?.workdaySnapshot ?? input.workday,
    detail: 'live',
    revision: (previous?.revision ?? 0) + 1,
    updatedAt: Math.max(input.now, (previous?.updatedAt ?? 0) + 1),
  };
}

/**
 * True when nothing a summary counts has changed (so the write can be skipped), whatever the
 * order of the keys in its records.
 */
export function sameCounts(a: DailySummary, b: DailySummary): boolean {
  const strip = ({ revision: _r, updatedAt: _u, ...rest }: DailySummary) => canonical(rest);
  return strip(a) === strip(b);
}
