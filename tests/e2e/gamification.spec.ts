import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** Inside extension pages, the extension API is the `chrome` global. */
declare const chrome: typeof import('wxt/browser').browser;

function command(page: Page, cmd: string, payload: object) {
  return page.evaluate(
    ([name, body]) =>
      chrome.runtime.sendMessage({ kind: 'deskercise/command', cmd: name, opId: crypto.randomUUID(), payload: body }),
    [cmd, payload] as const,
  );
}

async function badgeText(context: BrowserContext): Promise<string> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  return worker.evaluate(() => chrome.action.getBadgeText({}));
}

/** A whole break started by hand, done with the keyboard. */
async function doBreak(page: Page, url: string) {
  await page.goto(url);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('1 of 8')).toBeVisible();
  const done = page.getByRole('heading', { name: 'Break done' });
  for (let presses = 0; presses < 40 && !(await done.isVisible()); presses++) {
    await page.keyboard.press('Enter');
  }
  await expect(done).toBeVisible();
}

test('a finished break earns XP and moves the ring, the streak and the toolbar badge', async ({
  context,
  extensionUrl,
}) => {
  const page = await context.newPage();
  await doBreak(page, extensionUrl('session.html'));
  await expect(page.getByText(/^\+\d+ XP$/)).toBeVisible();
  await expect(page.getByText('Every step done')).toBeVisible();
  await expect(page.getByText('Breaks today: 1 of 6')).toBeVisible();
  await expect(page.getByText('1-day streak')).toBeVisible();
  await expect(page.getByText(/^Level 1/)).toBeVisible();
  await expect.poll(() => badgeText(context)).toBe('1/6');

  const popup = await context.newPage();
  await popup.goto(extensionUrl('popup.html'));
  await expect(popup.getByRole('img', { name: '1 of 6 breaks today' })).toBeVisible();
  await expect(popup.getByText('1-day streak')).toBeVisible();
  await expect(popup.getByRole('img', { name: /^Sprout the plant: a seed, happy$/ })).toBeVisible();
});

test('reaching the daily goal is celebrated and the badge shows a check mark', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('options.html'));
  expect(await command(page, 'settings.update', { goal: { dailyBreaks: 1 } })).toMatchObject({ ok: true });
  await doBreak(page, extensionUrl('session.html'));
  await expect(page.getByText('Daily goal reached. Well done!')).toBeVisible();
  await expect(page.getByText('Daily goal reached', { exact: true })).toBeVisible();
  await expect(page.getByText('Perfect day')).toBeVisible();
  await expect.poll(() => badgeText(context)).toBe('✓');
});
