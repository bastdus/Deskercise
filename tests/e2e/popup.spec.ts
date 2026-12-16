import { expect, test } from './fixtures';
import { rowAction } from './helpers';

declare const chrome: typeof import('wxt/browser').browser;

// The toolbar popup is the app (D63). Playwright opens popup.html as a page at the popup's size;
// closing that page is what happens to the popup when the user clicks elsewhere.
const POPUP = { width: 400, height: 600 };

test('an editor keeps its draft when the popup closes, and drops it when left', async ({ context, extensionUrl }) => {
  const first = await context.newPage();
  await first.setViewportSize(POPUP);
  await first.goto(extensionUrl('popup.html#/exercises/new'));
  await first.getByLabel('Name').fill('Neck wave');
  await first.getByLabel('Instructions').fill('Draw a slow wave with your nose.');
  await first.close();

  // The next popup opens on the editor, with what was typed.
  const second = await context.newPage();
  await second.setViewportSize(POPUP);
  await second.goto(extensionUrl('popup.html'));
  await expect(second.getByRole('heading', { level: 1 })).toHaveText('New exercise');
  await expect(second.getByRole('status')).toHaveText('Your unsaved changes were kept.');
  await expect(second.getByLabel('Name')).toHaveValue('Neck wave');
  await expect(second.getByLabel('Instructions')).toHaveValue('Draw a slow wave with your nose.');

  // Cancel leaves the editor: the draft is gone and the popup opens on Home again.
  await second.getByRole('link', { name: 'Cancel' }).click();
  await expect(second.getByRole('heading', { level: 1 })).toHaveText('Exercises');
  await second.goto(extensionUrl('popup.html'));
  await expect(second.getByRole('heading', { level: 1 })).toHaveText('Home');
});

test('files are chosen in a tab, and downloads go straight to Downloads', async ({ context, extensionUrl }) => {
  const openPopup = async (hash: string) => {
    const page = await context.newPage();
    await page.setViewportSize(POPUP);
    await page.goto(extensionUrl(`popup.html${hash}`));
    return page;
  };

  // Share › Import: the file is chosen in the app's tab, where the native picker is; the popup
  // closes itself, as it would anyway when the tab takes the focus.
  let popup = await openPopup('#/share');
  await expect(popup.getByText('Opens Deskercise in a tab to choose the file.')).toBeVisible();
  let opened = context.waitForEvent('page');
  await popup.getByRole('button', { name: 'Choose a file' }).click();
  const shareTab = await opened;
  await expect(shareTab).toHaveURL(/\/options\.html#\/share$/);
  await expect(shareTab.locator('input[type="file"]')).toHaveCount(1);
  await expect.poll(() => popup.isClosed()).toBe(true);

  // Settings › Backups: the tab opens on the backup card.
  popup = await openPopup('#/settings');
  opened = context.waitForEvent('page');
  await popup.getByRole('button', { name: 'Choose a backup file' }).click();
  const backupTab = await opened;
  await expect(backupTab).toHaveURL(/\/options\.html#\/settings\?section=backup$/);
  await expect(backupTab.locator('#backup')).toBeInViewport();

  // Exporting from the popup saves without a dialog that would close it.
  popup = await openPopup('#/share');
  await popup.getByLabel('🏋 Full Body').check();
  const [download] = await Promise.all([
    popup.waitForEvent('download'),
    popup.getByRole('button', { name: 'Download the file' }).click(),
  ]);
  // Playwright keeps intercepted downloads under random names, so the name the API was given
  // cannot be read back here; the status line shows it.
  expect(download.suggestedFilename()).toMatch(/\.json$/);
  await expect(popup.getByText('Saved as deskercise-program-full-body.json in your downloads.')).toBeVisible();
  // Through the downloads API, not a link: no "Save as" dialog can come up and close the popup.
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const files = await worker.evaluate(async () =>
    (await chrome.downloads.search({})).map((item) => ({
      state: item.state,
      byExtension: item.byExtensionId !== undefined,
    })),
  );
  expect(files).toEqual([{ state: 'complete', byExtension: true }]);
});

test('a long program name is cut, never wider than the popup', async ({ context, extensionUrl }) => {
  const popup = await context.newPage();
  await popup.setViewportSize(POPUP);
  await popup.goto(extensionUrl('popup.html#/programs'));
  await rowAction(popup, '🏋 Full Body', 'Duplicate');
  const name = 'An extraordinarily long program name that never fits';
  await popup.getByLabel('Name').fill(name);
  await popup.getByRole('button', { name: 'Save' }).click();
  await expect(popup.getByRole('heading', { level: 1 })).toHaveText('Programs');

  await popup.getByRole('link', { name: 'Home' }).click();
  await popup.getByRole('radio', { name }).check({ force: true });
  await expect(popup.getByRole('button', { name: `Start ${name}` })).toBeVisible();
  const widths = await popup.evaluate(() => [
    document.documentElement.scrollWidth,
    document.querySelector('main')?.scrollWidth,
  ]);
  expect(widths).toEqual([400, 400]);
});
