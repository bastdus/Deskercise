import type { CriticalState } from '../schemas/critical-state';

/** What a quick look at the database found. */
export type DatabaseProbe =
  { status: 'ok'; deviceId: string | undefined; writeSeq: number } | { status: 'broken'; errorName: string };

/**
 * Startup diagnosis (docs/STORAGE.md §7.3), comparing the database with the mirror.
 * - `healthy`: nothing to do.
 * - `mirror-behind`: the worker stopped between the commit and the mirror write; refresh it.
 * - `fresh-install`: nothing anywhere; onboarding.
 * - `evicted`: the database is empty but the mirror survived; restore the essentials.
 * - `partial-loss`: the database lost writes the mirror saw; merge the mirror, never decrease.
 * - `broken`: the database cannot be opened; recovery screen and safe mode.
 */
export type Diagnosis = 'healthy' | 'mirror-behind' | 'fresh-install' | 'evicted' | 'partial-loss' | 'broken';

export function diagnose(database: DatabaseProbe, mirror: CriticalState | undefined): Diagnosis {
  if (database.status === 'broken') {
    return 'broken';
  }
  if (database.deviceId === undefined) {
    return mirror ? 'evicted' : 'fresh-install';
  }
  if (!mirror) {
    return 'mirror-behind';
  }
  if (database.writeSeq > mirror.writeSeq) {
    return 'mirror-behind';
  }
  // `writeSeq` carries on across device epochs, so an equal value from another device, or a lower
  // value, means the database lost writes the mirror saw.
  return database.writeSeq === mirror.writeSeq && database.deviceId === mirror.deviceId ? 'healthy' : 'partial-loss';
}
