import { describe, expect, it } from 'vitest';
import levels from '../../../data/levels.json';
import gamification from '../../../data/rules/gamification.json';
import scheduler from '../../../data/rules/scheduler.json';
import { GamificationRulesSchema, LevelTitlesSchema, SchedulerRulesSchema } from './rules';

describe('rule files', () => {
  it('match their schemas', () => {
    expect(GamificationRulesSchema.parse(gamification).levels).toEqual({
      base: 100,
      exponent: 2.2,
      max: 100,
      starEveryXp: 250_000,
    });
    expect(SchedulerRulesSchema.parse(scheduler).abandonAfterMinutes).toBe(30);
    expect(LevelTitlesSchema.parse(levels).titles).toHaveLength(21);
  });

  it('requires level titles in ascending order, starting at level 1, with English', () => {
    const title = { en: 'Desk Sprout' };
    expect(LevelTitlesSchema.safeParse({ version: 1, titles: [{ level: 5, title }] }).success).toBe(false);
    expect(
      LevelTitlesSchema.safeParse({
        version: 1,
        titles: [
          { level: 1, title },
          { level: 1, title },
        ],
      }).success,
    ).toBe(false);
    expect(LevelTitlesSchema.safeParse({ version: 1, titles: [{ level: 1, title: { fr: 'Pousse' } }] }).success).toBe(
      false,
    );
  });
});
