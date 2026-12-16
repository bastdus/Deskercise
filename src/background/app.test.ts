import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAggregate, setAggregate } from '@/db/aggregates';
import { getMeta } from '@/db/meta';
import { runWriteUnit } from '@/db/write/unit';
import { dispatchCommand } from '@/messaging/server';
import { command, createProfile, deleteProfiles } from '../../tests/fixtures/background';
import { NOW } from '../../tests/fixtures/durability';
import { DEFAULT_PROGRAM_SLUGS, loadBuiltins } from './builtins';

afterEach(deleteProfiles);

describe('first start', () => {
  it('creates the device, default settings and built-in content, then writes the mirror', async () => {
    const profile = createProfile();
    const { app, db } = profile.start();
    expect(await app.ensureReady()).toEqual({ diagnosis: 'fresh-install', safeMode: false, mirrorAvailable: false });

    const builtins = loadBuiltins();
    expect(await db.exercises.count()).toBe(builtins.exercises.length);
    expect(await db.programs.count()).toBe(builtins.programs.length);
    const settings = await db.settings.get('settings');
    expect(settings?.programs.activeIds).toHaveLength(DEFAULT_PROGRAM_SLUGS.length);
    expect((await db.exercises.toArray()).every((row) => row.origin === 'builtin' && !row.userModified)).toBe(true);

    const mirror = profile.mirror();
    expect(mirror?.deviceId).toBe(await getMeta(db, 'deviceId'));
    expect(mirror?.writeSeq).toBe(1);
    expect(mirror?.settings).toEqual(expect.objectContaining({ goal: settings?.goal }));
  });

  it('asks for the welcome in the popup until it is finished, and only on a fresh install', async () => {
    const profile = createProfile();
    const { app, db } = profile.start();
    await app.ensureReady();
    expect(await getMeta(db, 'onboardingPending')).toBe(true);
    expect(await command(app, 'onboarding.finish', {})).toMatchObject({ ok: true });
    expect(await getMeta(db, 'onboardingPending')).toBeUndefined();

    // A later start (an update, a browser restart) never asks again.
    const again = profile.start();
    await again.app.ensureReady();
    expect(await getMeta(again.db, 'onboardingPending')).toBeUndefined();
  });

  it('is a no-op on the next start', async () => {
    const profile = createProfile();
    await profile.start().app.ensureReady();
    profile.writeMirror.mockClear();
    const { app, db } = profile.start();
    expect((await app.ensureReady()).diagnosis).toBe('healthy');
    expect(await getMeta(db, 'writeSeq')).toBe(1);
    expect(profile.writeMirror).not.toHaveBeenCalled();
  });

  it('runs the startup check once per worker', async () => {
    const { app } = createProfile().start();
    const [first, second] = await Promise.all([app.ensureReady(), app.ensureReady()]);
    expect(first).toBe(second);
  });
});

