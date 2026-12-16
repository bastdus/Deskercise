import { jsonDepth, MAX_JSON_DEPTH } from '../exchange/limits';
import { firstMediaProblems } from '../exchange/media-guard';
import { describeIssue, type ImportIssue, SHARE_TYPES } from '../exchange/parse';
import { upgradeLegacyLibrary } from '../library/legacy';
import { type CarryOverMap, CarryOverMapSchema } from '../schemas/aggregates';
import { BackupFileSchema, FORMAT, SCHEMA_VERSION } from '../schemas/envelope';
import {
  type AchievementUnlock,
  AchievementUnlockSchema,
  type ExerciseLog,
  ExerciseLogSchema,
  type Milestone,
  MilestoneSchema,
  type QuestInstance,
  QuestInstanceSchema,
  type Session,
  SessionSchema,
  type XpEvent,
  XpEventSchema,
} from '../schemas/history';
import {
  type Challenge,
  ChallengeSchema,
  type Exercise,
  ExerciseSchema,
  type Program,
  ProgramSchema,
  type TimeOff,
  TimeOffSchema,
} from '../schemas/library';
import { UuidSchema } from '../schemas/primitives';
import { type Settings, SettingsSchema } from '../schemas/settings';
import { type DailySummary, DailySummarySchema } from '../schemas/summary';
import type { z } from '../schemas/zod';
import { isoToInstant } from '../time/instant';

/** Backups: ≤ 25 MB compressed, ≤ 100 MB of JSON (docs/JSON_FORMAT.md §8). */
export const BACKUP_MAX_COMPRESSED_BYTES = 25 * 1024 * 1024;
export const BACKUP_MAX_BYTES = 100 * 1024 * 1024;

/** Settings fields whose names look like media to the media guard. */
const FORMAT_KEYS = new Set(['sounds', 'soundSet']);

/** The rows a backup brings, as the database stores them (instants in milliseconds). */
export interface ImportRows {
  exercises: Exercise[];
  programs: Program[];
  timeOff: TimeOff[];
  challenges: Challenge[];
  sessions: Session[];
  exerciseLogs: ExerciseLog[];
  dailySummaries: DailySummary[];
  xpEvents: XpEvent[];
  achievements: AchievementUnlock[];
  milestones: Milestone[];
  quests: QuestInstance[];
}

export type ImportTable = keyof ImportRows;

export const IMPORT_TABLES = [
  'exercises',
  'programs',
  'timeOff',
  'challenges',
  'sessions',
  'exerciseLogs',
  'dailySummaries',
  'xpEvents',
  'achievements',
  'milestones',
  'quests',
] as const satisfies readonly ImportTable[];

export interface BackupData {
  /** A backup file, or the raw dump of the recovery screen. */
  source: 'backup' | 'rescue';
  kind: 'full' | 'incremental';
  exportedAt: number;
  /** The device that wrote the file, when known. */
  deviceId: string | undefined;
  settings: Settings | undefined;
  carryOver: CarryOverMap;
  rows: ImportRows;
  /** Rescue files only: damaged rows left out. */
  skipped: number;
}

export type BackupReadResult = { ok: true; data: BackupData } | { ok: false; issues: ImportIssue[] };

const fail = (...issues: ImportIssue[]): BackupReadResult => ({ ok: false, issues });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function emptyRows(): ImportRows {
  return {
    exercises: [],
    programs: [],
    timeOff: [],
    challenges: [],
    sessions: [],
    exerciseLogs: [],
    dailySummaries: [],
    xpEvents: [],
    achievements: [],
    milestones: [],
    quests: [],
  };
}

/**
 * Read a parsed backup or rescue file (docs/JSON_FORMAT.md §7–8). Every file is untrusted: the
 * envelope, the depth and the media guard come first, then strict validation, which strips
 * unknown fields and turns ISO instants into milliseconds.
 */
