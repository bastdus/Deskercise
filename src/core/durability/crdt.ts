/**
 * Conflict-free merge helpers (docs/STORAGE.md §8). Counters only grow, sets only gain members,
 * so merging in any order, any number of times, gives the same result.
 */

/** A grow-only counter: one non-negative value per device. */
export type GCounter = Readonly<Record<string, number>>;

/** Entry-wise maximum: commutative, associative and idempotent. */
export function mergeGCounters(...counters: readonly GCounter[]): Record<string, number> {
  const merged: Record<string, number> = {};
  for (const counter of counters) {
    for (const [device, value] of Object.entries(counter)) {
      merged[device] = Math.max(merged[device] ?? 0, value);
    }
  }
  return merged;
}

export function gCounterTotal(counter: GCounter): number {
  return Object.values(counter).reduce((sum, value) => sum + value, 0);
}

/** Union of grow-only sets, sorted for stable output. */
export function unionSorted(...sets: readonly (readonly string[])[]): string[] {
  return [...new Set(sets.flat())].sort();
}
