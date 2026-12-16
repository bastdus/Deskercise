import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { AUTO_BACKUP_RETRY_MS, BACKUP_REMINDER_SNOOZE_MS } from '@/core/backup/auto';
import { BackupFileSchema } from '@/core/schemas/envelope';
import { getMeta } from '@/db/meta';
import { command, createProfile, deleteProfiles } from '../../tests/fixtures/background';

const DAY = 24 * 60 * 60 * 1000;

afterEach(() => deleteProfiles());

async function profile() {
  const created = createProfile();
  const { app, db } = created.start();
  await app.ensureReady();
  return { ...created, app, db };
}

/** One finished break, so there is something worth a backup. */
async function doBreak(app: Awaited<ReturnType<typeof profile>>['app']) {
  const started = await command(app, 'session.start', {});
  if (!started.ok) {
    throw new Error(JSON.stringify(started));
  }
  const ended = await command(app, 'session.complete', {
    id: started.result.session.id,
    steps: [],
    activeSeconds: 60,
  });
  if (!ended.ok) {
    throw new Error(JSON.stringify(ended));
  }
}

async function read(file: Blob) {
  return BackupFileSchema.parse(JSON.parse(gunzipSync(Buffer.from(await file.arrayBuffer())).toString('utf8')));
}

describe('automatic backups', () => {
  it('wait for some history, then save a full backup into Downloads/Deskercise', async () => {
    const { app, db, browser } = await profile();
    expect(browser.state.backupCheck).toBe(false);
    await app.reminders.onBrowserStart();
    expect(browser.state.backupCheck).toBe(true);

    expect(await app.autoBackup.run()).toBe('not-due');
    await doBreak(app);
    expect(await app.autoBackup.run()).toBe('saved');

    const [saved] = [...browser.state.files.values()];
    expect(saved?.name).toMatch(/^Deskercise\/deskercise-backup-\d{4}-\d{2}-\d{2}\.deskercise\.json\.gz$/);
    const file = await read(saved?.file ?? new Blob());
    expect(file.data.kind).toBe('full');
    expect(file.data.history.sessions).toHaveLength(1);
    expect(await getMeta(db, 'lastBackupAt')).toBeDefined();
    expect(await db.achievements.get('first-backup')).toBeDefined();
    // Not due again for a week.
    expect(await app.autoBackup.run()).toBe('not-due');
  });

  it('run once a week and keep only the last 5 files they saved', async () => {
    const { app, db, browser, clock } = await profile();
    await doBreak(app);
    for (let week = 0; week < 6; week++) {
      expect(await app.autoBackup.run()).toBe('saved');
      clock.advance(6 * DAY);
      expect(await app.autoBackup.run()).toBe('not-due');
      clock.advance(DAY);
    }
    expect([...browser.state.files.keys()]).toEqual([2, 3, 4, 5, 6]);
    expect((await getMeta(db, 'autoBackups'))?.map((file) => file.downloadId)).toEqual([2, 3, 4, 5, 6]);
  });

  it('wait while the user is away, and a few hours after a failure', async () => {
    const { app, db, browser, clock } = await profile();
    await doBreak(app);
    browser.state.idle = 'locked';
    expect(await app.autoBackup.run()).toBe('away');
    browser.state.idle = 'active';

    browser.state.failDownloads = true;
    expect(await app.autoBackup.run()).toBe('failed');
    expect(await getMeta(db, 'autoBackupFailedAt')).toBe(clock.now());
    browser.state.failDownloads = false;
    expect(await app.autoBackup.run()).toBe('not-due');
    clock.advance(AUTO_BACKUP_RETRY_MS);
    expect(await app.autoBackup.run()).toBe('saved');
    expect(await getMeta(db, 'autoBackupFailedAt')).toBeUndefined();
  });

  it('are skipped when turned off, or when a manual backup is recent', async () => {
    const { app, clock } = await profile();
    await doBreak(app);
    await command(app, 'backup.recorded', { kind: 'full', until: clock.now() });
    expect(await app.autoBackup.run()).toBe('not-due');
    clock.advance(7 * DAY);
    await command(app, 'settings.update', { backup: { auto: false } });
    expect(await app.autoBackup.run()).toBe('not-due');
    expect(await command(app, 'dev.autoBackup', {})).toMatchObject({ ok: true, result: { outcome: 'saved' } });
  });

  it('remember the answer to the reminder', async () => {
    const { app, db, clock } = await profile();
    await command(app, 'backup.reminder', { answer: 'later' });
    expect(await getMeta(db, 'backupReminder')).toEqual({ snoozedUntil: clock.now() + BACKUP_REMINDER_SNOOZE_MS });
    await command(app, 'backup.reminder', { answer: 'never' });
    expect(await getMeta(db, 'backupReminder')).toEqual({ never: true });
  });
});
