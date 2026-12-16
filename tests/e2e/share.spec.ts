import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures';
import { rowAction } from './helpers';

test('export a program, then import a changed copy of the file', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('options.html#/programs'));
  // Share saves the file at once, from the row's menu.
  const [download] = await Promise.all([page.waitForEvent('download'), rowAction(page, '🏋 Full Body', 'Share')]);
  expect(download.suggestedFilename()).toBe('deskercise-program-full-body.json');
  await expect(page.getByText('Saved as deskercise-program-full-body.json in your downloads.')).toBeVisible();
  const text = await readFile((await download.path()) ?? '', 'utf8');
  const file = JSON.parse(text);
  expect(file).toMatchObject({ format: 'deskercise', type: 'program' });
  expect(text).not.toContain('"origin"');
  expect(file.data.exercises).toHaveLength(8);

  await page.getByRole('button', { name: 'Import a file' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Import a file');
  // The same file again: nothing to do.
  const input = page.getByLabel('Choose a file');
  await input.setInputFiles({ name: 'same.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.getByText('Everything in this file is already in your library.')).toBeVisible();

  // A friend's variant: a new program reusing the same exercises.
  file.data.program.id = '019b2183-5a3e-7c41-9d2f-3b8e6a0c1d99';
  file.data.program.name = 'Friday Mix';
  file.data.program.mood = 'fun';
  await input.setInputFiles({
    name: 'friday.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page.getByText('1 field is not used by this version of Deskercise and will be ignored')).toBeVisible();
  const preview = page.getByRole('region', { name: 'What this file contains' });
  await expect(preview.getByRole('listitem').filter({ hasText: 'Friday Mix' })).toContainText('New');
  await page.getByRole('button', { name: 'Import 1 item' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: 1 added, 0 updated, 0 restored, 0 copied, 8 skipped.');

  // Problems are explained.
  await input.setInputFiles({
    name: 'other.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"format":"x"}'),
  });
  await expect(page.getByRole('alert')).toContainText('This is not a Deskercise share file.');

  await page.getByRole('link', { name: 'Programs', exact: true }).click();
  const imported = page.getByRole('listitem').filter({ hasText: 'Friday Mix' });
  await imported.getByRole('button', { name: 'Friday Mix', exact: true }).click();
  await expect(imported).toContainText('Imported');
});
