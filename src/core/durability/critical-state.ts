import { progressCounters } from '../aggregates/totals';
import type { CarryOverMap, StreakState, Totals } from '../schemas/aggregates';
import { type CriticalState, CriticalStateSchema, MAX_DEVICES } from '../schemas/critical-state';
import type { Settings } from '../schemas/settings';
import { addDays, daysBetween, type LocalDate } from '../time/local-date';
import { unionSorted } from './crdt';

/** Days of activity kept in the mirror: enough to rebuild a recent streak on a fresh install. */
export const ACTIVITY_DAYS = 120;

export interface ActivityBits {
  anchor: LocalDate;
  bits: string;
}

/** Encode active days as hex: bit `i` is `anchor - i` days. Older days are dropped. */
export function encodeActivity(activeDates: Iterable<LocalDate>, anchor: LocalDate): ActivityBits {
  const nibbles = new Array<number>(ACTIVITY_DAYS / 4).fill(0);
  for (const date of activeDates) {
    const offset = daysBetween(date, anchor);
    if (offset >= 0 && offset < ACTIVITY_DAYS) {
      nibbles[offset >> 2] = (nibbles[offset >> 2] ?? 0) | (1 << (offset & 3));
    }
  }
  const bits = nibbles
    .map((nibble) => nibble.toString(16))
    .join('')
    .replace(/0+$/, '');
  return { anchor, bits };
}

/** Active days in ascending order. */
export function decodeActivity({ anchor, bits }: ActivityBits): LocalDate[] {
  const dates: LocalDate[] = [];
  for (let index = 0; index < bits.length; index++) {
    const nibble = Number.parseInt(bits.charAt(index), 16);
    for (let bit = 0; bit < 4; bit++) {
      if (nibble & (1 << bit)) {
        dates.push(addDays(anchor, -(index * 4 + bit)));
      }
    }
  }
  return dates.reverse();
}

/**
 * Device id that absorbs the smallest counters when more than {@link MAX_DEVICES} devices exist,
 * so the mirror stays within the storage quotas. It is not a valid UUIDv7, so no real device can
 * ever get it.
 */
export const OTHER_DEVICES_ID = '00000000-0000-4000-8000-000000000000';

/** Keep the largest counters (by XP) and fold the rest into {@link OTHER_DEVICES_ID}. */
export function capDevices(
  counters: Record<'xp' | 'breaks' | 'activeSeconds', Record<string, number>>,
): Record<'xp' | 'breaks' | 'activeSeconds', Record<string, number>> {
  const devices = Object.keys(counters.xp);
  if (devices.length <= MAX_DEVICES) {
    return counters;
  }
  const ranked = devices
    .filter((device) => device !== OTHER_DEVICES_ID)
    .sort((a, b) => (counters.xp[b] ?? 0) - (counters.xp[a] ?? 0) || a.localeCompare(b));
  const kept = new Set(ranked.slice(0, MAX_DEVICES - 1));
  const fold = (counter: Record<string, number>) => {
    const result: Record<string, number> = {};
    let others = 0;
    for (const [device, value] of Object.entries(counter)) {
      if (kept.has(device)) {
        result[device] = value;
      } else {
        others += value;
      }
    }
    result[OTHER_DEVICES_ID] = others;
    return result;
  };
  return { xp: fold(counters.xp), breaks: fold(counters.breaks), activeSeconds: fold(counters.activeSeconds) };
}

export interface CriticalStateInput {
  deviceId: string;
  writeSeq: number;
  now: number;
  today: LocalDate;
  totals: Totals;
  carryOver: CarryOverMap;
  streak: StreakState;
  /** Days with at least one counted break, from daily summaries and restored activity. */
  activeDates: Iterable<LocalDate>;
  badges: readonly string[];
  milestones: readonly string[];
  settings: Settings;
  lastBackupAt?: number | undefined;
}

/** The ~4 KB object written to `storage.local` after every committed write unit. */
export function buildCriticalState(input: CriticalStateInput): CriticalState {
  const counters = capDevices(progressCounters(input.totals, input.carryOver));
  const state: CriticalState = {
    v: 1,
    deviceId: input.deviceId,
    writeSeq: input.writeSeq,
    updatedAt: input.now,
    progress: counters,
    streak: {
      evaluatedThrough: input.streak.evaluatedThrough,
      current: input.streak.current,
      best: input.streak.best,
      freezes: input.streak.freezes,
      ...(input.streak.lastActiveDate === undefined ? {} : { lastActiveDate: input.streak.lastActiveDate }),
    },
    recentActivity: encodeActivity(input.activeDates, input.today),
    badges: unionSorted(input.badges),
    milestones: unionSorted(input.milestones),
    settings: input.settings,
    ...(input.lastBackupAt === undefined ? {} : { lastBackupAt: input.lastBackupAt }),
  };
  return state;
}

/** Parse a mirror read from storage. Anything invalid is treated as absent. */
export function parseCriticalState(raw: unknown): CriticalState | undefined {
  const result = CriticalStateSchema.safeParse(raw);
  return result.success ? result.data : undefined;
}
