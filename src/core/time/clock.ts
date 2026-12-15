/**
 * The only source of time for business logic.
 *
 * Core code never calls `Date.now()` or `new Date()` directly: it receives a `Clock`
 * (or explicit `now` / `timeZone` values). This keeps every rule deterministic and lets
 * tests travel through days, DST changes and time-zone jumps.
 */
export interface Clock {
  /** Current instant in epoch milliseconds. */
  now(): number;
  /** Current IANA time zone, e.g. `"Europe/Paris"`. */
  timeZone(): string;
}

/** The real clock, used by the extension at runtime. */
export const systemClock: Clock = {
  now: () => Date.now(),
  timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
};

/** A clock you can move by hand. Meant for tests and the dev-only clock command. */
export interface ManualClock extends Clock {
  set(instant: number): void;
  advance(milliseconds: number): void;
  setTimeZone(timeZone: string): void;
}

export function createManualClock(start: number, timeZone = 'UTC'): ManualClock {
  assertValidInstant(start);
  assertValidTimeZone(timeZone);
  let current = start;
  let zone = timeZone;
  return {
    now: () => current,
    timeZone: () => zone,
    set(instant) {
      assertValidInstant(instant);
      current = instant;
    },
    advance(milliseconds) {
      assertValidInstant(current + milliseconds);
      current += milliseconds;
    },
    setTimeZone(nextZone) {
      assertValidTimeZone(nextZone);
      zone = nextZone;
    },
  };
}

function assertValidInstant(instant: number): void {
  if (!Number.isSafeInteger(instant) || instant < 0) {
    throw new RangeError(`Invalid instant: ${instant}`);
  }
}

function assertValidTimeZone(timeZone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
  } catch {
    throw new RangeError(`Invalid time zone: ${timeZone}`);
  }
}
