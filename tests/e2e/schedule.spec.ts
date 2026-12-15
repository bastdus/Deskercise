import { expect, test } from './fixtures';

test('the workday and reminders are saved as they change', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('options.html#/settings'));
  await expect(page.getByRole('heading', { name: 'Workday and reminders' })).toBeVisible();

  await expect(page.getByRole('checkbox', { name: 'Monday' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Saturday' })).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'Saturday' }).click();
  await page.getByLabel('Remind me').selectOption({ label: 'Every 30 min' });
  await page.getByLabel('Daily goal').selectOption({ label: '4 breaks a day' });
  await page.getByLabel('Open breaks in').selectOption({ label: 'A browser tab' });

  // An impossible workday is explained and not saved.
  await page.getByLabel('End', { exact: true }).fill('08:00');
  await expect(page.getByRole('alert')).toHaveText('The workday must end after it starts.');
  await page.getByLabel('End', { exact: true }).fill('17:30');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Lunch break' }).click();
  await expect(page.getByLabel('Lunch from')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Saturday' })).toBeChecked();
  await expect(page.getByLabel('Remind me')).toHaveValue('30');
  await expect(page.getByLabel('Daily goal')).toHaveValue('4');
  await expect(page.getByLabel('Open breaks in')).toHaveValue('tab');
  await expect(page.getByLabel('End', { exact: true })).toHaveValue('17:30');
  await expect(page.getByRole('checkbox', { name: 'Lunch break' })).not.toBeChecked();
});

test('time off is listed and can be removed', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('options.html#/settings'));
  const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { name: 'Time off' }) });
  await expect(card.getByText('No time off planned.')).toBeVisible();

  await card.getByLabel('Kind').selectOption({ label: 'Public holiday' });
  await card.getByLabel('From').fill('2099-12-24');
  await card.getByLabel('To').fill('2099-12-26');
  await card.getByRole('button', { name: 'Add' }).click();
  const row = card.getByRole('listitem');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Public holiday');
  await expect(row).toContainText('Dec 24');

  await row.getByRole('button', { name: /^Remove Public holiday/ }).click();
  await expect(card.getByText('No time off planned.')).toBeVisible();
});

test('the popup pauses reminders for the day and turns on discreet mode', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('popup.html'));
  await expect(page.getByText('Breaks today: 0 of 6')).toBeVisible();

  await page.getByRole('button', { name: 'Pause for today' }).click();
  await expect(page.getByText('Reminders paused until tomorrow.')).toBeVisible();
  await page.getByRole('button', { name: 'Resume reminders' }).click();
  await expect(page.getByText('Reminders paused until tomorrow.')).toHaveCount(0);

  await page.getByRole('button', { name: 'Discreet for 2 h' }).click();
  await expect(page.getByText(/^Discreet mode until /)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Discreet for 2 h' })).toBeDisabled();
});
