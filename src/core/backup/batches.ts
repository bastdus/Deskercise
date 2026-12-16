import type { CarryOverMap } from '../schemas/aggregates';
import type { Settings } from '../schemas/settings';
import type { LocalDate } from '../time/local-date';
import { type BackupData, emptyRows, type ImportRows, type ImportTable } from './read';

/** At most this many rows per message to the background (about 2 MB). */
export const IMPORT_BATCH_ROWS = 5000;

export interface ImportBatch {
  rows: Partial<ImportRows>;
  settings?: Settings;
  carryOver?: CarryOverMap;
}

const HISTORY = ['sessions', 'exerciseLogs', 'dailySummaries', 'xpEvents'] as const satisfies readonly ImportTable[];
const OTHERS = [
  'timeOff',
  'exercises',
  'programs',
  'challenges',
  'achievements',
  'milestones',
  'quests',
] as const satisfies readonly ImportTable[];

export function batchSize(batch: ImportBatch): number {
  return Object.values(batch.rows).reduce((sum, rows) => sum + rows.length, 0);
}

/**
 * The messages that carry a backup to the background. Settings, the calendar and the library come
 * first (rebuilding a day needs its goal and workdays), then the history, a range of whole days
 * per batch, so each day's sessions, logs and summaries are merged and checked together.
 */
export function* importBatches(data: BackupData, maxRows = IMPORT_BATCH_ROWS): Generator<ImportBatch> {
  let batch: ImportBatch = {
    rows: {},
    ...(data.settings ? { settings: data.settings } : {}),
    carryOver: data.carryOver,
  };
  let size = 0;
  const flush = function* (): Generator<ImportBatch> {
    if (size > 0 || batch.settings || batch.carryOver) {
      yield batch;
    }
    batch = { rows: {} };
    size = 0;
  };

  for (const table of OTHERS) {
    const rows = data.rows[table] as unknown[];
    for (let start = 0; start < rows.length; ) {
      const take = Math.min(maxRows - size, rows.length - start);
      batch.rows[table] = [...(batch.rows[table] ?? []), ...rows.slice(start, start + take)] as never;
      size += take;
      start += take;
      if (size >= maxRows) {
        yield* flush();
      }
    }
  }
  yield* flush();

  // History, grouped by day. A day larger than a batch still travels whole.
  const days = new Map<LocalDate, ImportRows>();
  for (const table of HISTORY) {
    for (const row of data.rows[table]) {
      let day = days.get(row.localDate);
      if (!day) {
        day = emptyRows();
        days.set(row.localDate, day);
      }
      (day[table] as unknown[]).push(row);
    }
  }
  for (const date of [...days.keys()].sort()) {
    const day = days.get(date) as ImportRows;
    const daySize = HISTORY.reduce((sum, table) => sum + day[table].length, 0);
    if (size > 0 && size + daySize > maxRows) {
      yield* flush();
    }
    for (const table of HISTORY) {
      if (day[table].length > 0) {
        const target: unknown[] = batch.rows[table] ?? [];
        target.push(...day[table]);
        batch.rows[table] = target as never;
      }
    }
    size += daySize;
  }
  yield* flush();
}

/** What the preview shows before anything is written. */
export interface BackupPreview {
  source: BackupData['source'];
  kind: BackupData['kind'];
  exportedAt: number;
  breaks: number;
  days: number;
  libraryItems: number;
  badges: number;
  skipped: number;
  /** Rows to send, for the progress bar. */
  total: number;
}

export function previewBackup(data: BackupData): BackupPreview {
  const { rows } = data;
  return {
    source: data.source,
    kind: data.kind,
    exportedAt: data.exportedAt,
    breaks: rows.sessions.filter((session) => session.status === 'completed' || session.status === 'partial').length,
    days: new Set(rows.dailySummaries.map((summary) => summary.localDate)).size,
    libraryItems: [...rows.exercises, ...rows.programs].filter((item) => item.deletedAt === undefined).length,
    badges: rows.achievements.length,
    skipped: data.skipped,
    total: Object.values(rows).reduce((sum, list) => sum + list.length, 0),
  };
}
