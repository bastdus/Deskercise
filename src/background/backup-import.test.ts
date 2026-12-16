import { afterEach, describe, expect, it } from 'vitest';
import { totalsFromHistory } from '@/core/aggregates/totals';
import { importBatches } from '@/core/backup/batches';
import { readBackupFile } from '@/core/backup/read';
import { instantAt } from '@/core/time/zoned';
import { getAggregate, getTotals } from '@/db/aggregates';
import { getMeta } from '@/db/meta';
import { TABLE_NAMES } from '@/db/names';
import { backupChunks } from '@/db/read/backup';
import { openReadStore } from '@/db/read/store';
import type { DeskerciseDb } from '@/db/schema';
import { command, createProfile, deleteProfiles } from '../../tests/fixtures/background';
import { seedHistory } from '../../tests/fixtures/history';
import type { BackgroundApp } from './app';
import { STALE_IMPORT_MS } from './backup-import';

const TODAY = '2026-12-15';
const TZ = 'Europe/Paris';
const NOW = instantAt(TODAY, 10 * 60, TZ);

afterEach(() => deleteProfiles());

async function profile(seed?: number) {
  const created = createProfile();
  created.clock.setTimeZone(TZ);
  created.clock.set(NOW);
  const { app, db } = created.start();
  await app.ensureReady();
  if (seed !== undefined) {
    await seedHistory(db, {
      profile: 'light',
      years: 1,
      devices: 2,
      seed,
      today: TODAY,
      detailMonths: 6,
      timeZone: TZ,
    });
  }
  return { ...created, app, db };
}

async function backupOf(db: DeskerciseDb): Promise<string> {
  const store = await openReadStore(db.name, () => undefined);
  let text = '';
  for await (const chunk of backupChunks(store, { kind: 'full', since: null, now: NOW, appVersion: '0.1.0' })) {
    text += chunk;
  }
  store.close();
  return text;
}

function dataOf(text: string) {
  const read = readBackupFile(JSON.parse(text));
  if (!read.ok) {
    throw new Error(JSON.stringify(read.issues));
  }
  return read.data;
}

/** What the options page does: begin, every batch, commit. */
async function importText(app: BackgroundApp, text: string, maxRows = 500, mode: 'merge' | 'replace' = 'merge') {
  const data = dataOf(text);
  const begun = await command(app, 'import.begin', { source: data.source, kind: data.kind, mode, total: 1 });
  if (!begun.ok) {
    throw new Error(JSON.stringify(begun));
  }
  const { jobId } = begun.result;
  for (const batch of importBatches(data, maxRows)) {
    const sent = await command(app, 'import.batch', { jobId, ...batch });
    if (!sent.ok) {
      throw new Error(JSON.stringify(sent));
    }
  }
  const done = await command(app, 'import.commit', { jobId });
  if (!done.ok) {
    throw new Error(JSON.stringify(done));
  }
  return done.result;
}

/**
 * Every table but the ones that change on each write (meta, jobs). The streak's anchor is left
 * out: the synthetic history writes a streak without one, the app adds it when folding.
 */
async function snapshot(db: DeskerciseDb) {
  const tables = TABLE_NAMES.filter((name) => name !== 'meta' && name !== 'jobs');
  const rows = await Promise.all(tables.map(async (name) => [name, await db.table(name).toArray()] as const));
  return Object.fromEntries(
    rows.map(([name, list]) => [
      name,
      name === 'aggregates'
        ? list.map((row) => (row.key === 'streak' ? { ...row, value: { ...row.value, anchor: undefined } } : row))
        : list,
    ]),
  );
}

