import type { CarryOverMap } from '../schemas/aggregates';
import type { QuestInstance } from '../schemas/history';
import type { Settings } from '../schemas/settings';
import type { DailySummary } from '../schemas/summary';

/**
 * Merge rules for backups (docs/STORAGE.md §5). Each function returns the row to write, or
 * `undefined` to keep the local one, so applying the same file twice changes nothing.
 */

/** Library items, sessions: the newest `updatedAt` wins; a tie keeps the local row. */
export function newerRow<T extends { updatedAt: number }>(local: T | undefined, incoming: T): T | undefined {
  return !local || incoming.updatedAt > local.updatedAt ? incoming : undefined;
}

/** Bonus XP events, badges, milestones: one row per fact, the earliest date wins. */
export function earlierRow<T>(local: T | undefined, incoming: T, at: (row: T) => number): T | undefined {
  return !local || at(incoming) < at(local) ? incoming : undefined;
}

/**
 * A day's summary when neither side has the detailed rows here (the caller recomputes the
 * others): the higher `revision` wins. Without its rows, the summary is the record: it is kept
 * as rolled up, so no later rebuild empties it.
 */
export function keptSummary(local: DailySummary | undefined, incoming: DailySummary): DailySummary | undefined {
  if (local && incoming.revision <= local.revision) {
    return undefined;
  }
  return { ...incoming, detail: 'rolled-up' };
}

/** Quests: `completed` is never undone, progress never goes back. */
export function mergeQuest(local: QuestInstance | undefined, incoming: QuestInstance): QuestInstance | undefined {
  if (!local) {
    return incoming;
  }
  const completed = local.status === 'completed' || incoming.status === 'completed';
  const next: QuestInstance = {
    ...local,
    progress: Math.max(local.progress, incoming.progress),
    status: completed ? 'completed' : local.status,
  };
  const completedAt = [local.completedAt, incoming.completedAt].filter((at): at is number => at !== undefined);
  if (completedAt.length > 0) {
    next.completedAt = Math.min(...completedAt);
  }
  return JSON.stringify(next) === JSON.stringify(local) ? undefined : next;
}

/**
 * Settings, section by section: the newest `updatedAt` wins. A local section still holding the
 * defaults written at install (`updatedAt === installedAt`) always gives way, so restoring a
 * backup on a new computer brings the user's settings back instead of the fresh defaults.
 */
export function mergeSettings(
  local: Settings,
  incoming: Settings,
  installedAt: number | undefined,
): Settings | undefined {
  const merged: Record<string, { updatedAt: number }> = { ...local };
  let changed = false;
  for (const [name, section] of Object.entries(incoming) as [keyof Settings, { updatedAt: number }][]) {
    const mine = local[name] as { updatedAt: number } | undefined;
    if (!mine || mine.updatedAt === installedAt || section.updatedAt > mine.updatedAt) {
      if (JSON.stringify(section) !== JSON.stringify(mine)) {
        merged[name] = section;
        changed = true;
      }
    }
  }
  return changed ? (merged as unknown as Settings) : undefined;
}

/** Carried-over counters: entry-wise maximum per device (grow-only). */
export function mergeCarryOver(local: CarryOverMap, incoming: CarryOverMap): CarryOverMap | undefined {
  const merged: CarryOverMap = { ...local };
  let changed = false;
  for (const [device, counters] of Object.entries(incoming)) {
    const mine = local[device];
    const next = {
      xp: Math.max(mine?.xp ?? 0, counters.xp),
      breaks: Math.max(mine?.breaks ?? 0, counters.breaks),
      activeSeconds: Math.max(mine?.activeSeconds ?? 0, counters.activeSeconds),
    };
    if (!mine || next.xp !== mine.xp || next.breaks !== mine.breaks || next.activeSeconds !== mine.activeSeconds) {
      merged[device] = next;
      changed = true;
    }
  }
  return changed ? merged : undefined;
}
