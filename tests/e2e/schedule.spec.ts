import { expect, test } from './fixtures';

test('the workday and reminders are saved as they change', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('options.html#/settings'));
  await expect(page.getByRole('heading', { name: 'Workday and reminders' })).toBeVisible();

  await expect(page.getByRole('checkbox', { name: 'Monday' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Saturday' })).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'Saturday' }).click();
  await page.getByLabel('Remind me').selectOption({ label: 'Every 30 min' });
  await page.getByLabel('Open sessions in').selectOption({ label: 'A browser tab' });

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
  // The daily goal is chosen in the welcome, not here.
  await expect(page.getByLabel('Daily goal')).toHaveCount(0);
  await expect(page.getByLabel('Open sessions in')).toHaveValue('tab');
  await expect(page.getByLabel('End', { exact: true })).toHaveValue('17:30');
  await expect(page.getByRole('checkbox', { name: 'Lunch break' })).not.toBeChecked();
});

test('the popup pauses reminders for the day and turns on discreet mode', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('popup.html'));
  await expect(page.getByText(/^Next session around /)).toBeVisible();

  await page.getByRole('button', { name: 'Pause for today' }).click();
  await expect(page.getByText('Reminders paused until tomorrow.')).toBeVisible();
  await page.getByRole('button', { name: 'Resume reminders' }).click();
  await expect(page.getByText('Reminders paused until tomorrow.')).toHaveCount(0);

  await page.getByRole('button', { name: 'Discreet for 2 h' }).click();
  await expect(page.getByText(/Discreet mode until /)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Discreet for 2 h' })).toBeDisabled();
});
