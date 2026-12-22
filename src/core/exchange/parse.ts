import { upgradeLegacyLibrary } from '../library/legacy';
import { FILE_SCHEMAS, type FileType, FORMAT, SCHEMA_VERSION } from '../schemas/envelope';
import type { Exercise, Program } from '../schemas/library';
import type { z } from '../schemas/zod';
import { jsonDepth, MAX_JSON_DEPTH, SHARE_MAX_BYTES } from './limits';
import { findMediaProblems } from './media-guard';
import { findUnknownFields } from './unknown-fields';

export const SHARE_TYPES = ['exercise', 'exercises', 'program', 'programs'] as const;
export type ShareType = (typeof SHARE_TYPES)[number];

/**
 * A problem found in an imported file, ready to be translated: `key` is a message key, the rest
 * are parameters ("Exercise 3 (“Neck rolls”): instructions are longer than 1,000 characters").
 */
export interface ImportIssue {
  key: string;
  item?: { kind: 'exercise' | 'program'; position?: number; name?: string };
  field?: string;
  params?: Record<string, string | number>;
}

/** What a share file holds, whatever its type. */
export interface ShareContents {
  type: ShareType;
  exercises: Exercise[];
  programs: Program[];
  authorNickname: string | undefined;
}

export type ParseResult =
  { ok: true; contents: ShareContents; unknownFields: string[] } | { ok: false; issues: ImportIssue[] };

const fail = (...issues: ImportIssue[]): ParseResult => ({ ok: false, issues });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Message keys set by our schemas look like `text.tooLong`; Zod's own messages are sentences. */
const MESSAGE_KEY = /^[a-z]+(\.[a-zA-Z]+)+$/;

function rawName(raw: unknown, path: readonly PropertyKey[]): string | undefined {
  let value: unknown = raw;
  for (const segment of path) {
    value = isRecord(value) || Array.isArray(value) ? (value as Record<PropertyKey, unknown>)[segment] : undefined;
  }
  const name = isRecord(value) ? value.name : undefined;
  return typeof name === 'string' ? name.slice(0, 80) : undefined;
}

/** Turn a Zod issue into an import issue that names the item and the field. */
export function describeIssue(issue: z.core.$ZodIssue, raw: unknown): ImportIssue {
  const path = issue.path;
  const key = MESSAGE_KEY.test(issue.message) ? issue.message : `validation.${issue.code}`;
  const params: Record<string, string | number> = {};
  if (issue.code === 'too_big') {
    params.max = Number(issue.maximum);
  } else if (issue.code === 'too_small') {
    params.min = Number(issue.minimum);
  }
  const result: ImportIssue = { key, ...(Object.keys(params).length > 0 ? { params } : {}) };
  // data.exercise.<field> · data.exercises[i].<field> · data.program.<field> · data.programs[i].<field>
  const [root, collection, second, ...rest] = path;
  if (root !== 'data' || typeof collection !== 'string') {
    return path.length > 0 ? { ...result, field: path.join('.') } : result;
  }
  const kind = collection.startsWith('exercise')
    ? 'exercise'
    : collection.startsWith('program')
      ? 'program'
      : undefined;
  if (!kind) {
    return { ...result, field: path.slice(1).join('.') };
  }
  const indexed = typeof second === 'number';
  const itemPath = indexed ? path.slice(0, 3) : path.slice(0, 2);
  const fieldPath = indexed ? rest : path.slice(2);
  const name = rawName(raw, itemPath);
  return {
    ...result,
    item: { kind, ...(indexed ? { position: second + 1 } : {}), ...(name === undefined ? {} : { name }) },
    ...(fieldPath.length > 0 ? { field: fieldPath.join('.') } : {}),
  };
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Read a share file (docs/JSON_FORMAT.md §7–8): size cap, JSON, envelope, version, depth, media
 * guard, then strict validation. Every file is untrusted; nothing here renders or fetches anything.
 */
export function parseShareText(text: string): ParseResult {
  if (text.length > SHARE_MAX_BYTES || byteLength(text) > SHARE_MAX_BYTES) {
    return fail({ key: 'import.tooLarge', params: { maxKb: SHARE_MAX_BYTES / 1024 } });
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail({ key: 'import.notJson' });
  }
  if (isRecord(raw) && isRecord(raw.data)) {
    raw = { ...raw, data: upgradeLegacyLibrary(raw.data) };
  }
  if (!isRecord(raw) || raw.format !== FORMAT) {
    return fail({ key: 'import.notDeskercise' });
  }
  const version = raw.schemaVersion;
  if (typeof version === 'number' && Number.isInteger(version) && version > SCHEMA_VERSION) {
    return fail({ key: 'import.newerVersion', params: { version } });
  }
  const type = raw.type;
  if (type === 'backup') {
    return fail({ key: 'import.backupNotSupported' });
  }
  // Drafts of the format had challenges (D85): say so rather than "unknown type".
  if (type === 'challenge') {
    return fail({ key: 'import.challengeNotSupported' });
  }
  if (typeof type !== 'string' || !(SHARE_TYPES as readonly string[]).includes(type)) {
    return fail({ key: 'import.unknownType' });
  }
  if (jsonDepth(raw, MAX_JSON_DEPTH + 1) > MAX_JSON_DEPTH) {
    return fail({ key: 'import.tooDeep', params: { max: MAX_JSON_DEPTH } });
  }
  const media = findMediaProblems(raw);
  if (media.length > 0) {
    return fail(...media.slice(0, 5).map((problem) => ({ key: 'import.media', params: { path: problem.path } })));
  }

  const parsed = FILE_SCHEMAS[type as FileType].safeParse(raw);
  if (!parsed.success) {
    return fail(...parsed.error.issues.slice(0, 20).map((issue) => describeIssue(issue, raw)));
  }
  const file = parsed.data;
  const contents = shareContents(file);
  if (!contents) {
    return fail({ key: 'import.unknownType' });
  }
  return { ok: true, contents, unknownFields: findUnknownFields(raw, file) };
}

function shareContents(file: z.output<(typeof FILE_SCHEMAS)[FileType]>): ShareContents | undefined {
  const authorNickname = file.author.nickname;
  switch (file.type) {
    case 'exercise':
      return { type: file.type, exercises: [file.data.exercise], programs: [], authorNickname };
    case 'exercises':
      return { type: file.type, exercises: file.data.exercises, programs: [], authorNickname };
    case 'program':
      return { type: file.type, exercises: file.data.exercises, programs: [file.data.program], authorNickname };
    case 'programs':
      return { type: file.type, exercises: file.data.exercises, programs: file.data.programs, authorNickname };
    default:
      return undefined;
  }
}
