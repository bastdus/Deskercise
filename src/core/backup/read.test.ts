import { describe, expect, it } from 'vitest';
import { createDefaultSettings } from '../schemas/settings';
import { importBatches, previewBackup } from './batches';
import { encodeBackupSettings } from './encode';
import { type BackupData, emptyRows, readBackupFile } from './read';

const PROGRAM = '0199a8e0-0000-7000-8000-100000000001';
const AT = Date.UTC(2026, 11, 15, 9);
const DEVICE = '0199a8e0-0000-7000-8000-00000000d001';

function backup(overrides: Record<string, unknown> = {}, data: Record<string, unknown> = {}) {
  return {
    format: 'deskercise',
    schemaVersion: 1,
    type: 'backup',
    exportedAt: '2026-12-15T09:00:00.000Z',
    appVersion: '0.1.0',
    author: {},
    data: {
      kind: 'full',
      since: null,
      until: '2026-12-15T09:00:00.000Z',
      device: { deviceId: DEVICE },
      settings: encodeBackupSettings(createDefaultSettings(AT, [PROGRAM])),
      library: { exercises: [], programs: [], timeOff: [], challenges: [] },
      history: { sessions: [], exerciseLogs: [], dailySummaries: [], xpEvents: [] },
      progress: { achievements: [], milestones: [], quests: [], carryOver: {} },
      ...data,
    },
    ...overrides,
  };
}

describe('reading a backup file', () => {
  it('reads a valid backup, instants in milliseconds, unknown fields stripped', () => {
    const result = readBackupFile(
      backup(
        { extra: true },
        {
          progress: {
            achievements: [],
            milestones: [{ id: 'first-backup', at: '2026-12-15T09:00:00.000Z' }],
            quests: [],
            carryOver: {},
          },
        },
      ),
    );
    expect(result).toMatchObject({
      ok: true,
      data: { source: 'backup', kind: 'full', exportedAt: AT, deviceId: DEVICE },
    });
    expect(result.ok && result.data.rows.milestones).toEqual([{ id: 'first-backup', at: AT }]);
    expect(result.ok && result.data.settings?.backup.updatedAt).toBe(AT);
  });

  it('refuses what is not a backup, with a reason', () => {
    expect(readBackupFile({ hello: 1 })).toEqual({ ok: false, issues: [{ key: 'import.notBackup' }] });
    expect(readBackupFile(backup({ type: 'program' }))).toEqual({ ok: false, issues: [{ key: 'import.shareFile' }] });
    expect(readBackupFile(backup({ schemaVersion: 2 }))).toMatchObject({
      ok: false,
      issues: [{ key: 'import.newerVersion', params: { version: 2 } }],
    });
    expect(readBackupFile(backup({ type: 'mystery' }))).toMatchObject({ issues: [{ key: 'import.unknownType' }] });
    expect(readBackupFile(backup({ coverImage: 'x' }))).toMatchObject({
      issues: [{ key: 'import.media', params: { path: 'coverImage' } }],
    });
    const broken = readBackupFile(backup({}, { kind: 'incremental' }));
    expect(broken).toMatchObject({ ok: false, issues: [{ key: 'backup.sinceRequired' }] });
  });
});

describe('import batches', () => {
  const day = (localDate: string, count: number) =>
    Array.from({ length: count }, (_, index) => ({ id: `${localDate}:${index}`, localDate, deviceId: DEVICE }));

  it('sends settings and the library first, then whole days within the size', () => {
    const rows = emptyRows();
    rows.exercises = Array.from({ length: 7 }, (_, index) => ({ id: `e${index}`, deletedAt: undefined })) as never[];
    rows.sessions = [...day('2026-12-01', 3), ...day('2026-12-02', 4), ...day('2026-12-03', 12)] as never[];
    rows.exerciseLogs = day('2026-12-02', 2) as never[];
    const data: BackupData = {
      source: 'backup',
      kind: 'full',
      exportedAt: AT,
      deviceId: DEVICE,
      settings: createDefaultSettings(AT, [PROGRAM]),
      carryOver: {},
      rows,
      skipped: 0,
    };
    const batches = [...importBatches(data, 5)];
    expect(batches[0]?.settings).toBeDefined();
    expect(batches[0]?.rows.exercises).toHaveLength(5);
    expect(batches[1]?.rows.exercises).toHaveLength(2);
    // History: 3 rows, then 6 rows (one day travels whole), then a 12-row day alone.
    const history = batches.filter((batch) => batch.rows.sessions);
    expect(history.map((batch) => batch.rows.sessions?.map((session) => session.localDate)[0])).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]);
    expect(history[1]?.rows.exerciseLogs).toHaveLength(2);
    const sent = batches.flatMap((batch) => Object.values(batch.rows).flat());
    expect(sent).toHaveLength(7 + 19 + 2);
    expect(previewBackup(data)).toMatchObject({ libraryItems: 7, total: 28, days: 0 });
  });
});