describe('durability', () => {
  it('refreshes a mirror that missed the last commit', async () => {
    const profile = createProfile();
    const first = profile.start();
    await first.app.ensureReady();
    await runWriteUnit(first.db, ['settings'], async () => null); // killed before the mirror write
    const { app } = profile.start();
    expect((await app.ensureReady()).diagnosis).toBe('mirror-behind');
    expect(profile.mirror()?.writeSeq).toBe(2);
  });

  it('restores progress, streak, badges and settings after an eviction', async () => {
    const profile = createProfile();
    const first = profile.start();
    await first.app.ensureReady();
    const oldDevice = (await getMeta(first.db, 'deviceId')) ?? '';
    await command(first.app, 'settings.update', { goal: { dailyBreaks: 9 } });
    // Simulate progress the mirror knows about, then lose the whole database.
    const mirror = profile.mirror();
    if (!mirror) {
      throw new Error('mirror expected');
    }
    profile.setMirror({
      ...mirror,
      progress: { xp: { [oldDevice]: 4200 }, breaks: { [oldDevice]: 180 }, activeSeconds: { [oldDevice]: 20_000 } },
      streak: { ...mirror.streak, current: 12, best: 30 },
      badges: ['first-break'],
    });
    await first.db.delete();

    profile.clock.advance(60_000);
    const { app, db } = profile.start();
    expect((await app.ensureReady()).diagnosis).toBe('evicted');

    const newDevice = await getMeta(db, 'deviceId');
    expect(newDevice).not.toBe(oldDevice);
    expect(await getMeta(db, 'previousDeviceIds')).toEqual([oldDevice]);
    expect(await getAggregate(db, 'carryOver')).toEqual({
      [oldDevice]: { xp: 4200, breaks: 180, activeSeconds: 20_000 },
    });
    expect(await getAggregate(db, 'streak')).toMatchObject({ current: 12, best: 30 });
    expect((await db.settings.get('settings'))?.goal.dailyBreaks).toBe(9);
    expect(await db.achievements.get('first-break')).toBeDefined();
    expect(await getMeta(db, 'recoveryNotice')).toEqual({ kind: 'evicted', at: NOW + 60_000 });
    expect(await db.exercises.count()).toBe(loadBuiltins().exercises.length);

    const restored = profile.mirror();
    expect(restored?.deviceId).toBe(newDevice);
    expect(restored?.progress.xp[oldDevice]).toBe(4200);
    expect(restored?.writeSeq).toBeGreaterThan(mirror.writeSeq);

    // The next worker finds everything consistent.
    expect((await profile.start().app.ensureReady()).diagnosis).toBe('healthy');
  });

  it('merges the mirror after a partial loss without decreasing anything', async () => {
    const profile = createProfile();
    const first = profile.start();
    await first.app.ensureReady();
    const device = (await getMeta(first.db, 'deviceId')) ?? '';
    const mirror = profile.mirror();
    if (!mirror) {
      throw new Error('mirror expected');
    }
    profile.setMirror({ ...mirror, writeSeq: 99, progress: { ...mirror.progress, xp: { [device]: 800 } } });

    const { app, db } = profile.start();
    expect((await app.ensureReady()).diagnosis).toBe('partial-loss');
    expect(await getMeta(db, 'deviceId')).not.toBe(device);
    expect((await getAggregate(db, 'carryOver'))?.[device]?.xp).toBe(800);
    expect(await getMeta(db, 'writeSeq')).toBe(100);
    expect((await getMeta(db, 'recoveryNotice'))?.kind).toBe('partial-loss');
  });

  it('enters safe mode when the database cannot be opened', async () => {
    const profile = createProfile();
    await profile.start().app.ensureReady();
    const { app, db } = profile.start();
    vi.spyOn(db, 'open').mockRejectedValue(new DOMException('corrupted', 'UnknownError'));
    expect(await app.ensureReady()).toEqual({ diagnosis: 'broken', safeMode: true, mirrorAvailable: true });
    expect(await command(app, 'settings.update', { goal: { dailyBreaks: 3 } })).toEqual({
      ok: false,
      error: { code: 'safe-mode', messageKey: 'errors.safeMode' },
    });
  });

  it('restores from the mirror on request, idempotently per operation', async () => {
    const profile = createProfile();
    const { app, db } = profile.start();
    await app.ensureReady();
    const device = (await getMeta(db, 'deviceId')) ?? '';
    await runWriteUnit(db, ['aggregates'], () => setAggregate(db, 'carryOver', {}));
    const mirror = profile.mirror();
    profile.setMirror({ ...mirror, progress: { xp: { [device]: 50 }, breaks: {}, activeSeconds: {} } });

    const first = await command(app, 'recovery.restoreFromMirror', {}, '0199a8e0-0000-7000-8000-0000000000f1');
    const again = await command(app, 'recovery.restoreFromMirror', {}, '0199a8e0-0000-7000-8000-0000000000f1');
    expect(first.ok && again.ok && first.result).toEqual(again.ok && again.result);
    expect((await getAggregate(db, 'carryOver'))?.[device]?.xp).toBe(50);
  });

  it('reports a missing mirror', async () => {
    const profile = createProfile();
    const { app } = profile.start();
    await app.ensureReady();
    profile.setMirror(undefined);
    const response = await command(app, 'recovery.restoreFromMirror', {});
    expect(response).toMatchObject({ ok: false, error: { code: 'unavailable', messageKey: 'errors.noMirror' } });
  });
});

