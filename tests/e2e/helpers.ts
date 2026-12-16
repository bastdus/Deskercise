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

/** Pick an action in a library row's menu; "Delete" is confirmed in the same menu. */
export async function rowAction(page: Page, name: string, action: 'Edit' | 'Duplicate' | 'Share' | 'Delete') {
  await page.getByRole('button', { name: `Actions: ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
  if (action === 'Delete') {
    await page.getByRole('menuitem', { name: 'Confirm deletion' }).click();
  }
}

/** A number on the Profile tab, by its label ("Days in a row this week"). */
export function stat(page: Page, label: string) {
  return page
    .locator('dl > div')
    .filter({ has: page.getByRole('term').getByText(label, { exact: true }) })
    .getByRole('definition');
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