export function readBackupFile(input: unknown): BackupReadResult {
  const raw = upgradeLegacyBackup(input);
  if (isRecord(raw) && raw.format === 'deskercise-rescue') {
    return raw.version === 1 && isRecord(raw.tables)
      ? readRescue(raw.tables, raw.exportedAt)
      : fail({ key: 'import.unknownType' });
  }
  if (!isRecord(raw) || raw.format !== FORMAT) {
    return fail({ key: 'import.notBackup' });
  }
  const version = raw.schemaVersion;
  if (typeof version === 'number' && Number.isInteger(version) && version > SCHEMA_VERSION) {
    return fail({ key: 'import.newerVersion', params: { version } });
  }
  if ((SHARE_TYPES as readonly unknown[]).includes(raw.type)) {
    return fail({ key: 'import.shareFile' });
  }
  if (raw.type !== 'backup') {
    return fail({ key: 'import.unknownType' });
  }
  if (jsonDepth(raw, MAX_JSON_DEPTH + 1) > MAX_JSON_DEPTH) {
    return fail({ key: 'import.tooDeep', params: { max: MAX_JSON_DEPTH } });
  }
  const media = firstMediaProblems(raw, { allowedKeys: FORMAT_KEYS });
  if (media.length > 0) {
    return fail(...media.map((problem) => ({ key: 'import.media', params: { path: problem.path } })));
  }
  const parsed = BackupFileSchema.safeParse(raw);
  if (!parsed.success) {
    return fail(...parsed.error.issues.slice(0, 20).map((issue) => describeIssue(issue, raw)));
  }
  const { data, exportedAt } = parsed.data;
  return {
    ok: true,
    data: {
      source: 'backup',
      kind: data.kind,
      exportedAt,
      deviceId: data.device.deviceId,
      settings: data.settings,
      carryOver: data.progress.carryOver,
      rows: {
        ...data.library,
        ...data.history,
        achievements: data.progress.achievements,
        milestones: data.progress.milestones,
        quests: data.progress.quests,
      },
      skipped: 0,
    },
  };
}

/** A backup or rescue file from before D72, its library brought to today's shape. */
function upgradeLegacyBackup(raw: unknown): unknown {
  if (!isRecord(raw)) {
    return raw;
  }
  if (isRecord(raw.tables)) {
    return { ...raw, tables: upgradeLegacyLibrary(raw.tables) };
  }
  return isRecord(raw.data) && isRecord(raw.data.library)
    ? { ...raw, data: { ...raw.data, library: upgradeLegacyLibrary(raw.data.library) } }
    : raw;
}

const RESCUE_SCHEMAS = {
  exercises: ExerciseSchema,
  programs: ProgramSchema,
  timeOff: TimeOffSchema,
  challenges: ChallengeSchema,
  sessions: SessionSchema,
  exerciseLogs: ExerciseLogSchema,
  dailySummaries: DailySummarySchema,
  xpEvents: XpEventSchema,
  achievements: AchievementUnlockSchema,
  milestones: MilestoneSchema,
  quests: QuestInstanceSchema,
} as const satisfies Record<ImportTable, z.ZodType>;

/**
 * A rescue dump holds raw rows of a damaged database: each row is checked on its own, and the
 * ones that fail are left out and counted instead of refusing the whole file.
 */
function readRescue(tables: Record<string, unknown>, exportedAt: unknown): BackupReadResult {
  if (jsonDepth(tables, MAX_JSON_DEPTH + 1) > MAX_JSON_DEPTH) {
    return fail({ key: 'import.tooDeep', params: { max: MAX_JSON_DEPTH } });
  }
  const media = firstMediaProblems(tables, { allowedKeys: FORMAT_KEYS });
  if (media.length > 0) {
    return fail(...media.map((problem) => ({ key: 'import.media', params: { path: problem.path } })));
  }
  let skipped = 0;
  const list = (name: string): unknown[] => {
    const value = tables[name];
    return Array.isArray(value) ? value : [];
  };
  const rows = emptyRows();
  for (const table of IMPORT_TABLES) {
    const schema = RESCUE_SCHEMAS[table] as z.ZodType;
    const valid: unknown[] = [];
    for (const row of list(table)) {
      const parsed = schema.safeParse(row);
      if (parsed.success) {
        valid.push(parsed.data);
      } else {
        skipped++;
      }
    }
    (rows[table] as unknown[]) = valid;
  }
  const value = (name: string, key: string) =>
    list(name).find((row): row is { value: unknown } => isRecord(row) && row.key === key)?.value;
  const settings = SettingsSchema.safeParse(list('settings')[0]);
  const carryOver = CarryOverMapSchema.safeParse(value('aggregates', 'carryOver') ?? {});
  const deviceId = UuidSchema.safeParse(value('meta', 'deviceId'));
  let at = 0;
  try {
    at = typeof exportedAt === 'string' ? isoToInstant(exportedAt) : 0;
  } catch {
    // An unreadable date is shown as unknown; the rows matter, not the label.
  }
  return {
    ok: true,
    data: {
      source: 'rescue',
      kind: 'full',
      exportedAt: at,
      deviceId: deviceId.success ? deviceId.data : undefined,
      settings: settings.success ? settings.data : undefined,
      carryOver: carryOver.success ? carryOver.data : {},
      rows,
      skipped: skipped + (settings.success ? 0 : 1),
    },
  };
}
