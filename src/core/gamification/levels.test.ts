import { describe, expect, it } from 'vitest';
import levelsFile from '../../../data/levels.json';
import rulesFile from '../../../data/rules/gamification.json';
import { GamificationRulesSchema, LevelTitlesSchema } from '../schemas/rules';
import { levelOf, titleFor, xpForLevel } from './levels';

const { levels } = GamificationRulesSchema.parse(rulesFile);
const { titles } = LevelTitlesSchema.parse(levelsFile);

describe('levels', () => {
  it('matches the documented table', () => {
    expect([2, 3, 5, 10, 50, 100].map((level) => xpForLevel(level, levels))).toEqual([
      100, 459, 2111, 12_570, 522_915, 2_456_956,
    ]);
  });

  it('finds the level of a total', () => {
    expect(levelOf(0, levels)).toEqual({ level: 1, stars: 0, levelStart: 0, nextLevelAt: 100 });
    expect(levelOf(100, levels)).toMatchObject({ level: 2, nextLevelAt: 459 });
    expect(levelOf(458, levels).level).toBe(2);
    expect(levelOf(2_456_956 + 600_000, levels)).toMatchObject({ level: 100, stars: 2, nextLevelAt: undefined });
  });

  it('names the level in the reader language', () => {
    expect(titleFor(1, titles, 'en')).toBe('Chair Potato');
    expect(titleFor(7, titles, 'fr')).toBe('Pousse de bureau');
    expect(titleFor(7, titles, 'pt-BR')).toBe('Broto de escritório');
    expect(titleFor(100, titles, 'xx')).toBe('Legend of the Open Space');
  });
});
