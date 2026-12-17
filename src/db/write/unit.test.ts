import { afterEach, describe, expect, it } from 'vitest';
import { NOW } from '../../../tests/fixtures/durability';
import { getMeta, RECENT_OPS_LIMIT } from '../meta';
import { createDatabase, type DeskerciseDb } from '../schema';
import { initializeDatabase } from './initialize';
import { updateSettings } from './settings';
import { runWriteUnit } from './unit';

let db: DeskerciseDb;

async function freshDb(): Promise<DeskerciseDb> {
  db = createDatabase(`test-${crypto.randomUUID()}`);
  await runWriteUnit(db, ['meta', 'settings', 'aggregates'], () =>
    initializeDatabase(db, {
      now: NOW,
      today: '2026-12-15',
      newDeviceId: () => '0199a8e0-0000-7000-8000-00000000aaaa',
      defaultProgramIds: ['0199a8e0-0000-7000-8000-100000000001'],
    }),
  );
  return db;
}

afterEach(async () => {
  await db.delete();
});

describe('write units', () => {
  it('increment writeSeq once per committed unit', async () => {
    await freshDb();
    const outcome = await runWriteUnit(db, ['settings'], async () => 'done');
    expect(outcome).toEqual({ result: 'done', writeSeq: 2, replayed: false });
    expect(await getMeta(db, 'writeSeq')).toBe(2);
  });

  it('roll back everything, writeSeq included, when the work fails', async () => {
    await freshDb();
    await expect(
      runWriteUnit(db, ['settings'], async () => {
        await updateSettings(db, { goal: { dailyBreaks: 8 } }, NOW + 1);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await getMeta(db, 'writeSeq')).toBe(1);
    expect((await db.settings.get('settings'))?.goal.dailyBreaks).toBe(6);
  });

  it('replay a known opId without running the work again', async () => {
    await freshDb();
    let runs = 0;
    const work = async () => {
      runs++;
      return { runs };
    };
    const first = await runWriteUnit(db, ['settings'], work, { opId: 'op-1' });
    const second = await runWriteUnit(db, ['settings'], work, { opId: 'op-1' });
    expect(runs).toBe(1);
    expect(second).toEqual({ result: { runs: 1 }, writeSeq: first.writeSeq, replayed: true });
  });

  it('keep only the most recent opIds', async () => {
    await freshDb();
    for (let index = 0; index < RECENT_OPS_LIMIT + 5; index++) {
      await runWriteUnit(db, ['settings'], async () => index, { opId: `op-${index}` });
    }
    const ops = (await getMeta(db, 'recentOps')) ?? [];
    expect(ops).toHaveLength(RECENT_OPS_LIMIT);
    expect(ops[0]?.opId).toBe('op-5');
  });
});

describe('settings updates', () => {
  it('stamp only the touched sections', async () => {
    await freshDb();
    const settings = await runWriteUnit(db, ['settings'], () =>
      updateSettings(db, { general: { theme: 'dark' } }, NOW + 5),
    );
    expect(settings.result.general).toMatchObject({ theme: 'dark', language: 'auto', updatedAt: NOW + 5 });
    expect(settings.result.goal.updatedAt).toBe(NOW);
  });

  it('reject invalid values', async () => {
    await freshDb();
    await expect(
      runWriteUnit(db, ['settings'], () =>
        updateSettings(db, { workday: { end: '12:00', lunch: { start: '12:30', end: '13:30' } } }, NOW + 5),
      ),
    ).rejects.toThrow();
    expect((await db.settings.get('settings'))?.workday.end).toBe('18:00');
  });
});
