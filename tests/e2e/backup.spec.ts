import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { BackupFileSchema } from '../../src/core/schemas/envelope';
import { expect, extensionUrlOf, launchProfile, test } from './fixtures';
import { command, doBreak, stat } from './helpers';

/** Inside extension pages and the worker, the extension API is the `chrome` global. */
declare const chrome: typeof import('wxt/browser').browser;

test('download a full backup, then only what changed since', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await doBreak(page, extensionUrl('session.html'));

  await page.goto(extensionUrl('options.html#/settings'));
  await expect(page.getByText('No backup yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Only the changes since the last one' })).toHaveCount(0);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download a backup' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^deskercise-backup-\d{4}-\d{2}-\d{2}\.deskercise\.json\.gz$/);
  await expect(page.getByRole('status').filter({ hasText: 'Backup saved' })).toHaveText(
    /^Backup saved: deskercise-backup-.+\.gz \(\d+(\.\d)? MB\)\.$/,
  );
  await expect(page.getByText('Last backup: today.')).toBeVisible();

  const file = BackupFileSchema.parse(
    JSON.parse(gunzipSync(await readFile((await download.path()) ?? '')).toString('utf8')),
  );
  expect(file.data.kind).toBe('full');
  expect(file.data.history.sessions).toHaveLength(1);
  expect(file.data.history.exerciseLogs.length).toBeGreaterThan(0);
  expect(file.data.progress.achievements).toEqual([]);

  // Nothing happened since: the incremental file has no history, but carries the settings.
  const [changes] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Only the changes since the last one' }).click(),
  ]);
  const incremental = BackupFileSchema.parse(
    JSON.parse(gunzipSync(await readFile((await changes.path()) ?? '')).toString('utf8')),
  );
  expect(incremental.data).toMatchObject({ kind: 'incremental', since: file.data.until });
  expect(incremental.data.history.sessions).toEqual([]);
  expect(incremental.data.progress.achievements.map((badge) => badge.id)).toEqual(['first-backup']);
});

test('restore a backup on another browser, after refusing a share file', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await doBreak(page, extensionUrl('session.html'));
  await page.goto(extensionUrl('options.html#/settings'));
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download a backup' }).click(),
  ]);
  const file = await readFile((await download.path()) ?? '');

  const other = await launchProfile();
  try {
    const url = await extensionUrlOf(other);
    const restore = await other.newPage();
    await restore.goto(url('options.html#/settings'));
    const picker = restore.getByLabel('Choose a backup file');

    await picker.setInputFiles({
      name: 'deskercise-program-x.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'deskercise', schemaVersion: 1, type: 'program' })),
    });
    await expect(restore.getByText('This file cannot be imported:')).toBeVisible();
    await expect(restore.getByText('This is a share file, not a backup: import it from the Share tab.')).toBeVisible();

    await picker.setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/gzip', buffer: file });
    await expect(restore.getByText(/^Full backup from /)).toBeVisible();
    await expect(restore.getByText('Breaks: 1 · Days: 1 · Exercises and programs: 0 · Badges: 0')).toBeVisible();
    await restore.getByRole('button', { name: 'Merge into my data' }).click();
    await expect(restore.getByText(/^Backup merged\. New: \d+ · Updated: 0$/)).toBeVisible();

    const popup = await other.newPage();
    await popup.goto(url('popup.html#/profile'));
    await expect(popup.getByRole('img', { name: '1 of 6 breaks today' })).toBeVisible();
    await expect(stat(popup, 'Days in a row this week')).toHaveText('1');
  } finally {
    await other.close();
  }
});

test('replace everything with a backup, after a safety backup', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await doBreak(page, extensionUrl('session.html'));
  await page.goto(extensionUrl('options.html#/settings'));
  const [backup] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download a backup' }).click(),
  ]);
  const file = await readFile((await backup.path()) ?? '');

  // A second break after the backup: replacing must take it away.
  await doBreak(page, extensionUrl('session.html'));
  await page.goto(extensionUrl('options.html#/settings'));
  await page.getByLabel('Choose a backup file').setInputFiles({
    name: backup.suggestedFilename(),
    mimeType: 'application/gzip',
    buffer: file,
  });
  await page.getByRole('button', { name: 'Replace everything…' }).click();
  const confirm = page.getByRole('button', { name: 'Replace everything', exact: true });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('I understand that what is here now will be replaced.').check();
  const [safety] = await Promise.all([page.waitForEvent('download'), confirm.click()]);
  expect(safety.suggestedFilename()).toMatch(/^deskercise-safety-backup-\d{4}-\d{2}-\d{2}\.deskercise\.json\.gz$/);
  const saved = BackupFileSchema.parse(
    JSON.parse(gunzipSync(await readFile((await safety.path()) ?? '')).toString('utf8')),
  );
  expect(saved.data.history.sessions).toHaveLength(2);
  await expect(
    page.getByText('Your data was replaced by the backup. The safety backup is in your downloads.'),
  ).toBeVisible();

  const popup = await context.newPage();
  await popup.goto(extensionUrl('popup.html#/profile'));
  await expect(popup.getByRole('img', { name: '1 of 6 breaks today' })).toBeVisible();
});

test('automatic backups: saved by the background, old files deleted, reminder when off', async ({
  context,
  extensionUrl,
}) => {
  const page = await context.newPage();
  await doBreak(page, extensionUrl('session.html'));
  await page.goto(extensionUrl('options.html#/settings'));
  await expect(page.getByLabel('Save a backup automatically')).toBeChecked();
  await expect(page.getByLabel('How often')).toHaveValue('7');

  // Keep one file: the second automatic backup deletes the first one's file.
  expect(await command(page, 'settings.update', { backup: { keep: 1 } })).toMatchObject({ ok: true });
  expect(await command(page, 'dev.autoBackup', {})).toMatchObject({ ok: true, result: { outcome: 'saved' } });
  expect(await command(page, 'dev.autoBackup', {})).toMatchObject({ ok: true, result: { outcome: 'saved' } });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const files = await worker.evaluate(async () =>
    (await chrome.downloads.search({})).map((item) => ({ state: item.state, size: item.fileSize })),
  );
  expect(files).toHaveLength(1);
  expect(files[0]?.state).toBe('complete');
  expect(files[0]?.size).toBeGreaterThan(0);
  await expect(page.getByText('Last backup: today.')).toBeVisible();

  // Turned off: the reminder shows on every tab until answered.
  await page.getByLabel('Save a backup automatically').uncheck();
  await expect(page.getByRole('heading', { name: 'Automatic backups are off' })).toBeVisible();
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByRole('heading', { name: 'Automatic backups are off' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Automatic backups are off' })).toHaveCount(0);
});
