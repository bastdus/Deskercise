import { addDays, type LocalDate } from '../time/local-date';
import { type DayCalendar, isWorkday } from './days';

export const MASCOT_STAGES = ['seed', 'sprout', 'seedling', 'young', 'bushy', 'blooming', 'grand'] as const;
export type MascotStage = (typeof MASCOT_STAGES)[number];
export type MascotMood = 'radiant' | 'happy' | 'calm' | 'sleepy';

const STAGE_LEVELS: readonly [number, MascotStage][] = [
  [100, 'grand'],
  [75, 'blooming'],
  [50, 'bushy'],
  [30, 'young'],
  [15, 'seedling'],
  [5, 'sprout'],
  [1, 'seed'],
];

/** The plant grows with the level (docs/GAMIFICATION.md §6). */
export function mascotStage(level: number): MascotStage {
  return STAGE_LEVELS.find(([min]) => level >= min)?.[1] ?? 'seed';
}

export interface MoodInput {
  countedToday: number;
  goal: number;
  today: LocalDate;
  lastActiveDate: LocalDate | undefined;
  calendar: DayCalendar;
  /** Workdays without a counted break before the plant gets sleepy (never sad). */
  sleepyAfter: number;
}

export function mascotMood(input: MoodInput): MascotMood {
  if (input.goal > 0 && input.countedToday >= input.goal) {
    return 'radiant';
  }
  if (input.countedToday > 0) {
    return 'happy';
  }
  // Count the workdays since the last active day, looking back a few weeks at most.
  let quietWorkdays = 0;
  for (let back = 1; back <= 21 && quietWorkdays < input.sleepyAfter; back++) {
    const date = addDays(input.today, -back);
    if (input.lastActiveDate !== undefined && date <= input.lastActiveDate) {
      break;
    }
    if (isWorkday(date, input.calendar)) {
      quietWorkdays += 1;
    }
  }
  return quietWorkdays >= input.sleepyAfter && input.lastActiveDate !== undefined ? 'sleepy' : 'calm';
}
