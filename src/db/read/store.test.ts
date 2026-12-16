import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DailySummary } from '@/core/schemas/summary';
import { addDays } from '@/core/time/local-date';
import { isoWeekday } from '@/core/time/zoned';
import { NOW } from '../../../tests/fixtures/durability';
import { createDatabase, type DeskerciseDb } from '../schema';
import { initializeDatabase } from '../write/initialize';
import { runWriteUnit } from '../write/unit';
import { readProgress } from './progress';
import { readSettings } from './settings';
import { openReadStore, type ReadStore } from './store';

const cleanup: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) {
    await step();
  }
});

async function writer(): Promise<DeskerciseDb> {
  const db = createDatabase(`test-${crypto.randomUUID()}`);
  cleanup.push(() => db.delete());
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

async function reader(db: DeskerciseDb, onVersionChange = () => {}): Promise<ReadStore> {
  const store = await openReadStore(db.name, onVersionChange);
  cleanup.push(() => store.close());
  return store;
}

describe('page read store', () => {
  it('reads what the background wrote', async () => {
    const db = await writer();
    const settings = await readSettings(await reader(db));
    expect(settings?.goal.dailyBreaks).toBe(6);
    expect(settings).not.toHaveProperty('id');
  });

  it('reads index ranges in both directions with a limit', async () => {
    const db = await writer();
    const days = ['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'];
    await db.dailySummaries.bulkPut(
      days.map((localDate) => ({ localDate, deviceId: 'device' }) as unknown as DailySummary),
    );
    const store = await reader(db);
    const range = IDBKeyRange.bound('2026-12-12', '2026-12-14');
    const ascending = await store.getAll<DailySummary>('dailySummaries', { index: 'localDate', range });
    expect(ascending.map((row) => row.localDate)).toEqual(['2026-12-12', '2026-12-13', '2026-12-14']);
    const latest = await store.getAll<DailySummary>('dailySummaries', {
      index: 'localDate',
      direction: 'prev',
      limit: 2,
    });
    expect(latest.map((row) => row.localDate)).toEqual(['2026-12-15', '2026-12-14']);
    expect(await store.getAll('dailySummaries', { index: 'localDate', direction: 'prev', limit: 0 })).toEqual([]);
    expect(await store.get('dailySummaries', ['2026-12-15', 'device'])).toBeDefined();
  });

  it('scans a table page by page, on its key or on an index with repeated keys', async () => {
    const db = await writer();
    // 23 rows, `updatedAt` shared by groups of five, ids not in `updatedAt` order.
    const rows = Array.from({ length: 23 }, (_, index) => ({
      id: `0199a8e0-0000-7000-8000-${String((index * 7) % 23).padStart(12, '0')}`,
      createdAt: 1,
      updatedAt: 100 + Math.floor(index / 5),
    }));
    await db.challenges.bulkPut(rows as never[]);
    const store = await reader(db);
    const collect = async (query: Parameters<ReadStore['scan']>[1], pageSize: number) => {
      const pages: string[][] = [];
      for await (const page of store.scan<{ id: string }>('challenges', query, pageSize)) {
        pages.push(page.map((row) => row.id));
      }
      return pages;
    };

    const byKey = await collect({}, 4);
    expect(byKey.map((page) => page.length)).toEqual([4, 4, 4, 4, 4, 3]);
    expect(byKey.flat()).toEqual(rows.map((row) => row.id).sort());

    const byIndex = await collect({ index: 'updatedAt' }, 3);
    const expected = [...rows].sort((a, b) => a.updatedAt - b.updatedAt || (a.id < b.id ? -1 : 1)).map((row) => row.id);
    expect(byIndex.flat()).toEqual(expected);

    const changed = await collect({ index: 'updatedAt', range: IDBKeyRange.bound(101, 103, true, false) }, 2);
    expect(changed.flat()).toEqual(expected.slice(10, 20));
    expect(await collect({ index: 'updatedAt', range: IDBKeyRange.lowerBound(200) }, 2)).toEqual([]);
    // A page size that divides the rows exactly ends with an empty read, not an empty page.
    expect((await collect({}, 23)).map((page) => page.length)).toEqual([23]);
  });

  it('never creates the database itself', async () => {
    const name = `missing-${crypto.randomUUID()}`;
    await expect(openReadStore(name, () => {})).rejects.toBeDefined();
    const databases = await indexedDB.databases();
    expect(databases.map((database) => database.name)).not.toContain(name);
  });

  it('closes and notifies the page when the background upgrades the schema', async () => {
    const db = await writer();
    const onVersionChange = vi.fn();
    await reader(db, onVersionChange);
    db.close();
    await new Promise<void>((resolve, reject) => {
      const upgrade = indexedDB.open(db.name, db.verno * 10 + 1);
      upgrade.onsuccess = () => {
        upgrade.result.close();
        resolve();
      };
      upgrade.onerror = () => reject(upgrade.error);
    });
    expect(onVersionChange).toHaveBeenCalledOnce();
  });
});

describe('progress view', () => {
  it('reads a long goal streak page by page, and stops at a missed workday', async () => {
    const db = await writer();
    // The goal reached on 300 workdays in a row (Monday to Friday), up to today.
    const goals: string[] = [];
    for (let day = '2026-12-15'; goals.length < 300; day = addDays(day, -1)) {
      if (isoWeekday(day) <= 5) {
        goals.push(day);
      }
    }
    // Older goals, after a missed workday, must not count.
    const older = [addDays(goals.at(-1) ?? '', -8), addDays(goals.at(-1) ?? '', -15)];
    await db.xpEvents.bulkPut(
      [...goals, ...older].map((localDate) => ({
        id: `goal:${localDate}`,
        kind: 'goal' as const,
        amount: 25,
        localDate,
        deviceId: '0199a8e0-0000-7000-8000-00000000aaaa',
        at: NOW,
      })),
    );
    expect((await readProgress(await reader(db), '2026-12-15'))?.streak).toBe(300);
    // Today's goal not reached yet: the run up to yesterday still shows.
    expect((await readProgress(await reader(db), '2026-12-16'))?.streak).toBe(300);
  });
});
