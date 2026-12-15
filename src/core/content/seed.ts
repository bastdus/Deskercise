import type { Origin } from '../schemas/rows';

interface Versioned {
  id: string;
  updatedAt: number;
}

type Row<T> = T & { origin: Origin; userModified: boolean };

/**
 * Built-in rows to write: new built-ins, and newer versions of built-ins the user never touched.
 * User-edited or deleted built-ins and same-id items from other origins are left alone.
 */
export function planSeed<T extends Versioned>(builtins: readonly T[], existing: ReadonlyMap<string, Row<T>>): Row<T>[] {
  const rows: Row<T>[] = [];
  for (const builtin of builtins) {
    const current = existing.get(builtin.id);
    const untouchedOlderBuiltin =
      current?.origin === 'builtin' && !current.userModified && builtin.updatedAt > current.updatedAt;
    if (!current || untouchedOlderBuiltin) {
      rows.push({ ...builtin, origin: 'builtin', userModified: false });
    }
  }
  return rows;
}

/** Cheap fingerprint of the shipped content: the seed only runs again when it changes. */
export function seedVersion(items: readonly Versioned[]): string {
  const latest = items.reduce((max, item) => Math.max(max, item.updatedAt), 0);
  return `${items.length}:${latest}`;
}