// A year of history imported several times per test: slower under coverage on CI runners.
describe('merging a backup', { timeout: 30_000 }, () => {
  it('brings a whole history to a new install, with the same totals and streak', async () => {
    const source = await profile(11);
    const text = await backupOf(source.db);
    const target = await profile();
    expect(await getMeta(target.db, 'onboardingPending')).toBe(true);

    const result = await importText(target.app, text);
    expect(result.added).toBeGreaterThan(100);
    // Restoring on a new device skips the welcome (D68).
    expect(await getMeta(target.db, 'onboardingPending')).toBeUndefined();

    expect(await target.db.sessions.count()).toBe(await source.db.sessions.count());
    expect(await target.db.exerciseLogs.count()).toBe(await source.db.exerciseLogs.count());
    expect(await target.db.dailySummaries.count()).toBe(await source.db.dailySummaries.count());
    expect(await target.db.xpEvents.count()).toBe(await source.db.xpEvents.count());
    // Totals: the source's devices, and consistent with the rows.
    const totals = await getTotals(target.db);
    for (const [device, counters] of Object.entries((await getTotals(source.db)).devices)) {
      expect(totals.devices[device]).toEqual(counters);
    }
    expect(totals).toEqual(
      totalsFromHistory(await target.db.dailySummaries.toArray(), await target.db.xpEvents.toArray()),
    );
    const [sourceStreak, targetStreak] = await Promise.all([
      getAggregate(source.db, 'streak'),
      getAggregate(target.db, 'streak'),
    ]);
    expect({ current: targetStreak?.current, best: targetStreak?.best }).toEqual({
      current: sourceStreak?.current,
      best: sourceStreak?.best,
    });
    // Days whose rows came along are rebuilt here and stay live; older ones arrive rolled up.
    const live = await target.db.dailySummaries.filter((summary) => summary.detail === 'live').count();
    expect(live).toBeGreaterThan(0);
    expect(live).toBeLessThan(await target.db.dailySummaries.count());
  });

  it('changes nothing when the same file is merged again, or merged into itself', async () => {
    const source = await profile(12);
    const text = await backupOf(source.db);
    const target = await profile();
    await importText(target.app, text);
    const before = await snapshot(target.db);
    expect(await importText(target.app, text, 333)).toMatchObject({ added: 0, updated: 0 });
    expect(await snapshot(target.db)).toEqual(before);

    const own = await snapshot(source.db);
    expect(await importText(source.app, text)).toMatchObject({ added: 0, updated: 0 });
    expect(await snapshot(source.db)).toEqual(own);
  });

  it('brings settings back over fresh defaults, but not over a newer change', async () => {
    const source = await profile();
    await command(source.app, 'settings.update', { goal: { dailyBreaks: 9 }, general: { theme: 'dark' } });
    const text = await backupOf(source.db);
    const target = await profile();
    target.clock.advance(60_000);
    await command(target.app, 'settings.update', { general: { theme: 'light' } });
    await importText(target.app, text);
    const settings = await target.db.settings.get('settings');
    expect(settings?.goal.dailyBreaks).toBe(9);
    expect(settings?.general.theme).toBe('light');
  });

  it('keeps an edited built-in exercise, and stops when cancelled', async () => {
    const source = await profile();
    const [exercise] = await source.db.exercises.toArray();
    await source.db.exercises.update(exercise?.id ?? '', {
      userModified: true,
      name: 'My neck tilt',
      updatedAt: NOW - 10,
    });
    const text = await backupOf(source.db);
    const target = await profile();
    const data = dataOf(text);
    const begun = await command(target.app, 'import.begin', {
      source: 'backup',
      kind: 'full',
      mode: 'merge',
      total: 1,
    });
    const jobId = begun.ok ? begun.result.jobId : '';
    const [first] = [...importBatches(data)];
    expect(await command(target.app, 'import.batch', { jobId, ...first })).toMatchObject({ ok: true });
    expect(await target.db.exercises.get(exercise?.id ?? '')).toMatchObject({
      name: 'My neck tilt',
      origin: 'builtin',
      userModified: true,
    });
    expect(await command(target.app, 'import.cancel', { jobId })).toMatchObject({ ok: true });
    expect(await command(target.app, 'import.batch', { jobId, ...first })).toMatchObject({
      ok: false,
      error: { code: 'invalid', messageKey: 'errors.importStopped' },
    });
    expect((await target.db.jobs.get(jobId))?.state).toBe('cancelled');
  });

  it('finishes an import its page abandoned', async () => {
    const target = await profile();
    const begun = await command(target.app, 'import.begin', {
      source: 'backup',
      kind: 'full',
      mode: 'merge',
      total: 10,
    });
    const jobId = begun.ok ? begun.result.jobId : '';
    target.clock.advance(STALE_IMPORT_MS + 1);
    await target.app.maintenance.run();
    expect((await target.db.jobs.get(jobId))?.state).toBe('cancelled');
  });

  it('accepts a rescue file and leaves its damaged rows out', async () => {
    const source = await profile(13);
    const tables = Object.fromEntries(
      await Promise.all(TABLE_NAMES.map(async (name) => [name, await source.db.table(name).toArray()])),
    );
    (tables.sessions as unknown[]).push({ id: 'broken' });
    const rescue = JSON.stringify({
      format: 'deskercise-rescue',
      version: 1,
      exportedAt: '2026-12-15T09:00:00.000Z',
      tables,
      unreadable: [],
    });
    const data = dataOf(rescue);
    expect(data).toMatchObject({ source: 'rescue', skipped: 1 });
    const target = await profile();
    await importText(target.app, rescue);
    expect(await target.db.sessions.count()).toBe(await source.db.sessions.count());
    expect(await getTotals(target.db)).toEqual(
      totalsFromHistory(await target.db.dailySummaries.toArray(), await target.db.xpEvents.toArray()),
    );
  });

  it('replaces everything with a backup, keeping this device and its install date', async () => {
    const source = await profile(14);
    const text = await backupOf(source.db);
    const target = await profile(15);
    const [deviceId, installedAt] = await Promise.all([
      target.db.meta.get('deviceId'),
      target.db.meta.get('installedAt'),
    ]);
    const before = new Set((await target.db.sessions.toArray()).map((session) => session.id));

    await importText(target.app, text, 500, 'replace');

    for (const table of ['sessions', 'exerciseLogs', 'dailySummaries', 'xpEvents', 'timeOff'] as const) {
      expect(await target.db.table(table).count(), table).toBe(await source.db.table(table).count());
    }
    expect((await target.db.sessions.toArray()).some((session) => before.has(session.id))).toBe(false);
    expect((await getTotals(target.db)).devices).toEqual((await getTotals(source.db)).devices);
    expect(await target.db.settings.toArray()).toEqual(await source.db.settings.toArray());
    expect(await target.db.meta.get('deviceId')).toEqual(deviceId);
    expect(await target.db.meta.get('installedAt')).toEqual(installedAt);
    // Built-in content is back, ready for the next seed check.
    expect(await target.db.exercises.count()).toBe(await source.db.exercises.count());
  });

  it('marks a stopped replacement as unfinished, and importing the file again completes it', async () => {
    const source = await profile(16);
    const text = await backupOf(source.db);
    const target = await profile(17);
    const begun = await command(target.app, 'import.begin', {
      source: 'backup',
      kind: 'full',
      mode: 'replace',
      total: 1,
    });
    const jobId = begun.ok ? begun.result.jobId : '';
    const [first] = importBatches(dataOf(text), 500);
    await command(target.app, 'import.batch', { jobId, ...first });
    await command(target.app, 'import.cancel', { jobId });
    expect(await target.db.jobs.get(jobId)).toMatchObject({ state: 'failed', error: 'interrupted' });

    await importText(target.app, text, 500, 'replace');
    expect(await target.db.sessions.count()).toBe(await source.db.sessions.count());

    const incremental = await command(target.app, 'import.begin', {
      source: 'backup',
      kind: 'incremental',
      mode: 'replace',
      total: 1,
    });
    expect(incremental.ok).toBe(false);
  });
});
