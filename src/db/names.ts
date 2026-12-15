/**
 * Names shared by the writer (the background, with Dexie) and the readers (pages, with plain
 * IndexedDB). This module has no runtime dependency, so pages never bundle Dexie.
 */
export const DATABASE_NAME = 'deskercise';

/** BroadcastChannel on which the background announces each committed write unit. */
export const DB_CHANGES_CHANNEL = 'deskercise:db-changes';

export interface DbChange {
  tables: TableName[];
  writeSeq: number;
}

export const TABLE_NAMES = [
  'meta',
  'settings',
  'exercises',
  'programs',
  'timeOff',
  'sessions',
  'exerciseLogs',
  'dailySummaries',
  'aggregates',
  'xpEvents',
  'achievements',
  'milestones',
  'quests',
  'challenges',
  'jobs',
] as const;

export type TableName = (typeof TABLE_NAMES)[number];
