import type { GamificationRules } from '../schemas/rules';

export type LevelRules = GamificationRules['levels'];

/** Total XP needed to reach a level: base × (level − 1)^exponent. */
export function xpForLevel(level: number, rules: LevelRules): number {
  return Math.round(rules.base * (Math.max(1, level) - 1) ** rules.exponent);
}

export interface LevelProgress {
  level: number;
  /** Past the last level, one star per `starEveryXp`. */
  stars: number;
  /** Total XP at the start of this level, and at the next one (undefined at the last level). */
  levelStart: number;
  nextLevelAt: number | undefined;
}

export function levelOf(totalXp: number, rules: LevelRules): LevelProgress {
  const xp = Math.max(0, totalXp);
  let level = 1;
  while (level < rules.max && xpForLevel(level + 1, rules) <= xp) {
    level += 1;
  }
  const levelStart = xpForLevel(level, rules);
  if (level === rules.max) {
    return { level, stars: Math.floor((xp - levelStart) / rules.starEveryXp), levelStart, nextLevelAt: undefined };
  }
  return { level, stars: 0, levelStart, nextLevelAt: xpForLevel(level + 1, rules) };
}

/** How far into its level this XP is, from 0 to 1 (1 at the last level). */
export function levelShare(totalXp: number, rules: LevelRules): number {
  const { levelStart, nextLevelAt } = levelOf(totalXp, rules);
  return nextLevelAt === undefined ? 1 : (Math.max(0, totalXp) - levelStart) / (nextLevelAt - levelStart);
}

export interface LevelTitle {
  level: number;
  /** Translations by language; English is always there (checked by `pnpm check:data`). */
  title: Readonly<Record<string, string>>;
}

/** The title of the highest threshold reached, in `locale` (its primary language), else English. */
export function titleFor(level: number, titles: readonly LevelTitle[], locale: string): string {
  let current = titles[0];
  for (const entry of titles) {
    if (entry.level <= level) {
      current = entry;
    }
  }
  if (!current) {
    return '';
  }
  return current.title[locale] ?? current.title[locale.split('-')[0] ?? ''] ?? current.title.en ?? '';
}
