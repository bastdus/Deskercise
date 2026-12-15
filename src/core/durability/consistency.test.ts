import { describe, expect, it } from 'vitest';
import type { CriticalState } from '../schemas/critical-state';
import { createDefaultSettings } from '../schemas/settings';
import { type DatabaseProbe, diagnose } from './consistency';

const DEVICE = '0199a8e0-0000-7000-8000-00000000aaaa';
const OTHER = '0199a8e0-0000-7000-8000-00000000bbbb';

function mirror(writeSeq: number, deviceId = DEVICE): CriticalState {
  return {
    v: 1,
    deviceId,
    writeSeq,
    updatedAt: 0,
    progress: { xp: {}, breaks: {}, activeSeconds: {} },
    streak: { evaluatedThrough: '2026-12-14', current: 0, best: 0, freezes: 0 },
    recentActivity: { anchor: '2026-12-15', bits: '' },
    badges: [],
    milestones: [],
    settings: createDefaultSettings(0, [DEVICE]),
  };
}

const database = (writeSeq: number, deviceId: string | null = DEVICE): DatabaseProbe => ({
  status: 'ok',
  deviceId: deviceId ?? undefined,
  writeSeq,
});

describe('startup diagnosis', () => {
  it.each([
    ['healthy', database(5), mirror(5)],
    ['mirror-behind', database(6), mirror(5)],
    ['mirror-behind', database(6, OTHER), mirror(5)],
    ['mirror-behind', database(1), undefined],
    ['fresh-install', database(0, null), undefined],
    ['evicted', database(0, null), mirror(40)],
    ['partial-loss', database(3), mirror(5)],
    ['partial-loss', database(5, OTHER), mirror(5)],
    ['broken', { status: 'broken', errorName: 'UnknownError' } as const, mirror(5)],
  ] as const)('%s', (expected, probe, state) => {
    expect(diagnose(probe, state)).toBe(expected);
  });
});
