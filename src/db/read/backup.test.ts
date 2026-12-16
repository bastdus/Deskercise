import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BackupFileSchema } from '@/core/schemas/envelope';
import { instantAt } from '@/core/time/zoned';
import { command, createProfile, deleteProfiles } from '../../../tests/fixtures/background';
import { seedHistory } from '../../../tests/fixtures/history';
import type { DeskerciseDb } from '../schema';
import { type BackupCounts, BackupError, type BackupOptions, backupChunks } from './backup';
import { openReadStore, type ReadStore } from './store';

const TODAY = '2026-12-15';
const TZ = 'Europe/Paris';
const NOW = instantAt(TODAY, 10 * 60, TZ);

let db: DeskerciseDb;
let store: ReadStore;
let app: ReturnType<ReturnType<typeof createProfile>['start']>['app'];

beforeEach(async () => {
  const profile = createProfile();
  profile.clock.setTimeZone(TZ);
  profile.clock.set(NOW);
  ({ app, db } = profile.start());
  await app.ensureReady();
  await seedHistory(db, {
    profile: 'light',
    years: 1,
    devices: 2,
    seed: 7,
    today: TODAY,
    detailMonths: 6,
    timeZone: TZ,
  });
  store = await openReadStore(db.name, () => undefined);
});

afterEach(async () => {
  store.close();
  await deleteProfiles();
});

async function backupText(options: Partial<BackupOptions> = {}, counts: Partial<BackupCounts> = {}) {
  let text = '';
  for await (const chunk of backupChunks(
    store,
    { kind: 'full', since: null, now: NOW, appVersion: '0.1.0', ...options },
    counts,
  )) {
    text += chunk;
  }
  return text;
}

describe('backup files', () => {
  it('writes every table as a valid backup, page by page', async () => {
    const counts: Partial<BackupCounts> = {};
    const text = await backupText({}, counts);
    const file = BackupFileSchema.parse(JSON.parse(text));
    expect(file.data.kind).toBe('full');
    expect(file.data.device.deviceId).toBe((await db.meta.get('deviceId'))?.value);
    expect(file.data.history.sessions).toHaveLength(await db.sessions.count());
    expect(file.data.history.exerciseLogs).toHaveLength(await db.exerciseLogs.count());
    expect(file.data.history.dailySummaries).toHaveLength(await db.dailySummaries.count());
    expect(file.data.history.xpEvents).toHaveLength(await db.xpEvents.count());
    expect(counts.sessions).toBe(file.data.history.sessions.length);
    expect(file.data.history.sessions.length).toBeGreaterThan(100);
    // Instants come back to the stored values.
    const session = file.data.history.sessions[0];
    expect(session).toEqual(await db.sessions.get(session?.id ?? ''));
    // The same file whatever the page size.
    expect(await backupText({ pageSize: 7 })).toBe(text);
  });

  it('skips untouched built-ins and keeps edited ones without local fields', async () => {
    const [first, second] = await db.exercises.toArray();
    expect(JSON.parse(await backupText()).data.library.exercises).toEqual([]);
    await db.exercises.update(first?.id ?? '', { userModified: true });
    await db.exercises.update(second?.id ?? '', { origin: 'user' });
    const file = BackupFileSchema.parse(JSON.parse(await backupText()));
    expect(file.data.library.exercises.map((exercise) => exercise.id).sort()).toEqual([first?.id, second?.id].sort());
    expect(file.data.library.exercises[0]).not.toHaveProperty('origin');
    expect(file.data.library.exercises[0]).not.toHaveProperty('userModified');
  });

  it('writes only what changed since the last backup, with the logs of those sessions', async () => {
    const sessions = await db.sessions.orderBy('updatedAt').toArray();
    const since = sessions[sessions.length - 20]?.updatedAt ?? 0;
    const changed = sessions.filter((session) => session.updatedAt > since);
    const text = await backupText({ kind: 'incremental', since });
    const file = BackupFileSchema.parse(JSON.parse(text));
    expect(file.data.since).toBe(since);
    expect(file.data.history.sessions.map((session) => session.id).sort()).toEqual(
      changed.map((session) => session.id).sort(),
    );
    const ids = new Set(changed.map((session) => session.id));
    const logs = (await db.exerciseLogs.toArray()).filter((log) => ids.has(log.sessionId));
    expect(file.data.history.exerciseLogs.map((log) => log.id).sort()).toEqual(logs.map((log) => log.id).sort());
    expect(file.data.history.xpEvents.every((event) => event.at > since)).toBe(true);
    expect(file.data.history.dailySummaries.every((summary) => summary.updatedAt > since)).toBe(true);
    // Settings and counters always travel whole.
    expect(Object.keys(file.data.settings)).toContain('backup');
  });

  it('refuses an incremental backup without a start', async () => {
    await expect(backupText({ kind: 'incremental', since: null })).rejects.toBeInstanceOf(BackupError);
  });

  it('remembers the last backup, never in the future and never backwards', async () => {
    const first = await command(app, 'backup.recorded', { kind: 'full', until: NOW - 1000 });
    expect(first).toMatchObject({ ok: true, result: { lastBackupAt: NOW - 1000 } });
    const second = await command(app, 'backup.recorded', { kind: 'incremental', until: NOW + 60_000 });
    // Clamped to now, never in the future.
    expect(second).toMatchObject({ ok: true, result: { lastBackupAt: NOW } });
    const stale = await command(app, 'backup.recorded', { kind: 'full', until: NOW - 5000 });
    expect(stale).toMatchObject({ ok: true, result: { lastBackupAt: NOW } });
    expect(await db.meta.get('lastBackupAt')).toEqual({ key: 'lastBackupAt', value: NOW });
  });

  it('leaves out the fields older rows still hold (D78)', async () => {
    const [log] = await db.exerciseLogs.limit(1).toArray();
    const [summary] = await db.dailySummaries.limit(1).toArray();
    if (!log || !summary) {
      throw new Error('history expected');
    }
    await db.exerciseLogs.put({ ...log, zone: 'legs', tags: [], discreet: true } as typeof log);
    await db.dailySummaries.put({ ...summary, byZone: {}, discreetBreaks: 0 } as typeof summary);
    const file = JSON.parse(await backupText());
    expect(file.data.history.exerciseLogs.find((row: { id: string }) => row.id === log.id)).toEqual(log);
    const written = file.data.history.dailySummaries.find(
      (row: { localDate: string; deviceId: string }) =>
        row.localDate === summary.localDate && row.deviceId === summary.deviceId,
    );
    expect(written).not.toHaveProperty('byZone');
    expect(written).not.toHaveProperty('discreetBreaks');
    expect(Object.keys(file.data.library)).toEqual(['exercises', 'programs']);
    expect(Object.keys(file.data.progress)).toEqual(['carryOver']);
  });
});
