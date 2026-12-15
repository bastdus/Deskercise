import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { EMPTY_TOTALS } from '../schemas/aggregates';
import type { DailySummary } from '../schemas/summary';
import { applyBonus, applySummaryChange, displayProgress, progressCounters, totalsFromHistory } from './totals';

const A = '0199a8e0-0000-7000-8000-00000000aaaa';
const B = '0199a8e0-0000-7000-8000-00000000bbbb';

function summary(localDate: string, deviceId: string, completed: number, sessionXp: number): DailySummary {
  return {
    localDate,
    deviceId,
    reminders: completed,
    completed,
    partial: 0,
    skipped: 0,
    missed: 0,
    manual: 0,
    counted: completed,
    exercisesDone: completed * 4,
    activeSeconds: completed * 120,
    sessionXp,
    quickReflexes: 0,
    maxCombo: 0,
    discreetBreaks: 0,
    byZone: {},
    byExercise: {},
    byProgram: {},
    byTag: {},
    goalSnapshot: 6,
    workdaySnapshot: true,
    detail: 'live',
    revision: completed,
    updatedAt: 0,
  };
}

describe('totals', () => {
  it('replaces a summary contribution instead of adding it twice', () => {
    const first = summary('2026-12-15', A, 1, 20);
    const second = summary('2026-12-15', A, 2, 45);
    let totals = applySummaryChange(EMPTY_TOTALS, undefined, first);
    totals = applySummaryChange(totals, first, second);
    expect(totals.devices[A]).toEqual({
      breaks: 2,
      countedBreaks: 2,
      exercises: 8,
      activeSeconds: 240,
      sessionXp: 45,
      bonusXp: 0,
    });
  });

  it('incremental updates equal a full recompute', () => {
    const day = fc.constantFrom('2026-12-14', '2026-12-15', '2026-12-16');
    const step = fc.record({
      date: day,
      device: fc.constantFrom(A, B),
      completed: fc.nat({ max: 10 }),
      xp: fc.nat({ max: 300 }),
      bonus: fc.nat({ max: 50 }),
    });
    fc.assert(
      fc.property(fc.array(step, { maxLength: 30 }), (steps) => {
        const latest = new Map<string, DailySummary>();
        const bonuses: { deviceId: string; amount: number }[] = [];
        let totals = EMPTY_TOTALS;
        for (const { date, device, completed, xp, bonus } of steps) {
          const key = `${date}|${device}`;
          const next = summary(date, device, completed, xp);
          totals = applySummaryChange(totals, latest.get(key), next);
          latest.set(key, next);
          totals = applyBonus(totals, device, bonus);
          bonuses.push({ deviceId: device, amount: bonus });
        }
        expect(totals).toEqual(totalsFromHistory([...latest.values()], bonuses));
      }),
    );
  });
});

describe('displayed progress', () => {
  const totals = totalsFromHistory([summary('2026-12-15', A, 3, 60)], [{ deviceId: A, amount: 10 }]);

  it('adds every device and takes the carried-over value when it is higher', () => {
    expect(displayProgress(totals, {})).toEqual({ xp: 70, breaks: 3, activeSeconds: 360 });
    const carryOver = {
      [A]: { xp: 50, breaks: 10, activeSeconds: 100 },
      [B]: { xp: 500, breaks: 20, activeSeconds: 900 },
    };
    expect(progressCounters(totals, carryOver)).toEqual({
      xp: { [A]: 70, [B]: 500 },
      breaks: { [A]: 10, [B]: 20 },
      activeSeconds: { [A]: 360, [B]: 900 },
    });
    expect(displayProgress(totals, carryOver)).toEqual({ xp: 570, breaks: 30, activeSeconds: 1260 });
  });
});
