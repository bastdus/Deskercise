import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase } from './schema';

const NAME = 'deskercise-migration-test';

afterEach(() => Dexie.delete(NAME));

describe('database upgrades', () => {
  it('rewrites exercises and programs saved before D72', async () => {
    const old = new Dexie(NAME);
    old.version(1).stores({ exercises: 'id, updatedAt, bodyZone, *tags', programs: 'id, updatedAt' });
    await old.table('exercises').add({
      id: 'e',
      name: 'Neck tilt',
      measure: { kind: 'duration', seconds: 20 },
      perSide: true,
      difficulty: 1,
      bodyZone: 'neck',
      secondaryZones: ['shoulders'],
      position: 'seated',
      equipment: [],
      tags: ['stretch'],
      discreet: true,
      origin: 'user',
      userModified: false,
    });
    await old.table('programs').add({ id: 'p', name: 'Neck', description: 'For the neck.', tags: [], steps: [] });
    old.close();

    const db = createDatabase(NAME);
    expect(await db.exercises.get('e')).toEqual({
      id: 'e',
      name: 'Neck tilt',
      measure: { kind: 'duration', seconds: 40 },
      zones: ['neck', 'shoulders'],
      discreet: true,
      origin: 'user',
      userModified: false,
    });
    expect(await db.programs.get('p')).toEqual({ id: 'p', name: 'Neck', steps: [] });
    db.close();
  });
});

describe('weekly streaks (D73)', () => {
  it('drops time off and the stored streak', async () => {
    const old = new Dexie(NAME);
    old.version(2).stores({ timeOff: 'id, from, to, updatedAt', aggregates: 'key' });
    await old.table('timeOff').add({ id: 't', from: '2026-12-24', to: '2026-12-26' });
    await old.table('aggregates').bulkAdd([
      { key: 'streak', value: { current: 3 } },
      { key: 'restoredActivity', value: ['2026-12-14'] },
    ]);
    old.close();

    const db = createDatabase(NAME);
    await db.open();
    expect(db.tables.map((table) => table.name)).not.toContain('timeOff');
    expect(await db.aggregates.get('streak')).toBeUndefined();
    expect(await db.aggregates.get('restoredActivity')).toEqual({ key: 'restoredActivity', value: ['2026-12-14'] });
    db.close();
  });
});
