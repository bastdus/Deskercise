import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createDefaultSettings } from '../schemas/settings';
import type { DailySummary } from '../schemas/summary';
import { keptSummary, mergeCarryOver, mergeSettings, newerRow } from './merge';

const PROGRAM = '0199a8e0-0000-7000-8000-100000000001';
const counters = fc.record({ xp: fc.nat(10_000), breaks: fc.nat(1000), activeSeconds: fc.nat(100_000) });
const carryOver = fc.dictionary(fc.constantFrom('a', 'b', 'c'), counters).map((record) => ({ ...record }));
const sortedKeys = <T>(record: Record<string, T>) =>
  Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
const apply = <T>(local: T, merged: T | undefined) => merged ?? local;

describe('backup merge rules', () => {
  it('keeps the newest row', () => {
    const old = { id: 'x', updatedAt: 1 };
    const fresh = { id: 'x', updatedAt: 2 };
    expect(newerRow(old, fresh)).toBe(fresh);
    expect(newerRow(fresh, old)).toBeUndefined();
    expect(newerRow(fresh, { ...fresh })).toBeUndefined();
    expect(newerRow(undefined, old)).toBe(old);
  });

  it('merges carried-over counters in any order, any number of times, never lower', () => {
    fc.assert(
      fc.property(carryOver, carryOver, (a, b) => {
        const ab = apply(a, mergeCarryOver(a, b));
        const ba = apply(b, mergeCarryOver(b, a));
        expect(sortedKeys(ab)).toEqual(sortedKeys(ba));
        expect(mergeCarryOver(ab, b)).toBeUndefined();
        for (const [device, value] of Object.entries(a)) {
          expect(ab[device]?.xp).toBeGreaterThanOrEqual(value.xp);
        }
      }),
    );
  });

  it('keeps the summary with the higher revision, as rolled up', () => {
    const summary = { localDate: '2026-12-15', deviceId: 'd', revision: 2, detail: 'live' } as DailySummary;
    expect(keptSummary(undefined, summary)).toMatchObject({ revision: 2, detail: 'rolled-up' });
    expect(keptSummary({ ...summary, revision: 3 }, summary)).toBeUndefined();
    expect(keptSummary({ ...summary, revision: 2 }, summary)).toBeUndefined();
    expect(keptSummary({ ...summary, revision: 1 }, summary)).toMatchObject({ revision: 2 });
  });

  it('merges settings section by section; fresh defaults give way', () => {
    const installedAt = 1000;
    const local = createDefaultSettings(installedAt, [PROGRAM]);
    const incoming = createDefaultSettings(500, [PROGRAM]);
    incoming.goal = { ...incoming.goal, dailyBreaks: 9, updatedAt: 600 };
    local.general = { ...local.general, theme: 'light', updatedAt: 2000 };
    incoming.general = { ...incoming.general, theme: 'dark', updatedAt: 700 };
    const merged = mergeSettings(local, incoming, installedAt);
    expect(merged?.goal.dailyBreaks).toBe(9);
    expect(merged?.general.theme).toBe('light');
    expect(mergeSettings(merged ?? local, incoming, installedAt)).toBeUndefined();
  });
});
