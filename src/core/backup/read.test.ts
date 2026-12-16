import { describe, expect, it } from 'vitest';
import { createDefaultSettings } from '../schemas/settings';
import { importBatches, previewBackup } from './batches';
import { encodeBackupSettings } from './encode';
import { type BackupData, emptyRows, readBackupFile } from './read';

const PROGRAM = '0199a8e0-0000-7000-8000-100000000001';
const AT = Date.UTC(2026, 11, 15, 9);
const DEVICE = '0199a8e0-0000-7000-8000-00000000d001';
const CARRIED = { xp: 120, breaks: 3, activeSeconds: 600 };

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
      library: { exercises: [], programs: [] },
      history: { sessions: [], exerciseLogs: [], dailySummaries: [], xpEvents: [] },
      progress: { carryOver: {} },
      ...data,
    },
    ...overrides,
  };
}

describe('reading a backup file', () => {
  it('reads a valid backup, instants in milliseconds, unknown fields stripped', () => {
    const result = readBackupFile(backup({ extra: true }, { progress: { carryOver: { [DEVICE]: CARRIED } } }));
    expect(result).toMatchObject({
      ok: true,
      data: { source: 'backup', kind: 'full', exportedAt: AT, deviceId: DEVICE, carryOver: { [DEVICE]: CARRIED } },
    });
    expect(result.ok && result.data.settings?.backup.updatedAt).toBe(AT);
  });

  it('reads a backup written before D78, ignoring badges, milestones, quests, challenges and old details', () => {
    const session = '0199a8e0-0000-7000-8000-00000000000a';
    const log = {
      id: `${session}:0`,
      sessionId: session,
      deviceId: DEVICE,
      localDate: '2026-12-15',
      exerciseId: '0199a8e0-0000-7000-8000-00000000000e',
      index: 0,
      status: 'done',
      measure: { kind: 'duration', seconds: 30 },
      activeSeconds: 30,
      xp: 12,
    };
    const summary = {
      localDate: '2026-12-15',
      deviceId: DEVICE,
      reminders: 1,
      completed: 1,
      partial: 0,
      skipped: 0,
      missed: 0,
      manual: 0,
      counted: 1,
      exercisesDone: 1,
      activeSeconds: 30,
      sessionXp: 50,
      goalSnapshot: 6,
      workdaySnapshot: true,
      detail: 'live',
      revision: 1,
      updatedAt: '2026-12-15T09:00:00.000Z',
    };
    const result = readBackupFile(
      backup(
        {},
        {
          library: {
            exercises: [],
            programs: [],
            challenges: [
              {
                id: '0199a8e0-0000-7000-8000-000000000c01',
                createdAt: '2026-12-15T09:00:00.000Z',
                updatedAt: '2026-12-15T09:00:00.000Z',
                name: 'Five days',
                programId: PROGRAM,
                goal: { kind: 'program-days', count: 5, consecutiveWorkdays: false },
              },
            ],
          },
          history: {
            sessions: [],
            exerciseLogs: [{ ...log, zone: 'legs', tags: [], discreet: true }],
            dailySummaries: [
              {
                ...summary,
                discreetBreaks: 1,
                firstStartMinute: 600,
                lastStartMinute: 600,
                byZone: { legs: { count: 1, seconds: 30 } },
                byExercise: {},
                byProgram: {},
                byTag: {},
              },
            ],
            xpEvents: [],
          },
          progress: {
            achievements: [
              { id: 'first-backup', unlockedAt: '2026-12-15T09:00:00.000Z', localDate: '2026-12-15', deviceId: DEVICE },
            ],
            milestones: [{ id: 'first-backup', at: '2026-12-15T09:00:00.000Z' }],
            quests: [],
            carryOver: { [DEVICE]: CARRIED },
          },
        },
      ),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(Object.keys(result.data.rows).sort()).toEqual([
      'dailySummaries',
      'exerciseLogs',
      'exercises',
      'programs',
      'sessions',
      'xpEvents',
    ]);
    expect(result.data.rows.exerciseLogs).toEqual([log]);
    expect(result.data.rows.dailySummaries).toEqual([{ ...summary, updatedAt: AT }]);
    expect(result.data.carryOver).toEqual({ [DEVICE]: CARRIED });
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
