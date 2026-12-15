import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { criticalState, DEVICE_A, DEVICE_B, emptyLocalState, NOW } from '../../../tests/fixtures/durability';
import { displayProgress } from '../aggregates/totals';
import { initialStreak } from '../schemas/aggregates';
import { createDefaultSettings } from '../schemas/settings';
import { type LocalDurableState, mergeSettings, mergeStreaks, planMirrorMerge } from './restore';

describe('mirror merge after an eviction', () => {
  const plan = planMirrorMerge(emptyLocalState(), criticalState(), 'Europe/Paris');

  it('carries every device over and starts a new epoch', () => {
    expect(plan.newEpoch).toBe(true);
    expect(plan.carryOver).toEqual({ [DEVICE_A]: { xp: 1200, breaks: 60, activeSeconds: 7200 } });
    expect(displayProgress({ devices: {} }, plan.carryOver).xp).toBe(1200);
  });

  it('restores the streak, badges, milestones, settings and recent activity', () => {
    expect(plan.streak).toMatchObject({ current: 5, best: 9, freezes: 1, evaluatedThrough: '2026-12-14' });
    expect(plan.achievements).toEqual([
      { id: 'first-break', unlockedAt: NOW, localDate: '2026-12-15', deviceId: DEVICE_A },
      { id: 'early-bird', unlockedAt: NOW, localDate: '2026-12-15', deviceId: DEVICE_A },
    ]);
    expect(plan.milestones).toEqual([{ id: 'first-share', at: NOW }]);
    expect(plan.settings).toEqual(criticalState().settings);
    expect(plan.restoredActivity).toEqual(['2026-12-13', '2026-12-14']);
  });
});

describe('mirror merge after a partial loss', () => {
  const totals = {
    devices: {
      [DEVICE_A]: { breaks: 50, countedBreaks: 50, exercises: 200, activeSeconds: 6000, sessionXp: 900, bonusXp: 100 },
    },
  };

  it('starts a new epoch when the mirror knew more about this device', () => {
    const plan = planMirrorMerge(emptyLocalState({ deviceId: DEVICE_A, totals }), criticalState(), 'UTC');
    expect(plan.newEpoch).toBe(true);
    expect(plan.carryOver[DEVICE_A]).toEqual({ xp: 1200, breaks: 60, activeSeconds: 7200 });
  });

  it('keeps the device when only other devices were missing', () => {
    const mirror = criticalState({
      deviceId: DEVICE_B,
      progress: { xp: { [DEVICE_B]: 300 }, breaks: { [DEVICE_B]: 3 }, activeSeconds: { [DEVICE_B]: 90 } },
    });
    const plan = planMirrorMerge(emptyLocalState({ deviceId: DEVICE_A, totals }), mirror, 'UTC');
    expect(plan.newEpoch).toBe(false);
    expect(plan.carryOver).toEqual({ [DEVICE_B]: { xp: 300, breaks: 3, activeSeconds: 90 } });
  });

  it('does not duplicate known badges and milestones', () => {
    const plan = planMirrorMerge(
      emptyLocalState({ deviceId: DEVICE_A, badgeIds: ['first-break'], milestoneIds: ['first-share'] }),
      criticalState(),
      'UTC',
    );
    expect(plan.achievements.map((badge) => badge.id)).toEqual(['early-bird']);
    expect(plan.milestones).toEqual([]);
  });

  it('never decreases progress and is idempotent', () => {
    const counter = fc.dictionary(fc.constantFrom(DEVICE_A, DEVICE_B), fc.nat({ max: 5000 }));
    fc.assert(
      fc.property(counter, counter, (xp, breaks) => {
        const mirror = criticalState({ progress: { xp, breaks, activeSeconds: breaks } });
        const local: LocalDurableState = emptyLocalState({ deviceId: DEVICE_A, totals });
        const before = displayProgress(local.totals, local.carryOver);
        const once = planMirrorMerge(local, mirror, 'UTC');
        const after = displayProgress(local.totals, once.carryOver);
        expect(after.xp).toBeGreaterThanOrEqual(before.xp);
        expect(after.breaks).toBeGreaterThanOrEqual(before.breaks);
        const twice = planMirrorMerge({ ...local, carryOver: once.carryOver }, mirror, 'UTC');
        expect(twice.carryOver).toEqual(once.carryOver);
      }),
    );
  });
});

describe('settings merge', () => {
  it('keeps the newer section on each side', () => {
    const local = createDefaultSettings(100, [DEVICE_A]);
    const incoming = createDefaultSettings(50, [DEVICE_B]);
    incoming.goal = { dailyBreaks: 9, updatedAt: 200 };
    const merged = mergeSettings(local, incoming);
    expect(merged.goal.dailyBreaks).toBe(9);
    expect(merged.programs.activeIds).toEqual([DEVICE_A]);
  });
});

describe('streak merge', () => {
  const incoming = criticalState().streak;

  it('takes the later checkpoint and keeps the best streak', () => {
    const local = { ...initialStreak('2026-12-10'), best: 20 };
    expect(mergeStreaks(local, incoming)).toMatchObject({ current: 5, best: 20, evaluatedThrough: '2026-12-14' });
  });

  it('keeps the local checkpoint when it is later, or equal with a higher streak', () => {
    const later = { ...initialStreak('2026-12-16'), current: 2, best: 2 };
    expect(mergeStreaks(later, incoming)).toMatchObject({ current: 2, best: 9 });
    const tie = { ...initialStreak('2026-12-15'), current: 6, best: 6 };
    expect(mergeStreaks(tie, incoming)).toMatchObject({ current: 6, best: 9 });
  });
});
