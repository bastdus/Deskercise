import { expect, test } from './fixtures';
import { badgeText, command, doBreak, stat } from './helpers';

test('a finished session earns XP and moves the ring, the streak and the toolbar badge', async ({
  context,
  extensionUrl,
}) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('popup.html'));
  // A started day: the badge shows progress, not the invitation to start (D81).
  expect(await command(page, 'schedule.startDay', {})).toMatchObject({ ok: true });
  await doBreak(page, extensionUrl('session.html'));
  await expect(page.getByText('+50 XP', { exact: true })).toBeVisible();
  await expect(page.getByText('Sessions today: 1 of 6')).toBeVisible();
  await expect(page.getByText(/^Level 1/)).toBeVisible();
  await expect.poll(() => badgeText(context)).toBe('1/6');

  const popup = await context.newPage();
  await popup.goto(extensionUrl('popup.html#/profile'));
  await expect(popup.getByRole('img', { name: '1 of 6 sessions today' })).toBeVisible();
  // The goal (6) is not reached yet: no streak so far.
  await expect(stat(popup, 'Workdays in a row')).toHaveText('0');
  await expect(stat(popup, 'Sessions')).toHaveText('1');
  await expect(stat(popup, 'Exercises')).toHaveText('8');
  await expect(popup.getByRole('img', { name: /^Sprout the plant: a seed, happy$/ })).toBeVisible();
});

test('reaching the daily goal is celebrated and the badge shows a check mark', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('options.html'));
  // Every day a workday, so the streak starts whatever day the test runs.
  expect(
    await command(page, 'settings.update', { goal: { dailyBreaks: 1 }, workday: { days: [1, 2, 3, 4, 5, 6, 7] } }),
  ).toMatchObject({ ok: true });
  await doBreak(page, extensionUrl('session.html'));
  await expect(page.getByText('Daily goal reached. Well done!')).toBeVisible();
  await expect(page.getByText('1-day streak')).toBeVisible();
  await expect(page.getByText('Daily goal reached', { exact: true })).toBeVisible();
  await expect.poll(() => badgeText(context)).toBe('✓');
});
