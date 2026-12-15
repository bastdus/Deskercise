import { describe, expect, it } from 'vitest';
import { loadBuiltins } from '../../src/background/builtins';
import { loadRules } from '../../src/background/rules';
import { totalsFromHistory } from '../../src/core/aggregates/totals';
import { ExerciseLogSchema, SessionSchema, XpEventSchema } from '../../src/core/schemas/history';
import { TimeOffSchema } from '../../src/core/schemas/library';
import { DailySummarySchema } from '../../src/core/schemas/summary';
import { collectDataset, type DatasetOptions } from './dataset';

const { exercises, programs } = loadBuiltins();
const options = (overrides: Partial<DatasetOptions> = {}): DatasetOptions => ({
  profile: 'power',
  years: 0.25,
  devices: 2,
  seed: 42,
  today: '2026-12-15',
  detailMonths: 'all',
  exercises,
  programs,
  rules: loadRules().gamification,
  ...overrides,
});

describe('synthetic dataset', () => {
  it('is made of rows the extension accepts', () => {
    const { days, end } = collectDataset(options());
    for (const day of days) {
      for (const session of day.sessions) {
        SessionSchema.parse(session);
      }
      for (const log of day.exerciseLogs) {
        ExerciseLogSchema.parse(log);
      }
      for (const summary of day.dailySummaries) {
        DailySummarySchema.parse(summary);
      }
      for (const event of day.xpEvents) {
        XpEventSchema.parse(event);
      }
    }
    for (const range of end.timeOff) {
      TimeOffSchema.parse(range);
    }
    expect(end.deviceIds).toHaveLength(2);
  });

  it('is the same for the same seed, and different for another', () => {
    const first = collectDataset(options({ years: 0.05 }));
    expect(collectDataset(options({ years: 0.05 }))).toEqual(first);
    expect(collectDataset(options({ years: 0.05, seed: 7 })).end.totals).not.toEqual(first.end.totals);
  });

  it('keeps totals consistent with the summaries and bonuses', () => {
    const { days, end } = collectDataset(options());
    const summaries = days.flatMap((day) => day.dailySummaries);
    const bonuses = days.flatMap((day) => day.xpEvents);
    expect(end.totals).toEqual(totalsFromHistory(summaries, bonuses));
    expect(end.streak.best).toBeGreaterThan(5);
  });

  it('has the volume of a power user (STORAGE §1)', () => {
    const { end } = collectDataset(options({ years: 1, devices: 1 }));
    expect(end.counts.sessions).toBeGreaterThan(4_400);
    expect(end.counts.sessions).toBeLessThan(5_400);
    expect(end.counts.exerciseLogs / end.counts.sessions).toBeGreaterThan(4);
    expect(end.counts.dailySummaries).toBeGreaterThan(280);
  });

  it('keeps only recent detail in the steady state, and the same summaries', () => {
    const all = collectDataset(options({ years: 2, devices: 1 }));
    const steady = collectDataset(options({ years: 2, devices: 1, detailMonths: 12 }));
    const dates = steady.days.flatMap((day) => day.sessions.map((session) => session.localDate));
    expect(dates.every((date) => date >= '2025-12-15')).toBe(true);
    expect(steady.end.totals).toEqual(all.end.totals);
    expect(steady.end.streak).toEqual(all.end.streak);
    const rolled = steady.days.flatMap((day) => day.dailySummaries).filter((summary) => summary.detail === 'rolled-up');
    expect(rolled.length).toBeGreaterThan(250);
  });
});
