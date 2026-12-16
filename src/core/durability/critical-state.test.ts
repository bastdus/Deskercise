import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CriticalStateSchema, MAX_DEVICES } from '../schemas/critical-state';
import { createDefaultSettings } from '../schemas/settings';
import { addDays } from '../time/local-date';
import {
  ACTIVITY_DAYS,
  buildCriticalState,
  capDevices,
  decodeActivity,
  encodeActivity,
  OTHER_DEVICES_ID,
  parseCriticalState,
} from './critical-state';

const TODAY = '2026-12-15';
const DEVICE = '0199a8e0-0000-7000-8000-00000000aaaa';

describe('activity bitmap', () => {
  it('round-trips the last 120 days', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 0, max: ACTIVITY_DAYS - 1 }), { maxLength: ACTIVITY_DAYS }),
        (offsets) => {
          const dates = offsets.map((offset) => addDays(TODAY, -offset));
          const encoded = encodeActivity(dates, TODAY);
          expect(encoded.bits).toMatch(/^[0-9a-f]{0,30}$/);
          expect(decodeActivity(encoded)).toEqual([...dates].sort());
        },
      ),
    );
  });

  it('drops days outside the window', () => {
    const encoded = encodeActivity([addDays(TODAY, -ACTIVITY_DAYS), addDays(TODAY, 1), TODAY], TODAY);
    expect(decodeActivity(encoded)).toEqual([TODAY]);
    expect(encoded.bits).toBe('1');
    expect(encodeActivity([], TODAY).bits).toBe('');
  });
});

describe('device cap', () => {
  it('keeps the largest counters and folds the rest, preserving totals', () => {
    const devices = Array.from({ length: MAX_DEVICES + 3 }, (_, index) => `device-${String(index).padStart(2, '0')}`);
    const xp = Object.fromEntries(devices.map((device, index) => [device, (index + 1) * 10]));
    const capped = capDevices({ xp, breaks: { ...xp }, activeSeconds: { ...xp } });
    expect(Object.keys(capped.xp)).toHaveLength(MAX_DEVICES);
    expect(capped.xp['device-00']).toBeUndefined();
    expect(capped.xp[OTHER_DEVICES_ID]).toBe(10 + 20 + 30 + 40);
    const sum = (counter: Record<string, number>) => Object.values(counter).reduce((a, b) => a + b, 0);
    expect(sum(capped.xp)).toBe(sum(xp));
  });

  it('leaves small maps alone', () => {
    const counters = { xp: { a: 1 }, breaks: { a: 1 }, activeSeconds: { a: 1 } };
    expect(capDevices(counters)).toBe(counters);
  });
});

describe('critical state', () => {
  const input = {
    deviceId: DEVICE,
    writeSeq: 12,
    now: Date.UTC(2026, 11, 15, 10),
    today: TODAY,
    totals: {
      devices: {
        [DEVICE]: { breaks: 9, countedBreaks: 8, exercises: 40, activeSeconds: 1200, sessionXp: 300, bonusXp: 50 },
      },
    },
    carryOver: { '0199a8e0-0000-7000-8000-00000000bbbb': { xp: 1000, breaks: 30, activeSeconds: 5000 } },
    activeDates: [TODAY, addDays(TODAY, -1)],
    settings: createDefaultSettings(0, [DEVICE]),
  };

  it('builds a valid mirror with per-device counters', () => {
    const state = buildCriticalState(input);
    expect(CriticalStateSchema.safeParse(state).success).toBe(true);
    expect(state.progress.xp).toEqual({ [DEVICE]: 350, '0199a8e0-0000-7000-8000-00000000bbbb': 1000 });
    expect(state).not.toHaveProperty('badges');
    expect(state.recentActivity.bits).toBe('3');
    expect(state.lastBackupAt).toBeUndefined();
    expect(JSON.stringify(state).length).toBeLessThan(8 * 1024);
  });

  it('includes the last backup date when known', () => {
    expect(buildCriticalState({ ...input, lastBackupAt: 5 }).lastBackupAt).toBe(5);
  });

  it('treats anything invalid as absent', () => {
    expect(parseCriticalState(undefined)).toBeUndefined();
    expect(parseCriticalState({ v: 2 })).toBeUndefined();
    const state = buildCriticalState(input);
    expect(parseCriticalState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('reads a mirror written before D78, without its badges and milestones', () => {
    const state = buildCriticalState(input);
    expect(parseCriticalState({ ...state, badges: ['first-break'], milestones: ['first-backup'] })).toEqual(state);
  });
});
