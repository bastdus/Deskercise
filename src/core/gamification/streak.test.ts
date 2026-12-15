import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import rulesFile from '../../../data/rules/gamification.json';
import { initialStreak, type StreakState } from '../schemas/aggregates';
import { GamificationRulesSchema } from '../schemas/rules';
import { addDays } from '../time/local-date';
import { type DayCalendar, isWorkday } from './days';
import { advanceStreak, type DayFacts, displayedStreak, foldStreak, recentMisses, refoldStreak } from './streak';

const rules = GamificationRulesSchema.parse(rulesFile).streak;
// Monday 2026-12-07.
const MONDAY = '2026-12-07';
const day = (offset: number) => addDays(MONDAY, offset);

function facts(
  active: readonly string[],
  calendar: DayCalendar = { workdays: [1, 2, 3, 4, 5], timeOff: [] },
): DayFacts {
  const set = new Set(active);
  return { isActive: (date) => set.has(date), isWorkday: (date) => isWorkday(date, calendar) };
}

const start = (): StreakState => initialStreak(MONDAY);

describe('streak fold', () => {
  it('grows on active days and ignores quiet weekends', () => {
    const active = [0, 1, 2, 3, 4, 7].map(day);
    const state = foldStreak(start(), day(7), facts(active), rules);
    expect(state).toMatchObject({ current: 6, best: 6, freezes: 1, earnProgress: 1, lastActiveDate: day(7) });
  });

  it('spends a freeze on a missed workday, then resets without one', () => {
    const active = [0, 1, 2, 3, 4].map(day);
    // Five active workdays earn one freeze: it covers Monday, then Tuesday ends the streak.
    let state = foldStreak(start(), day(4), facts(active), rules);
    expect(state.freezes).toBe(1);
    state = foldStreak(state, day(8), facts(active), rules);
    expect(state).toMatchObject({ current: 0, best: 5, freezes: 0, frozenDates: [day(7)], resetDates: [day(8)] });
  });

  it('treats time off as rest days', () => {
    const calendar = { workdays: [1, 2, 3, 4, 5], timeOff: [{ from: day(1), to: day(2) }] };
    const state = foldStreak(start(), day(3), facts([day(0), day(3)], calendar), rules);
    expect(state).toMatchObject({ current: 2, resetDates: [] });
  });

  it('never folds backwards', () => {
    const state = foldStreak(start(), day(3), facts([day(0)]), rules);
    expect(foldStreak(state, day(1), facts([day(0)]), rules)).toEqual(state);
    expect(advanceStreak(state, day(1), facts([day(0)]), rules)).toBe(state);
  });

  it('mends the streak when missed days are marked as time off afterwards', () => {
    const active = [0, 1, 2, 3, 4, 7, 9].map(day);
    let state = start();
    for (let offset = 0; offset <= 9; offset++) {
      state = advanceStreak(state, day(offset), facts(active), rules);
    }
    expect(state).toMatchObject({ current: 7, freezes: 0, frozenDates: [day(8)] });
    expect(recentMisses(state, day(10), 14)).toEqual([day(8)]);

    const calendar = { workdays: [1, 2, 3, 4, 5], timeOff: [{ from: day(8), to: day(8) }] };
    const mended = refoldStreak(state, facts(active, calendar), rules);
    expect(mended).toMatchObject({ current: 7, freezes: 1, frozenDates: [] });
    expect(recentMisses(mended, day(10), 14)).toEqual([]);
  });

  it('shows today on top once active', () => {
    expect(displayedStreak({ ...start(), current: 3 }, true)).toBe(4);
    expect(displayedStreak({ ...start(), current: 3 }, false)).toBe(3);
  });

  it('folding day by day equals folding at once, and the best never drops', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 60 }), (pattern) => {
        const active = pattern.flatMap((on, offset) => (on ? [day(offset)] : []));
        const through = day(pattern.length - 1);
        const atOnce = foldStreak(start(), through, facts(active), rules);
        let stepwise = start();
        for (let offset = 0; offset < pattern.length; offset++) {
          stepwise = advanceStreak(stepwise, day(offset), facts(active), rules);
          expect(stepwise.best).toBeGreaterThanOrEqual(stepwise.current);
        }
        const { anchor: _anchor, ...withoutAnchor } = stepwise;
        expect(withoutAnchor).toEqual(atOnce);
        expect(refoldStreak(stepwise, facts(active), rules)).toMatchObject({
          current: atOnce.current,
          freezes: atOnce.freezes,
        });
      }),
    );
  });
});
