import type { BrowserContext, Page } from '@playwright/test';
import { expect } from './fixtures';

/** Inside extension pages, the extension API is the `chrome` global. */
declare const chrome: typeof import('wxt/browser').browser;

export function command(page: Page, cmd: string, payload: object) {
  return page.evaluate(
    ([name, body]) =>
      chrome.runtime.sendMessage({ kind: 'deskercise/command', cmd: name, opId: crypto.randomUUID(), payload: body }),
    [cmd, payload] as const,
  );
}

export async function badgeText(context: BrowserContext): Promise<string> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  return worker.evaluate(() => chrome.action.getBadgeText({}));
}

/** A whole break started by hand, done with the keyboard. */
export async function doBreak(page: Page, url: string) {
  await page.goto(url);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('1 of 8')).toBeVisible();
  const done = page.getByRole('heading', { name: 'Break done' });
  for (let presses = 0; presses < 40 && !(await done.isVisible()); presses++) {
    await page.keyboard.press('Enter');
  }
  await expect(done).toBeVisible();
}
