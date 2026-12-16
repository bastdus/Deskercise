import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** Inside extension pages, the extension API is the `chrome` global. */
declare const chrome: typeof import('wxt/browser').browser;

/** Send a command as an extension page does. */
function command(page: Page, cmd: string, payload: object) {
  return page.evaluate(
    ([name, body]) =>
      chrome.runtime.sendMessage({ kind: 'deskercise/command', cmd: name, opId: crypto.randomUUID(), payload: body }),
    [cmd, payload] as const,
  );
}

async function pendingSessionId(page: Page): Promise<string> {
  const { runtime } = await page.evaluate(() => chrome.storage.local.get('runtime'));
  return (runtime as { pendingSessionId: string }).pendingSessionId;
}

test('a reminder leads to a guided break, done with the keyboard', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('options.html'));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await command(page, 'dev.remindNow', {})).toMatchObject({ ok: true });
  const id = await pendingSessionId(page);

  await page.goto(extensionUrl(`session.html?session=${id}`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Session time');
  await expect(page.getByText(/^⚡ Full Body · 8 exercises, about \d+ min$/)).toBeVisible();
  await expect(page.getByText(/Stop if anything hurts/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remind me in 10 min' })).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();

  await expect(page.getByText('1 of 8')).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText(/^\d:\d\d$/);
  // Space pauses and resumes.
  await page.keyboard.press('Space');
  await expect(page.getByText('Paused')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByText('Paused')).toHaveCount(0);

  // Enter marks each part done and ends each rest, until the end.
  const done = page.getByRole('heading', { name: 'Session done' });
  for (let presses = 0; presses < 40 && !(await done.isVisible()); presses++) {
    await page.keyboard.press('Enter');
  }
  await expect(done).toBeVisible();
  await expect(page.getByText(/^8 of 8 exercises done/)).toBeVisible();
  // Extra presses do nothing: the summary stays.
  await page.keyboard.press('Enter');
  await expect(done).toBeVisible();

  // The answered reminder cannot be started again.
  await page.reload();
  await expect(page.getByText('This session is already over.')).toBeVisible();
});

test('a reminder can be snoozed or skipped from the break page', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('options.html'));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await command(page, 'dev.remindNow', {})).toMatchObject({ ok: true });
  const id = await pendingSessionId(page);
  const { runtime } = await page.evaluate(() => chrome.storage.local.get('runtime'));
  expect(runtime).toMatchObject({ pendingSessionId: id });

  const breakPage = await context.newPage();
  await breakPage.goto(extensionUrl(`session.html?session=${id}`));
  const closed = breakPage.waitForEvent('close');
  await breakPage.getByRole('button', { name: 'Remind me in 10 min' }).click();
  await closed;
  const after = await page.evaluate(() => chrome.storage.local.get('runtime'));
  expect(after.runtime).toMatchObject({ pendingSessionId: id, snoozedUntil: expect.any(Number) });

  const again = await context.newPage();
  await again.goto(extensionUrl(`session.html?session=${id}`));
  const closedAgain = again.waitForEvent('close');
  await again.getByRole('button', { name: 'Skip this session' }).click();
  await closedAgain;
  const skipped = await page.evaluate(() => chrome.storage.local.get('runtime'));
  expect(skipped.runtime).not.toHaveProperty('pendingSessionId');
});

test('a break can start without a reminder and be stopped with Escape', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('session.html'));
  await expect(page.getByRole('button', { name: 'Remind me in 10 min' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('1 of 8')).toBeVisible();
  // The first exercise is done, then the break stops.
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Rest' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Session stopped' })).toBeVisible();
  await expect(page.getByText(/^1 of 8 exercises done/)).toBeVisible();
});
