import type { Session } from '../schemas/history';
import { type LocalDate, localDateOf, minuteOfDay } from '../time/local-date';

export type SessionEvent =
  | { type: 'start'; at: number; timeZone: string }
  | { type: 'snooze'; at: number }
  | { type: 'skip'; at: number }
  | { type: 'complete'; at: number; stepsDone: number; activeSeconds: number }
  | { type: 'abandon'; at: number; stepsDone: number; activeSeconds: number }
  | { type: 'miss'; at: number };

export type SessionEventResult =
  { ok: true; session: Session; changed: boolean } | { ok: false; error: 'invalidTransition' };

const FINAL: ReadonlySet<Session['status']> = new Set(['completed', 'partial', 'skipped', 'missed', 'abandoned']);

/** A break counts for the goal, the streak and combos when at least half of its steps are done. */
export function isCounted(stepsDone: number, stepsTotal: number): boolean {
  return stepsDone > 0 && stepsDone * 2 >= stepsTotal;
}

export interface NewSession {
  id: string;
  deviceId: string;
  programId: string | null;
  trigger: Session['trigger'];
  stepsTotal: number;
  now: number;
  timeZone: string;
}

/** A reminder creates a pending session; a break started by hand is in progress at once. */
export function createSession(input: NewSession): Session {
  const { now, timeZone } = input;
  const base = {
    id: input.id,
    deviceId: input.deviceId,
    programId: input.programId,
    trigger: input.trigger,
    snoozeCount: 0,
    localDate: localDateOf(now, timeZone) as LocalDate,
    tz: timeZone,
    stepsTotal: input.stepsTotal,
    stepsDone: 0,
    activeSeconds: 0,
    counted: false,
    xp: null,
    createdAt: now,
    updatedAt: now,
  };
  return input.trigger === 'reminder'
    ? { ...base, status: 'pending', remindedAt: now }
    : { ...base, status: 'in-progress', startedAt: now, startMinute: minuteOfDay(now, timeZone) };
}

const clampSteps = (session: Session, stepsDone: number) => Math.max(0, Math.min(session.stepsTotal, stepsDone));

/**
 * Apply an answer to a session (docs/DATA_MODEL.md §5 state machine). Repeating the answer that
 * produced the current state is a no-op (`changed: false`), so retried commands are harmless.
 */
export function applySessionEvent(session: Session, event: SessionEvent): SessionEventResult {
  const done = (next: Session): SessionEventResult => ({ ok: true, session: next, changed: true });
  const same: SessionEventResult = { ok: true, session, changed: false };
  const invalid: SessionEventResult = { ok: false, error: 'invalidTransition' };
  const updatedAt = Math.max(event.at, session.updatedAt);

  switch (event.type) {
    case 'start':
      if (session.status === 'in-progress') {
        return same;
      }
      if (session.status !== 'pending') {
        return invalid;
      }
      // The break belongs to the day it is done.
      return done({
        ...session,
        status: 'in-progress',
        startedAt: event.at,
        startMinute: minuteOfDay(event.at, event.timeZone),
        localDate: localDateOf(event.at, event.timeZone),
        tz: event.timeZone,
        updatedAt,
      });
    case 'snooze':
      return session.status === 'pending'
        ? done({ ...session, snoozeCount: Math.min(100, session.snoozeCount + 1), updatedAt })
        : invalid;
    case 'skip':
      if (session.status === 'skipped') {
        return same;
      }
      return session.status === 'pending'
        ? done({ ...session, status: 'skipped', endedAt: event.at, updatedAt })
        : invalid;
    case 'miss':
      if (session.status === 'missed') {
        return same;
      }
      return session.status === 'pending' ? done({ ...session, status: 'missed', updatedAt }) : invalid;
    case 'complete':
    case 'abandon': {
      if (FINAL.has(session.status)) {
        return session.status === 'skipped' || session.status === 'missed' ? invalid : same;
      }
      if (session.status !== 'in-progress') {
        return invalid;
      }
      const stepsDone = clampSteps(session, event.stepsDone);
      const counted = isCounted(stepsDone, session.stepsTotal);
      // Finished with everything done, finished or stopped with part of it, or nothing worth keeping.
      const status =
        event.type === 'complete' && stepsDone === session.stepsTotal
          ? 'completed'
          : counted || (event.type === 'complete' && stepsDone > 0)
            ? 'partial'
            : 'abandoned';
      return done({
        ...session,
        status,
        stepsDone,
        activeSeconds: Math.max(0, Math.min(86_400, Math.round(event.activeSeconds))),
        counted,
        endedAt: event.at,
        updatedAt,
      });
    }
    default:
      return invalid;
  }
}
