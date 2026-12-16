import { progressCounters } from '../aggregates/totals';
import type { CarryOverMap, Totals } from '../schemas/aggregates';
import type { CriticalState } from '../schemas/critical-state';
import type { Settings, SettingsSection } from '../schemas/settings';
import type { LocalDate } from '../time/local-date';
import { mergeGCounters, unionSorted } from './crdt';
import { decodeActivity } from './critical-state';

/** What the database holds today, as far as a mirror merge is concerned. */
export interface LocalDurableState {
  deviceId: string | undefined;
  totals: Totals;
  carryOver: CarryOverMap;
  settings: Settings | undefined;
  restoredActivity: readonly LocalDate[];
}

export interface MirrorMergePlan {
  /** Present when writes must continue under a fresh device id (docs/STORAGE.md §7.5). */
  newEpoch: boolean;
  carryOver: CarryOverMap;
  settings: Settings;
  restoredActivity: LocalDate[];
}

/** Section by section, the newer `updatedAt` wins. */
export function mergeSettings(local: Settings, incoming: Settings): Settings {
  const merged = { ...local };
  for (const section of Object.keys(incoming) as SettingsSection[]) {
    if (incoming[section].updatedAt > local[section].updatedAt) {
      Object.assign(merged, { [section]: incoming[section] });
    }
  }
  return merged;
}

/**
 * Merge a surviving mirror into what the database still holds, after an eviction or a partial
 * loss. Counters only grow; settings and restored active days are merged.
 */
export function planMirrorMerge(local: LocalDurableState, mirror: CriticalState): MirrorMergePlan {
  const localCounters = progressCounters(local.totals, local.carryOver);
  const merged = {
    xp: mergeGCounters(localCounters.xp, mirror.progress.xp),
    breaks: mergeGCounters(localCounters.breaks, mirror.progress.breaks),
    activeSeconds: mergeGCounters(localCounters.activeSeconds, mirror.progress.activeSeconds),
  };
  const carryOver: CarryOverMap = { ...local.carryOver };
  for (const device of Object.keys(merged.xp)) {
    const mirrorKnowsMore =
      (mirror.progress.xp[device] ?? 0) > (localCounters.xp[device] ?? 0) ||
      (mirror.progress.breaks[device] ?? 0) > (localCounters.breaks[device] ?? 0) ||
      (mirror.progress.activeSeconds[device] ?? 0) > (localCounters.activeSeconds[device] ?? 0);
    if (!mirrorKnowsMore && carryOver[device] === undefined) {
      continue;
    }
    carryOver[device] = {
      xp: merged.xp[device] ?? 0,
      breaks: merged.breaks[device] ?? 0,
      activeSeconds: merged.activeSeconds[device] ?? 0,
    };
  }

  // If the mirror knew more about this device than the database does, new progress would be
  // hidden behind the carried-over value until it caught up: continue under a new device id.
  const current = local.deviceId;
  const newEpoch =
    current === undefined ||
    (mirror.progress.xp[current] ?? 0) > (localCounters.xp[current] ?? 0) ||
    (mirror.progress.breaks[current] ?? 0) > (localCounters.breaks[current] ?? 0);

  return {
    newEpoch,
    carryOver,
    settings: local.settings ? mergeSettings(local.settings, mirror.settings) : mirror.settings,
    restoredActivity: unionSorted(local.restoredActivity, decodeActivity(mirror.recentActivity)),
  };
}
