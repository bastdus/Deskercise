import { expect, test } from './fixtures';

test('appearance settings are saved in the database, not only in the page cache', async ({ context, extensionUrl }) => {
  const options = await context.newPage();
  await options.goto(extensionUrl('options.html#/settings'));
  await options.getByLabel('Language').selectOption('de');
  await options.getByLabel('Design').selectOption('dark');
  await expect(options.locator('html')).toHaveClass(/dark/);

  // Wait until the background has committed the settings, then drop the page cache.
  await expect
    .poll(() =>
      options.evaluate(
        () =>
          new Promise<unknown>((resolve) => {
            const open = indexedDB.open('deskercise');
            open.onsuccess = () => {
              const get = open.result.transaction('settings').objectStore('settings').get('settings');
              get.onsuccess = () => {
                resolve(get.result?.general);
                open.result.close();
              };
            };
          }),
      ),
    )
    .toMatchObject({ language: 'de', theme: 'dark' });
  await options.evaluate(() => localStorage.clear());

  await options.reload();
  await expect(options.getByRole('heading', { level: 1 })).toHaveText('Einstellungen');
  await expect(options.locator('html')).toHaveClass(/dark/);
});

test.describe('right after install', () => {
  // The setup is the only write so far.
  test.use({ onboarded: false });

  test('the critical-state mirror is written after setup', async ({ context }) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    await expect
      .poll(() =>
        worker.evaluate(async () => {
          // Runs inside the service worker, where the extension API is the `chrome` global.
          const api = (globalThis as unknown as { chrome: typeof import('wxt/browser').browser }).chrome;
          const { critical } = await api.storage.local.get('critical');
          return critical as { v: number; writeSeq: number } | undefined;
        }),
      )
      .toMatchObject({ v: 1, writeSeq: 1 });
  });
});
