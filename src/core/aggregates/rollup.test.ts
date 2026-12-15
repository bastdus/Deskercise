import { describe, expect, it } from 'vitest';
import { datesToRollUp, rollupCutoff } from './rollup';

describe('rollup cutoff', () => {
  it('keeps the last N calendar months of detail', () => {
    expect(rollupCutoff('2026-12-15', 12)).toBe('2025-12-15');
    expect(rollupCutoff('2026-12-15', 3)).toBe('2026-09-15');
    expect(rollupCutoff('2026-02-10', 3)).toBe('2025-11-10');
    expect(rollupCutoff('2026-12-15', 120)).toBe('2016-12-15');
  });

  it('clamps the day to the end of a shorter month', () => {
    expect(rollupCutoff('2026-03-31', 1)).toBe('2026-02-28');
    expect(rollupCutoff('2028-03-31', 1)).toBe('2028-02-29');
    expect(rollupCutoff('2026-05-31', 1)).toBe('2026-04-30');
    expect(rollupCutoff('2100-03-31', 1)).toBe('2100-02-28');
    expect(rollupCutoff('2000-03-31', 1)).toBe('2000-02-29');
    expect(rollupCutoff('2026-01-31', 2)).toBe('2025-11-30');
  });

  it('never rolls up when detail is kept forever', () => {
    expect(rollupCutoff('2026-12-15', 'forever')).toBeUndefined();
  });
});

describe('dates of a rollup chunk', () => {
  const rows = (...dates: string[]) => dates.map((localDate) => ({ localDate }));

  it('takes every date of a batch that was not cut by the limit', () => {
    expect(datesToRollUp(rows('2024-01-01', '2024-01-01', '2024-01-02'), 5)).toEqual(['2024-01-01', '2024-01-02']);
    expect(datesToRollUp([], 5)).toEqual([]);
  });

  it('leaves the possibly incomplete last date to the next chunk', () => {
    expect(datesToRollUp(rows('2024-01-01', '2024-01-02', '2024-01-02'), 3)).toEqual(['2024-01-01']);
  });

  it('still moves when one date fills the whole batch', () => {
    expect(datesToRollUp(rows('2024-01-01', '2024-01-01', '2024-01-01'), 3)).toEqual(['2024-01-01']);
  });
});
