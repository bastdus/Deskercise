import { expect, test } from './fixtures';

test('the workday is saved as it changes, on Profile', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  // The workday sits on Profile, with the goal it sets (D83).
  await page.goto(extensionUrl('options.html#/profile'));
  await expect(page.getByRole('heading', { name: 'My day' })).toBeVisible();

  await expect(page.getByRole('checkbox', { name: 'Monday' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Saturday' })).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'Saturday' }).click();
  // One setting: the sessions a day space the reminders out over the day.
  await page.getByLabel('Sessions per day').selectOption('8');
  await expect(page.getByText('Reminders are spread from when you start your day until it ends.')).toBeVisible();
  // The day starts with a click on Home: only its end is set here (D81).
  await expect(page.getByLabel('Start', { exact: true })).toHaveCount(0);

  // An impossible workday is explained and not saved.
  await page.getByLabel('Workday ends at').fill('13:00');
  await expect(page.getByRole('alert')).toHaveText('Lunch must end before the workday ends.');
  await page.getByLabel('Workday ends at').fill('17:30');
  await expect(page.getByRole('alert')).toHaveCount(0);
  // Lunch is explained, and reminders always skip someone away from the computer (no option).
  await expect(page.getByText('No session during lunch: reminders wait until it ends.')).toBeVisible();
  await expect(page.getByText("No reminders when I'm away", { exact: false })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Lunch break' }).click();
  await expect(page.getByText('No session during lunch', { exact: false })).toHaveCount(0);
  await expect(page.getByLabel('Lunch from')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Saturday' })).toBeChecked();
  await expect(page.getByLabel('Sessions per day')).toHaveValue('8');
  await expect(page.getByLabel('Workday ends at')).toHaveValue('17:30');
  await expect(page.getByRole('checkbox', { name: 'Lunch break' })).not.toBeChecked();
});

test('the user starts their day, then can pause reminders for the day', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('popup.html'));
  // No reminder before the day is started (D81).
  await expect(page.getByText('Reminders begin when you start your day', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause for today' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Start my day' }).click();
  // Until the end of the workday (18:00), whenever the test runs.
  await expect(page.getByText(/^(Next session around |No reminder planned for now\.)/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start my day' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start my day' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Pause for today' }).click();
  await expect(page.getByText('Reminders paused until tomorrow.')).toBeVisible();
  await page.getByRole('button', { name: 'Resume reminders' }).click();
  await expect(page.getByText('Reminders paused until tomorrow.')).toHaveCount(0);
});
