import { InstantSchema, UuidSchema } from './primitives';
import { z } from './zod';

/**
 * Scheduler state kept in `storage.local` under `runtime` (docs/STORAGE.md): volatile but it
 * must survive service-worker restarts. Losing it is harmless: reminders start over one interval
 * after the next start.
 */
export const RuntimeStateSchema = z.object({
  v: z.literal(1),
  /** Browser start, or return from an absence as long as an interval: reminders wait one interval after it. */
  activeSince: InstantSchema.optional(),
  /** When the computer went idle or locked, while it is: how long the absence lasts decides what the return does. */
  awaySince: InstantSchema.optional(),
  lastRemindedAt: InstantSchema.optional(),
  /** End of the last answered break (done, skipped or abandoned). */
  lastBreakEndAt: InstantSchema.optional(),
  /** When the user started their day (D81): reminders only come on the day it falls on. */
  dayStartedAt: InstantSchema.optional(),
  /** "Pause for today": no reminders before this instant. */
  pausedUntil: InstantSchema.optional(),
  /** The reminder waiting for an answer, and when a snoozed one comes back. */
  pendingSessionId: UuidSchema.optional(),
  snoozedUntil: InstantSchema.optional(),
  /** When the `reminder` alarm is set, for the popup. */
  nextDueAt: InstantSchema.optional(),
  /** Monotonic guard against clocks moving backwards (docs/ARCHITECTURE.md §5). */
  lastSeenNow: InstantSchema.optional(),
});
export type RuntimeState = z.infer<typeof RuntimeStateSchema>;

export const EMPTY_RUNTIME: RuntimeState = { v: 1 };

/** Read stored runtime state; anything unreadable starts over (it is only scheduling state). */
export function parseRuntimeState(raw: unknown): RuntimeState {
  const result = RuntimeStateSchema.safeParse(raw);
  return result.success ? result.data : EMPTY_RUNTIME;
}
