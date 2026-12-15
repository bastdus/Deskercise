import { getMeta, RECENT_OPS_LIMIT, type RecentOp, setMeta } from '../meta';
import type { DeskerciseDb, TableName } from '../schema';

export interface WriteUnitOutcome<T> {
  result: T;
  /** `meta.writeSeq` after the commit; the mirror carries the same value. */
  writeSeq: number;
  /** True when `opId` was already applied: nothing was written, the stored result is returned. */
  replayed: boolean;
}

export interface WriteUnitOptions {
  /** Makes the unit idempotent: a retried command with the same id is a no-op. */
  opId?: string | undefined;
}

/**
 * Run one short read-write transaction (docs/STORAGE.md §3). Work must only await Dexie calls,
 * so the transaction stays alive. `meta.writeSeq` is incremented in the same transaction; the
 * caller refreshes the mirror after the commit.
 */
export async function runWriteUnit<T>(
  db: DeskerciseDb,
  tables: readonly TableName[],
  work: () => Promise<T>,
  options: WriteUnitOptions = {},
): Promise<WriteUnitOutcome<T>> {
  const scope = [...new Set<TableName>([...tables, 'meta'])];
  return db.transaction('rw', scope, async () => {
    const { opId } = options;
    const recentOps = opId === undefined ? [] : ((await getMeta(db, 'recentOps')) ?? []);
    const previous = opId === undefined ? undefined : recentOps.find((op) => op.opId === opId);
    if (previous) {
      return { result: previous.result as T, writeSeq: (await getMeta(db, 'writeSeq')) ?? 0, replayed: true };
    }
    const result = await work();
    // Read after the work: a restore may move the sequence forward to the mirror's value.
    const writeSeq = ((await getMeta(db, 'writeSeq')) ?? 0) + 1;
    await setMeta(db, 'writeSeq', writeSeq);
    if (opId !== undefined) {
      const ops: RecentOp[] = [...recentOps, { opId, result }].slice(-RECENT_OPS_LIMIT);
      await setMeta(db, 'recentOps', ops);
    }
    return { result, writeSeq, replayed: false };
  });
}
