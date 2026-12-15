import { progressCounters } from '../aggregates/totals';
import type { CarryOverMap, StreakState, Totals } from '../schemas/aggregates';
import type { CriticalState } from '../schemas/critical-state';
import type { AchievementUnlock, Milestone } from '../schemas/history';
import type { Settings, SettingsSection } from '../schemas/settings';
import { type LocalDate, localDateOf } from '../time/local-date';
import { mergeGCounters, unionSorted } from './crdt';
import { decodeActivity } from './critical-state';

/** What the database holds today, as far as a mirror merge is concerned. */
export interface LocalDurableState {
  deviceId: string | undefined;
  totals: Totals;
  carryOver: CarryOverMap;
  streak: StreakState | undefined;
  badgeIds: readonly string[];
  milestoneIds: readonly string[];
  settings: Settings | undefined;
  restoredActivity: readonly LocalDate[];
}

export interface MirrorMergePlan {
  /** Present when writes must continue under a fresh device id (docs/STORAGE.md §7.5). */
  newEpoch: boolean;
  carryOver: CarryOverMap;
  streak: StreakState;
  achievements: AchievementUnlock[];
  milestones: Milestone[];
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

/** The later checkpoint wins (tie: the higher current streak); the best streak never decreases. */
export function mergeStreaks(local: StreakState | undefined, incoming: CriticalState['streak']): StreakState {
  const restored: StreakState = {
    evaluatedThrough: incoming.evaluatedThrough,
    current: incoming.current,
    best: incoming.best,
    freezes: incoming.freezes,
    earnProgress: 0,
    frozenDates: [],
    ...(incoming.lastActiveDate === undefined ? {} : { lastActiveDate: incoming.lastActiveDate }),
  };
  if (!local) {
    return restored;
  }
  const incomingWins =
    incoming.evaluatedThrough > local.evaluatedThrough ||
    (incoming.evaluatedThrough === local.evaluatedThrough && incoming.current > local.current);
  const winner = incomingWins ? restored : local;
  return { ...winner, best: Math.max(local.best, incoming.best, winner.current) };
}

/**
 * Merge a surviving mirror into what the database still holds, after an eviction or a partial
 * loss. Counters, badges and milestones only grow; restored badges get the mirror's date, and an
 * imported backup with the real date later wins (earliest unlock wins).
 */
export function planMirrorMerge(local: LocalDurableState, mirror: CriticalState, timeZone: string): MirrorMergePlan {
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

  const unlockedAt = mirror.updatedAt;
  const localDate = localDateOf(unlockedAt, timeZone);
  const knownBadges = new Set(local.badgeIds);
  const knownMilestones = new Set(local.milestoneIds);

  return {
    newEpoch,
    carryOver,
    streak: mergeStreaks(local.streak, mirror.streak),
    achievements: mirror.badges
      .filter((id) => !knownBadges.has(id))
      .map((id) => ({ id, unlockedAt, localDate, deviceId: mirror.deviceId })),
    milestones: mirror.milestones.filter((id) => !knownMilestones.has(id)).map((id) => ({ id, at: unlockedAt })),
    settings: local.settings ? mergeSettings(local.settings, mirror.settings) : mirror.settings,
    restoredActivity: unionSorted(local.restoredActivity, decodeActivity(mirror.recentActivity)),
  };
}
