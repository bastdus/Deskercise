import type { Page, Worker } from '@playwright/test';
import { expect, test } from './fixtures';

/** Wait until the background has committed the German language (and mirrored it). */
async function chooseGerman(page: Page): Promise<void> {
  await page.getByLabel('Language').selectOption('de');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Einstellungen');
}

async function mirroredLanguage(worker: Worker): Promise<unknown> {
  return worker.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: typeof import('wxt/browser').browser }).chrome;
    const { critical } = await api.storage.local.get('critical');
    return (critical as { settings?: { general?: { language?: string } } } | undefined)?.settings?.general?.language;
  });
}

async function serviceWorker(page: Page): Promise<Worker> {
  const context = page.context();
  return context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
}

test('restores progress and settings when the browser deletes the database', async ({ context, extensionUrl }) => {
  const options = await context.newPage();
  await options.goto(extensionUrl('options.html#/settings'));
  await chooseGerman(options);
  const worker = await serviceWorker(options);
  await expect.poll(() => mirroredLanguage(worker)).toBe('de');

  // What an eviction looks like from the inside: the whole database disappears.
  await options.close();
  await worker.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const deletion = indexedDB.deleteDatabase('deskercise');
        deletion.onsuccess = () => resolve();
        deletion.onerror = () => reject(deletion.error);
      }),
  );

  const page = await context.newPage();
  await page.goto(extensionUrl('options.html#/settings'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Einstellungen');
  await expect(page.getByRole('heading', { name: 'Dein Fortschritt wurde wiederhergestellt' })).toBeVisible();
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('heading', { name: 'Dein Fortschritt wurde wiederhergestellt' })).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Einstellungen');
  await expect(page.getByRole('heading', { name: 'Dein Fortschritt wurde wiederhergestellt' })).toBeHidden();
});

test('shows the recovery screen for an unusable database and repairs it', async ({ context, extensionUrl }) => {
  const options = await context.newPage();
  await options.goto(extensionUrl('options.html#/settings'));
  await chooseGerman(options);
  const worker = await serviceWorker(options);
  await expect.poll(() => mirroredLanguage(worker)).toBe('de');
  await options.close();

  // A database from a "future" version cannot be opened by this one (e.g. after a downgrade).
  await worker.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const deletion = indexedDB.deleteDatabase('deskercise');
        deletion.onerror = () => reject(deletion.error);
        deletion.onsuccess = () => {
          const open = indexedDB.open('deskercise', 999);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            open.result.close();
            resolve();
          };
        };
      }),
  );

  const page = await context.newPage();
  await page.goto(extensionUrl('options.html#/settings'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Deskercise muss repariert werden');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Rettungsdatei herunterladen' }).click();
  const rescue = await download;
  expect(rescue.suggestedFilename()).toMatch(/^deskercise-rescue-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(page.getByText('Die Rettungsdatei liegt in deinen Downloads.')).toBeVisible();

  await page.getByRole('button', { name: 'Reparieren …' }).click();
  const confirm = page.getByRole('button', { name: 'Löschen und wiederherstellen' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Ich verstehe, dass die beschädigten Daten gelöscht werden.').check();
  await confirm.click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Einstellungen');
  await expect(page.getByRole('heading', { name: 'Dein Fortschritt wurde wiederhergestellt' })).toBeVisible();

  // Repaired, the page is on Settings › Backups: the rescue file can be merged right away.
  await page.getByLabel('Sicherungsdatei auswählen').setInputFiles((await rescue.path()) ?? '');
  await expect(page.getByText(/^Rettungsdatei vom /)).toBeVisible();
  await page.getByRole('button', { name: 'Mit meinen Daten zusammenführen' }).click();
  await expect(page.getByText(/^Sicherung zusammengeführt\. Neu: \d+ · Aktualisiert: \d+$/)).toBeVisible();
});
