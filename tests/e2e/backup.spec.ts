import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { BackupFileSchema } from '../../src/core/schemas/envelope';
import { expect, test } from './fixtures';
import { doBreak } from './helpers';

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
