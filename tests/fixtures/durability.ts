import type { LocalDurableState } from '@/core/durability/restore';
import { EMPTY_TOTALS } from '@/core/schemas/aggregates';
import type { CriticalState } from '@/core/schemas/critical-state';
import { createDefaultSettings } from '@/core/schemas/settings';
import { PROGRAM_ID } from './exchange';

export const DEVICE_A = '0199a8e0-0000-7000-8000-00000000aaaa';
export const DEVICE_B = '0199a8e0-0000-7000-8000-00000000bbbb';
export const DEVICE_C = '0199a8e0-0000-7000-8000-00000000cccc';

/** 2026-12-15T10:00:00Z */
export const NOW = Date.UTC(2026, 11, 15, 10);

export function criticalState(overrides: Partial<CriticalState> = {}): CriticalState {
  return {
    v: 1,
    deviceId: DEVICE_A,
    writeSeq: 40,
    updatedAt: NOW,
    progress: {
      xp: { [DEVICE_A]: 1200 },
      breaks: { [DEVICE_A]: 60 },
      activeSeconds: { [DEVICE_A]: 7200 },
    },
    streak: { evaluatedThrough: '2026-12-14', current: 5, best: 9, freezes: 1, lastActiveDate: '2026-12-14' },
    recentActivity: { anchor: '2026-12-15', bits: '6' },
    badges: ['first-break', 'early-bird'],
    milestones: ['first-share'],
    settings: createDefaultSettings(NOW - 1000, [PROGRAM_ID]),
    ...overrides,
  };
}

export function emptyLocalState(overrides: Partial<LocalDurableState> = {}): LocalDurableState {
  return {
    deviceId: undefined,
    totals: EMPTY_TOTALS,
    carryOver: {},
    streak: undefined,
    badgeIds: [],
    milestoneIds: [],
    settings: undefined,
    restoredActivity: [],
    ...overrides,
  };
}
