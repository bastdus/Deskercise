import type { DatabaseProbe } from '@/core/durability/consistency';
import { getMetaValues } from '../meta';
import type { DeskerciseDb } from '../schema';

/** Open the database and read the two values the startup diagnosis needs. Never throws. */
export async function probeDatabase(db: DeskerciseDb): Promise<DatabaseProbe> {
  try {
    await db.open();
    const meta = await getMetaValues(db, ['deviceId', 'writeSeq']);
    return { status: 'ok', deviceId: meta.deviceId, writeSeq: meta.writeSeq ?? 0 };
  } catch (error) {
    return { status: 'broken', errorName: error instanceof Error ? error.name : 'UnknownError' };
  }
}
