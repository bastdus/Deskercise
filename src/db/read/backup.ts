import { encodeBackupRow, encodeBackupSettings, isBackedUp } from '@/core/backup/encode';
import { FORMAT, SCHEMA_VERSION, schemaUrl } from '@/core/schemas/envelope';
import type { ExerciseLog, Milestone, Session, XpEvent } from '@/core/schemas/history';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import type { ExerciseRow, ProgramRow, SettingsRow } from '@/core/schemas/rows';
import { instantToIso } from '@/core/time/instant';
import type { LocalDate } from '@/core/time/local-date';
import type { TableName } from '../names';
import type { ReadQuery, ReadStore } from './store';

export const BACKUP_SECTIONS = {
  library: ['exercises', 'programs', 'timeOff', 'challenges'],
  history: ['sessions', 'exerciseLogs', 'dailySummaries', 'xpEvents'],
  progress: ['achievements', 'milestones', 'quests'],
} as const satisfies Record<string, readonly (keyof typeof encodeBackupRow)[]>;

export type BackupTable = keyof typeof encodeBackupRow;

export interface BackupOptions {
  kind: 'full' | 'incremental';
  /** Incremental backups hold the rows changed after this instant. */
  since: number | null;
  now: number;
  appVersion: string;
  /** Rows read per transaction. */
  pageSize?: number;
}

/** Filled in while the backup is written: how many rows each table gave. */
export type BackupCounts = Record<BackupTable, number>;

export class BackupError extends Error {
  override readonly name = 'BackupError';
}

interface KeyValueRow {
  key: string;
  value: unknown;
}

const json = (value: unknown) => JSON.stringify(value);

/**
 * A backup file (docs/JSON_FORMAT.md §5), as compact JSON text in pieces of at most one page of
 * rows, so a ten-year history never sits in memory twice. Read from the page's or the
 * background's read-only connection; the rows are not validated again on the way out.
 */
export async function* backupChunks(
  store: ReadStore,
  options: BackupOptions,
  counts: Partial<BackupCounts> = {},
): AsyncGenerator<string> {
  const { kind, now, appVersion } = options;
  const since = kind === 'incremental' ? options.since : null;
  if (kind === 'incremental' && since === null) {
    throw new BackupError('An incremental backup needs a start');
  }
  const pageSize = options.pageSize ?? 2000;
  const [device, settings, carryOver] = await Promise.all([
    store.get<KeyValueRow>('meta', 'deviceId'),
    store.get<SettingsRow>('settings', SETTINGS_ROW_ID),
    store.get<KeyValueRow>('aggregates', 'carryOver'),
  ]);
  if (typeof device?.value !== 'string' || !settings) {
    throw new BackupError('The database is not initialized');
  }
  const { id: _id, ...sections } = settings;
  const changed = (index: string): Pick<ReadQuery, 'index' | 'range'> =>
    since === null ? {} : { index, range: IDBKeyRange.lowerBound(since, true) };

  /** One JSON array of the given table, read page by page. */
  async function* array<T>(
    table: BackupTable & TableName,
    query: Pick<ReadQuery, 'index' | 'range'>,
    keep: (row: T) => boolean = () => true,
  ): AsyncGenerator<string> {
    const encode = encodeBackupRow[table] as (row: T) => unknown;
    yield `${json(table)}:[`;
    let written = 0;
    for await (const page of store.scan<T>(table, query, pageSize)) {
      const rows: unknown[] = [];
      for (const row of page) {
        if (keep(row)) {
          rows.push(encode(row));
        }
      }
      if (rows.length > 0) {
        // One stringify per page, without its brackets: much faster than one per row.
        yield `${written > 0 ? ',' : ''}${json(rows).slice(1, -1)}`;
        written += rows.length;
      }
    }
    counts[table] = written;
    yield ']';
  }

  yield `{"$schema":${json(schemaUrl('backup'))},"format":${json(FORMAT)},"schemaVersion":${SCHEMA_VERSION},"type":"backup","exportedAt":${json(instantToIso(now))},"appVersion":${json(appVersion)},"author":{},"data":{`;
  yield `"kind":${json(kind)},"since":${since === null ? 'null' : json(instantToIso(since))},"until":${json(instantToIso(now))},"device":${json({ deviceId: device.value })},"settings":${json(encodeBackupSettings(sections))},`;

  yield '"library":{';
  yield* array<ExerciseRow>('exercises', changed('updatedAt'), isBackedUp);
  yield ',';
  yield* array<ProgramRow>('programs', changed('updatedAt'), isBackedUp);
  yield ',';
  yield* array('timeOff', changed('updatedAt'));
  yield ',';
  yield* array('challenges', changed('updatedAt'));

  // Exercise logs have no `updatedAt`: an incremental backup carries the logs of its sessions.
  const sessionIds = new Set<string>();
  let firstDate: LocalDate | undefined;
  yield '},"history":{';
  yield* array<Session>('sessions', changed('updatedAt'), (session) => {
    if (since !== null) {
      sessionIds.add(session.id);
      firstDate = firstDate === undefined || session.localDate < firstDate ? session.localDate : firstDate;
    }
    return true;
  });
  yield ',';
  if (since === null) {
    yield* array('exerciseLogs', {});
  } else if (firstDate === undefined) {
    counts.exerciseLogs = 0;
    yield '"exerciseLogs":[]';
  } else {
    const logsFrom = firstDate;
    yield* array<ExerciseLog>('exerciseLogs', { index: 'localDate', range: IDBKeyRange.lowerBound(logsFrom) }, (log) =>
      sessionIds.has(log.sessionId),
    );
  }
  yield ',';
  yield* array('dailySummaries', changed('updatedAt'));
  yield ',';
  // A few rows a day, and `at` is not indexed: filtered while reading.
  yield* array<XpEvent>('xpEvents', {}, (event) => since === null || event.at > since);

  yield '},"progress":{';
  yield* array('achievements', changed('unlockedAt'));
  yield ',';
  yield* array<Milestone>('milestones', {}, (milestone) => since === null || milestone.at > since);
  yield ',';
  // Quests have no change date and stay small: always all of them.
  yield* array('quests', {});
  yield `,"carryOver":${json(carryOver?.value ?? {})}}}}`;
}
