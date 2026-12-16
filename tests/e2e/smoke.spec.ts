import { expect, test } from './fixtures';

test.describe('first run', () => {
  test.use({ onboarded: false });

  test('no tab opens at install: the popup welcomes, then shows the app', async ({ context, extensionUrl }) => {
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 400, height: 600 });
    await popup.goto(extensionUrl('popup.html'));
    await expect(popup.getByRole('heading', { level: 1 })).toHaveText('Welcome to Deskercise');
    await expect(popup.getByRole('note').getByRole('heading')).toHaveText('Listen to your body');
    // Only the workday is asked: everything else starts with a default, changed later in Settings.
    await expect(popup.getByLabel('Sessions per day')).toHaveValue('6');
    await expect(popup.getByLabel('Theme')).toHaveCount(0);
    await expect(popup.getByLabel('Save a backup automatically')).toHaveCount(0);
    await expect(popup.getByRole('navigation')).toHaveCount(0);
    // The extension opened nothing by itself.
    expect(context.pages().filter((page) => page !== popup && page.url() !== 'about:blank')).toEqual([]);

    await popup.getByRole('button', { name: 'Continue' }).click();
    await expect(popup.getByRole('heading', { level: 1 })).toHaveText('Home');
    await popup.reload();
    await expect(popup.getByRole('heading', { level: 1 })).toHaveText('Home');
  });

  test('a tab shows the app, to restore a backup before the welcome', async ({ context, extensionUrl }) => {
    const popup = await context.newPage();
    await popup.goto(extensionUrl('popup.html'));
    const opened = context.waitForEvent('page');
    await popup.getByRole('button', { name: 'Restore from a backup' }).click();
    const tab = await opened;
    await expect(tab).toHaveURL(/\/options\.html#\/settings\?section=backup$/);
    await expect(tab.locator('input[type="file"]')).toHaveCount(1);
  });
});

test('the popup holds the whole app, one tab at a time', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  // The size Chrome gives the popup, which grows to fit its content.
  await page.setViewportSize({ width: 400, height: 600 });
  await page.goto(extensionUrl('popup.html'));
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeAttached();
  await expect(page.getByRole('button', { name: 'Start 🏋 Full Body' })).toBeVisible();
  // Home also holds the program reminders use.
  await expect(page.getByRole('radio', { name: /^🏋 Full Body/ })).toBeChecked();
  const tabs = page.getByRole('navigation', { name: 'Sections' });
  for (const [tab, heading] of [
    ['Programs', 'Programs'],
    ['Profile', 'Profile'],
    ['Settings', 'Settings'],
  ] as const) {
    await tabs.getByRole('link', { name: tab }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(tabs.getByRole('link', { name: tab })).toHaveAttribute('aria-current', 'page');
  }
  // The popup keeps its fixed frame: long screens scroll inside it, never the frame itself.
  const size = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
  expect(size).toEqual([400, 600]);
  // Chrome's default `font-size: 75%` for extension pages must not leak into ours.
  expect(await page.evaluate(() => getComputedStyle(document.body).fontSize)).toBe('16px');
});

test('language and theme can be changed and are shared across pages', async ({ context, extensionUrl }) => {
  const options = await context.newPage();
  await options.goto(extensionUrl('options.html#/settings'));
  await expect(options.getByRole('heading', { level: 1 })).toHaveText('Settings');

  await options.getByLabel('Language').selectOption('fr');
  await expect(options.getByRole('heading', { level: 1 })).toHaveText('Réglages');
  await expect(options.locator('html')).toHaveAttribute('lang', 'fr');

  await options.getByLabel('Thème').selectOption('dark');
  await expect(options.locator('html')).toHaveClass(/dark/);

  const popup = await context.newPage();
  await popup.goto(extensionUrl('popup.html'));
  await expect(popup.getByRole('heading', { level: 1 })).toHaveText('Accueil');
  await expect(popup.locator('html')).toHaveClass(/dark/);

  // Saved in the database, not only in the page cache: wait for the commit, then drop the cache.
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
    .toMatchObject({ language: 'fr', theme: 'dark' });
  await options.evaluate(() => localStorage.clear());
  await options.reload();
  await expect(options.getByRole('heading', { level: 1 })).toHaveText('Réglages');
  await expect(options.locator('html')).toHaveClass(/dark/);
});
