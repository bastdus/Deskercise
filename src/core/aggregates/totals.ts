import { type CarryOverMap, type DeviceTotals, EMPTY_TOTALS, type Totals } from '../schemas/aggregates';
import type { DailySummary } from '../schemas/summary';

const ZERO: DeviceTotals = { breaks: 0, countedBreaks: 0, exercises: 0, activeSeconds: 0, sessionXp: 0, bonusXp: 0 };

function contribution(summary: DailySummary | undefined): Omit<DeviceTotals, 'bonusXp'> {
  if (!summary) {
    return { breaks: 0, countedBreaks: 0, exercises: 0, activeSeconds: 0, sessionXp: 0 };
  }
  return {
    breaks: summary.completed + summary.partial,
    countedBreaks: summary.counted,
    exercises: summary.exercisesDone,
    activeSeconds: summary.activeSeconds,
    sessionXp: summary.sessionXp,
  };
}

function withDevice(totals: Totals, deviceId: string, update: (device: DeviceTotals) => DeviceTotals): Totals {
  return { devices: { ...totals.devices, [deviceId]: update(totals.devices[deviceId] ?? ZERO) } };
}

/** Totals after a daily summary changed from `before` (absent if new) to `after`. */
export function applySummaryChange(totals: Totals, before: DailySummary | undefined, after: DailySummary): Totals {
  const removed = contribution(before);
  const added = contribution(after);
  return withDevice(totals, after.deviceId, (device) => ({
    ...device,
    breaks: device.breaks - removed.breaks + added.breaks,
    countedBreaks: device.countedBreaks - removed.countedBreaks + added.countedBreaks,
    exercises: device.exercises - removed.exercises + added.exercises,
    activeSeconds: device.activeSeconds - removed.activeSeconds + added.activeSeconds,
    sessionXp: device.sessionXp - removed.sessionXp + added.sessionXp,
  }));
}

/** Totals after a new fact-keyed bonus. */
export function applyBonus(totals: Totals, deviceId: string, amount: number): Totals {
  return withDevice(totals, deviceId, (device) => ({ ...device, bonusXp: device.bonusXp + amount }));
}

/** Full recompute, used after imports and merges (and to check the incremental path). */
export function totalsFromHistory(
  summaries: readonly DailySummary[],
  bonuses: readonly { deviceId: string; amount: number }[],
): Totals {
  let totals = EMPTY_TOTALS;
  for (const summary of summaries) {
    totals = applySummaryChange(totals, undefined, summary);
  }
  for (const bonus of bonuses) {
    totals = applyBonus(totals, bonus.deviceId, bonus.amount);
  }
  return totals;
}

export interface ProgressCounters {
  xp: Record<string, number>;
  breaks: Record<string, number>;
  activeSeconds: Record<string, number>;
}

/**
 * Per-device grow-only counters: the local value, or the carried-over value restored after a
 * data loss, whichever is higher (docs/STORAGE.md §7.5 and §8).
 */
export function progressCounters(totals: Totals, carryOver: CarryOverMap): ProgressCounters {
  const counters: ProgressCounters = { xp: {}, breaks: {}, activeSeconds: {} };
  const devices = new Set([...Object.keys(totals.devices), ...Object.keys(carryOver)]);
  for (const device of [...devices].sort()) {
    const local = totals.devices[device] ?? ZERO;
    const carried = carryOver[device];
    counters.xp[device] = Math.max(local.sessionXp + local.bonusXp, carried?.xp ?? 0);
    counters.breaks[device] = Math.max(local.breaks, carried?.breaks ?? 0);
    counters.activeSeconds[device] = Math.max(local.activeSeconds, carried?.activeSeconds ?? 0);
  }
  return counters;
}

export interface Progress {
  xp: number;
  breaks: number;
  activeSeconds: number;
}

/** What the user sees: the sum of every device's counters. */
export function displayProgress(totals: Totals, carryOver: CarryOverMap): Progress {
  const counters = progressCounters(totals, carryOver);
  const sum = (counter: Record<string, number>) => Object.values(counter).reduce((total, value) => total + value, 0);
  return { xp: sum(counters.xp), breaks: sum(counters.breaks), activeSeconds: sum(counters.activeSeconds) };
}