describe('commands', () => {
  it('update settings and the mirror', async () => {
    const profile = createProfile();
    const { app, db } = profile.start();
    profile.clock.advance(1000);
    const response = await command(app, 'settings.update', { general: { theme: 'dark', language: 'fr' } });
    expect(response).toEqual({ ok: true, result: { writeSeq: 2 } });
    expect((await db.settings.get('settings'))?.general).toMatchObject({
      theme: 'dark',
      language: 'fr',
      updatedAt: NOW + 1000,
    });
    expect(profile.mirror()?.settings.general.theme).toBe('dark');
  });

  it('clear an optional text setting with an empty text', async () => {
    const { app, db } = createProfile().start();
    await command(app, 'settings.update', { share: { nickname: 'Sam', mastodonInstance: 'mastodon.social' } });
    expect((await db.settings.get('settings'))?.share).toMatchObject({
      nickname: 'Sam',
      mastodonInstance: 'mastodon.social',
    });
    expect(await command(app, 'settings.update', { share: { nickname: '' } })).toMatchObject({ ok: true });
    const share = (await db.settings.get('settings'))?.share;
    expect(share).not.toHaveProperty('nickname');
    expect(share?.mastodonInstance).toBe('mastodon.social');
  });

  it('unlock "First share" once, with no XP', async () => {
    const profile = createProfile();
    const { app, db } = profile.start();
    expect(await command(app, 'share.recorded', {})).toMatchObject({ ok: true, result: { firstShare: true } });
    expect(await command(app, 'share.recorded', {})).toMatchObject({ ok: true, result: { firstShare: false } });
    expect(await db.achievements.toArray()).toEqual([expect.objectContaining({ id: 'first-share', unlockedAt: NOW })]);
    expect(await db.milestones.toArray()).toEqual([{ id: 'first-share', at: NOW }]);
    expect(await db.xpEvents.count()).toBe(0);
    expect(profile.mirror()?.milestones).toEqual(['first-share']);
  });

  it('reject invalid requests and values', async () => {
    const { app } = createProfile().start();
    expect(await dispatchCommand(app.handlers, { kind: 'deskercise/command', cmd: 'nope', opId: 'x' })).toMatchObject({
      ok: false,
      error: { code: 'invalid' },
    });
    expect(await command(app, 'settings.update', { goal: 'many' })).toMatchObject({
      ok: false,
      error: { code: 'invalid' },
    });
    expect(await command(app, 'settings.update', { goal: { dailyBreaks: 99 } })).toMatchObject({
      ok: false,
      error: { code: 'invalid', messageKey: 'errors.invalidRequest' },
    });
    expect(await command(app, 'app.status', { extra: true })).toMatchObject({ ok: false, error: { code: 'invalid' } });
  });

  it('dismiss the recovery notice', async () => {
    const profile = createProfile();
    const { app, db } = profile.start();
    await app.ensureReady();
    await runWriteUnit(db, ['meta'], () => db.meta.put({ key: 'recoveryNotice', value: { kind: 'evicted', at: NOW } }));
    expect(await command(app, 'recovery.dismissNotice', {})).toMatchObject({ ok: true });
    expect(await getMeta(db, 'recoveryNotice')).toBeUndefined();
  });
});

describe('database reset', () => {
  it('repairs a broken database and restores the essentials from the mirror', async () => {
    const profile = createProfile();
    const first = profile.start();
    await first.app.ensureReady();
    await command(first.app, 'settings.update', { goal: { dailyBreaks: 4 } });

    const { app, db } = profile.start();
    vi.spyOn(db, 'open').mockRejectedValueOnce(new DOMException('corrupted', 'UnknownError'));
    expect((await app.ensureReady()).safeMode).toBe(true);

    expect(await command(app, 'recovery.resetDatabase', { confirm: false })).toMatchObject({ ok: false });
    const response = await command(app, 'recovery.resetDatabase', { confirm: true });
    expect(response).toEqual({ ok: true, result: { diagnosis: 'evicted', safeMode: false, mirrorAvailable: true } });
    expect((await db.settings.get('settings'))?.goal.dailyBreaks).toBe(4);
    expect(await command(app, 'settings.update', { goal: { dailyBreaks: 5 } })).toMatchObject({ ok: true });
  });

  it('starts again from scratch without a mirror', async () => {
    const profile = createProfile();
    const { app, db } = profile.start();
    await app.ensureReady();
    profile.setMirror(undefined);
    const response = await command(app, 'recovery.resetDatabase', { confirm: true });
    expect(response).toMatchObject({ ok: true, result: { diagnosis: 'fresh-install', safeMode: false } });
    expect(await db.exercises.count()).toBe(loadBuiltins().exercises.length);
    // A repair is not a new user: no welcome, the popup goes on to Settings › Backups.
    expect(await getMeta(db, 'onboardingPending')).toBeUndefined();
  });

  it('runs the startup check again when another context deletes the database', async () => {
    const profile = createProfile();
    const { app, db } = profile.start();
    await app.ensureReady();
    await new Promise<void>((resolve, reject) => {
      const deletion = indexedDB.deleteDatabase(db.name);
      deletion.onsuccess = () => resolve();
      deletion.onerror = () => reject(deletion.error);
    });
    expect(await app.ensureReady()).toMatchObject({ diagnosis: 'evicted', safeMode: false });
    expect(await getMeta(db, 'recoveryNotice')).toMatchObject({ kind: 'evicted' });
  });
});
