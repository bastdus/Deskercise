import { expect, test } from './fixtures';

declare const chrome: typeof import('wxt/browser').browser;

import { doBreak } from './helpers';

test("today's wins: a card in each format, saved as a PNG, and posted with the First share badge", async ({
  context,
  extensionUrl,
}, testInfo) => {
  const page = await context.newPage();
  await doBreak(page, extensionUrl('session.html'));
  // The composer replaces the finished break in its own window: no new tab.
  await page.getByRole('button', { name: "Share today's wins" }).click();
  await expect(page).toHaveURL(/\/share\.html$/);
  const share = page;
  await expect(share.getByRole('heading', { name: "Share today's wins" })).toBeVisible();

  const card = share.locator('canvas');
  await expect(card).toHaveAccessibleName(
    /^Today's wins, .*, 1\/6 breaks, (\d+ active minutes?, )?8 exercises, 1 day streak, 1 level · Chair Potato/,
  );
  const sizes = { Square: [1080, 1080], Story: [1080, 1920], Landscape: [1200, 627] } as const;
  for (const [format, [width, height]] of Object.entries(sizes)) {
    await share.getByRole('radio', { name: format }).check();
    await expect
      .poll(() => card.evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height]))
      .toEqual([width, height]);
    await testInfo.attach(`card-${format.toLowerCase()}.png`, {
      body: await card.screenshot(),
      contentType: 'image/png',
    });
  }

  // Sunrise waits for level 8; a stat can be turned off.
  await expect(share.getByRole('radio', { name: /Sunrise/ })).toBeDisabled();
  await share.getByRole('checkbox', { name: 'Streak' }).uncheck();
  await expect(card).not.toHaveAccessibleName(/day streak/);

  const download = share.waitForEvent('download');
  await share.getByRole('button', { name: 'Download PNG' }).click();
  expect((await download).suggestedFilename()).toMatch(/^deskercise-\d{4}-\d{2}-\d{2}-landscape\.png$/);
  await expect(share.getByRole('status')).toHaveText('Image saved. Badge unlocked: First share!');

  // Mastodon needs the user's server; the post page opens with the text and the project link.
  const mastodon = share.getByRole('button', { name: 'Mastodon' });
  await expect(mastodon).toBeDisabled();
  await share.getByLabel('Your Mastodon server').fill('@sam@fosstodon.org');
  await share.getByLabel('Your Mastodon server').blur();
  await expect(share.getByLabel('Your Mastodon server')).toHaveValue('fosstodon.org');
  // Social networks are never reached in tests: the tab the page asks for is recorded instead.
  await share.evaluate(() => {
    const opened: string[] = [];
    Object.assign(window, { opened });
    const create = (properties: { url?: string }) => {
      opened.push(properties.url ?? '');
      return Promise.resolve({});
    };
    Object.assign(chrome.tabs, { create });
  });
  await mastodon.click();
  await expect.poll(() => share.evaluate(() => (window as unknown as { opened: string[] }).opened.length)).toBe(1);
  const url = new URL(await share.evaluate(() => (window as unknown as { opened: string[] }).opened[0] ?? ''));
  expect(url.host).toBe('fosstodon.org');
  expect(url.searchParams.get('text')).toMatch(/#Deskercise https:\/\/github\.com\/bastdus\/Deskercise$/);
  await expect(share.getByRole('status')).not.toContainText('Badge unlocked');
});
