import { type ExerciseLog, LEGACY_LOG_FIELDS, type Session, type XpEvent } from '../schemas/history';
import type { ExerciseRow, ProgramRow } from '../schemas/rows';
import type { Settings } from '../schemas/settings';
import { type DailySummary, LEGACY_SUMMARY_FIELDS } from '../schemas/summary';
import { instantToIso } from '../time/instant';
import type { LocalDate } from '../time/local-date';

/**
 * Database rows → backup rows (docs/JSON_FORMAT.md §5). Instants become ISO strings and local
 * metadata stays home. Written by hand rather than through the Zod codecs: a backup holds up to
 * two million rows, and pages and the background build it without bundling Zod. The tests check
 * the output against `BackupFileSchema`.
 */
type Row = Record<string, unknown>;

function isoFields(row: object, fields: readonly string[]): Row {
  const out: Row = { ...row };
  for (const field of fields) {
    const value = out[field];
    if (typeof value === 'number') {
      out[field] = instantToIso(value);
    }
  }
  return out;
}

/**
 * The row without the fields older rows may still hold (D78). Rows written since are returned as
 * they are, without a copy: a backup holds up to two million of them.
 */
function withoutLegacy(row: object, fields: readonly string[]): Row {
  if (!fields.some((field) => field in row)) {
    return row as Row;
  }
  return Object.fromEntries(Object.entries(row).filter(([key]) => !fields.includes(key)));
}

const ITEM_INSTANTS = ['createdAt', 'updatedAt', 'deletedAt'] as const;
const SESSION_INSTANTS = ['remindedAt', 'startedAt', 'endedAt', 'createdAt', 'updatedAt'] as const;

/** Library rows without the local-only fields (`origin`, `userModified`, `importedAt`). */
function libraryItem(row: ExerciseRow | ProgramRow): Row {
  const { origin: _origin, userModified: _userModified, importedAt: _importedAt, ...item } = row;
  return isoFields(item, ITEM_INSTANTS);
}

export const encodeBackupRow = {
  exercises: (row: ExerciseRow) => libraryItem(row),
  programs: (row: ProgramRow) => libraryItem(row),
  sessions: (row: Session) => isoFields(row, SESSION_INSTANTS),
  exerciseLogs: (row: ExerciseLog) => withoutLegacy(row, LEGACY_LOG_FIELDS),
  dailySummaries: (row: DailySummary) => isoFields(withoutLegacy(row, LEGACY_SUMMARY_FIELDS), ['updatedAt']),
  xpEvents: (row: XpEvent) => isoFields(row, ['at']),
} as const;

export function encodeBackupSettings(settings: Settings): Row {
  const out: Row = {};
  for (const [section, value] of Object.entries(settings)) {
    out[section] = isoFields(value, ['updatedAt']);
  }
  return out;
}

/**
 * Built-in items the user never touched come back with the seed on any install, so backups skip
 * them; edited or deleted ones are kept.
 */
export function isBackedUp(row: ExerciseRow | ProgramRow): boolean {
  return row.origin !== 'builtin' || row.userModified;
}

/** `deskercise-backup-2026-12-15.deskercise.json.gz` (docs/JSON_FORMAT.md §6). */
export function backupFileName(localDate: LocalDate, compressed: boolean, kind: 'backup' | 'safety-backup' = 'backup') {
  return `deskercise-${kind}-${localDate}.deskercise.json${compressed ? '.gz' : ''}`;
}
