import { Dexie, type EntityTable, type Table } from 'dexie';
import type {
  AchievementUnlock,
  ExerciseLog,
  Milestone,
  QuestInstance,
  Session,
  XpEvent,
} from '@/core/schemas/history';
import type { Challenge } from '@/core/schemas/library';
import type { ExerciseRow, ProgramRow, SettingsRow } from '@/core/schemas/rows';
import type { DailySummary } from '@/core/schemas/summary';
import { DATABASE_NAME, type TableName } from './names';

export type { TableName } from './names';

import { upgradeLegacyExercise, upgradeLegacyProgram } from '@/core/library/legacy';
import type { LocalDate } from '@/core/time/local-date';

/** Key/value rows of the `meta` table. Values are typed per key in `db/meta.ts`. */
export interface MetaRow {
  key: string;
  value: unknown;
}

/** Key/value rows of the `aggregates` cache. Values are typed per key in `db/aggregates.ts`. */
export interface AggregateRow {
  key: string;
  value: unknown;
}

export interface JobRow {
  id: string;
  kind: 'rollup' | 'migration' | 'import' | 'recompute';
  state: 'pending' | 'running' | 'done' | 'failed' | 'cancelled';
  cursor: unknown;
  progress: { done: number; total: number };
  startedAt: number;
  updatedAt: number;
  error?: string;
}

export type DailySummaryKey = [localDate: LocalDate, deviceId: string];

/**
 * The IndexedDB schema (docs/DATA_MODEL.md §8). Every queried field is indexed. Structural
 * changes add a new `version(n)`; heavy data migrations are resumable jobs (docs/STORAGE.md §12).
 */
export type DeskerciseDb = Dexie & {
  meta: EntityTable<MetaRow, 'key'>;
  settings: EntityTable<SettingsRow, 'id'>;
  exercises: EntityTable<ExerciseRow, 'id'>;
  programs: EntityTable<ProgramRow, 'id'>;
  sessions: EntityTable<Session, 'id'>;
  exerciseLogs: EntityTable<ExerciseLog, 'id'>;
  dailySummaries: Table<DailySummary, DailySummaryKey>;
  aggregates: EntityTable<AggregateRow, 'key'>;
  xpEvents: EntityTable<XpEvent, 'id'>;
  achievements: EntityTable<AchievementUnlock, 'id'>;
  milestones: EntityTable<Milestone, 'id'>;
  quests: EntityTable<QuestInstance, 'id'>;
  challenges: EntityTable<Challenge, 'id'>;
  jobs: EntityTable<JobRow, 'id'>;
};

/** Fails to compile if a table listed in `names.ts` is missing here. */
export type DeskerciseTables = Pick<DeskerciseDb, TableName>;

export function createDatabase(name: string = DATABASE_NAME): DeskerciseDb {
  const db = new Dexie(name) as DeskerciseDb;
  db.version(1).stores({
    meta: 'key',
    settings: 'id',
    exercises: 'id, updatedAt, bodyZone, *tags',
    programs: 'id, updatedAt',
    timeOff: 'id, from, to, updatedAt',
    sessions: 'id, localDate, [status+localDate], programId, updatedAt',
    exerciseLogs: 'id, sessionId, localDate, [exerciseId+localDate]',
    dailySummaries: '[localDate+deviceId], localDate, updatedAt',
    aggregates: 'key',
    xpEvents: 'id, localDate',
    achievements: 'id, unlockedAt',
    milestones: 'id',
    quests: 'id, status, [kind+from]',
    challenges: 'id, updatedAt',
    jobs: 'id, state',
  });
  // D72: one list of zones; difficulty, position, equipment, tags, safety notes, "per side" and
  // program descriptions are gone. Existing rows are rewritten once.
  db.version(2)
    .stores({ exercises: 'id, updatedAt' })
    .upgrade(async (tx) => {
      await tx
        .table('exercises')
        .toCollection()
        .modify((row: Record<string, unknown>, ref: { value: unknown }) => {
          ref.value = upgradeLegacyExercise(row);
        });
      await tx
        .table('programs')
        .toCollection()
        .modify((row: Record<string, unknown>, ref: { value: unknown }) => {
          ref.value = upgradeLegacyProgram(row);
        });
    });
  // D73: streaks are counted per week from active days; time off and the stored streak are gone.
  db.version(3)
    .stores({ timeOff: null })
    .upgrade((tx) => tx.table('aggregates').delete('streak'));
  return db;
}
