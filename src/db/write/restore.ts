import { planMirrorMerge } from '@/core/durability/restore';
import type { CriticalState } from '@/core/schemas/critical-state';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import { setAggregate } from '../aggregates';
import { getMeta, type RecoveryNotice, setMeta } from '../meta';
import type { DeskerciseDb, TableName } from '../schema';
import { readDurableState } from './durable-state';

export const RESTORE_TABLES: readonly TableName[] = ['meta', 'settings', 'aggregates', 'achievements', 'milestones'];

export interface RestoreContext {
  now: number;
  timeZone: string;
  newDeviceId: () => string;
  notice: RecoveryNotice['kind'] | undefined;
}

export interface RestoreResult {
  deviceId: string;
  newEpoch: boolean;
  badgesRestored: number;
}

/**
 * Merge a surviving mirror into the database (docs/STORAGE.md §7.3–7.5). Idempotent: merging the
 * same mirror twice changes nothing more. Runs inside a write unit (tables: {@link RESTORE_TABLES}).
 */
export async function restoreFromMirror(
  db: DeskerciseDb,
  mirror: CriticalState,
  context: RestoreContext,
): Promise<RestoreResult> {
  const local = await readDurableState(db);
  const plan = planMirrorMerge(local, mirror, context.timeZone);

  let deviceId = local.deviceId;
  if (plan.newEpoch || deviceId === undefined) {
    const previous = new Set((await getMeta(db, 'previousDeviceIds')) ?? []);
    for (const id of [local.deviceId, mirror.deviceId]) {
      if (id !== undefined) {
        previous.add(id);
      }
    }
    deviceId = context.newDeviceId();
    await setMeta(db, 'deviceId', deviceId);
    await setMeta(db, 'previousDeviceIds', [...previous].sort());
    if ((await getMeta(db, 'installedAt')) === undefined) {
      await setMeta(db, 'installedAt', context.now);
    }
  }

  await setAggregate(db, 'carryOver', plan.carryOver);
  await setAggregate(db, 'streak', plan.streak);
  await setAggregate(db, 'restoredActivity', plan.restoredActivity);
  await db.achievements.bulkPut(plan.achievements);
  await db.milestones.bulkPut(plan.milestones);
  await db.settings.put({ id: SETTINGS_ROW_ID, ...plan.settings });

  // The sequence carries on from the mirror, so the next startup sees the database as current.
  const writeSeq = (await getMeta(db, 'writeSeq')) ?? 0;
  await setMeta(db, 'writeSeq', Math.max(writeSeq, mirror.writeSeq));
  if (mirror.lastBackupAt !== undefined && ((await getMeta(db, 'lastBackupAt')) ?? 0) < mirror.lastBackupAt) {
    await setMeta(db, 'lastBackupAt', mirror.lastBackupAt);
  }
  await setMeta(db, 'restoredFromMirrorAt', context.now);
  if (context.notice) {
    await setMeta(db, 'recoveryNotice', { kind: context.notice, at: context.now });
  }
  return { deviceId, newEpoch: plan.newEpoch, badgesRestored: plan.achievements.length };
}
