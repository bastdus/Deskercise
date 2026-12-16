import type { LevelTitle } from '@/core/gamification/levels';
// Named imports: the bundler keeps only these parts of the files.
import { titles } from '../../../data/levels.json';
import { bonuses, fullWeek, levels, mascot, streak, xp } from '../../../data/rules/gamification.json';

/** The few rule numbers pages need, from the same files the background reads (checked in CI). */
export const LEVEL_RULES = levels;
export const STREAK_RULES = streak;
export const XP_RULES = xp;
export const BONUS_RULES = bonuses;
export const FULL_WEEK_RULES = fullWeek;
export const SLEEPY_AFTER = mascot.sleepyAfterInactiveWorkdays;
export const LEVEL_TITLES: readonly LevelTitle[] = titles;
