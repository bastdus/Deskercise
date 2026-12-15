import type { Clock } from '@/core/time/clock';
import type { DeskerciseDb, TableName } from '@/db/schema';
import type { WriteUnitOutcome } from '@/db/write/unit';
import type { Rules } from './rules';

/** What command handlers get from the background app. */
export interface BackgroundContext {
  db: DeskerciseDb;
  clock: Clock;
  newId: () => string;
  /** Run a write unit; on commit the mirror is refreshed and pages are told. */
  commit: <T>(tables: readonly TableName[], work: () => Promise<T>, opId?: string) => Promise<WriteUnitOutcome<T>>;
  /** Throws a `safe-mode` failure when the database cannot be written. */
  writable: () => Promise<void>;
  /** Gamification and scheduler rules (`data/rules`). */
  rules: Rules;
}
