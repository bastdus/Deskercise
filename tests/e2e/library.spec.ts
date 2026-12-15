import { expect, test } from './fixtures';

test('create an exercise and a program, reorder steps by keyboard, and protect used exercises', async ({
  context,
  extensionUrl,
}) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('options.html#/library'));
  await expect(page.getByRole('heading', { name: 'Programs' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page');

  // A new exercise.
  await page.getByRole('button', { name: 'New exercise' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New exercise');
  await page.getByLabel('Name').fill('Pen twirls');
  await page.getByLabel('Instructions').fill('Twirl a pen between your fingers.\nSwitch hands.');
  await page.getByLabel('Seconds', { exact: true }).fill('20');
  await page.getByLabel('Body zone').selectOption('wrists-hands');
  await page.getByLabel('Tags').fill('Fingers, desk fun');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('heading', { name: 'Exercises' })).toBeVisible();
  await page.getByLabel('Search').fill('pen twirl');
  await expect(page.getByText('1 exercise', { exact: true })).toBeVisible();
  await expect(page.getByText('Wrists and hands · 20 s · Easy · Seated · Discreet · Yours')).toBeVisible();

  // A program using it, with the steps reordered from the keyboard.
  await page.getByRole('button', { name: 'New program' }).click();
  await page.getByLabel('Name').fill('Quick wrists');
  const add = page.getByLabel('Add an exercise');
  const firstBuiltin = await add.locator('option').nth(1).textContent();
  await add.selectOption({ label: firstBuiltin ?? '' });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await add.selectOption({ label: 'Pen twirls' });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Move Pen twirls (step 2) up' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('main ol > li').first()).toContainText('Pen twirls');
  // Focus stays on the moved step: it is now first, so it lands on its "down" button.
  await expect(page.getByRole('button', { name: 'Move Pen twirls (step 1) down' })).toBeFocused();
  await page.getByRole('button', { name: 'Save' }).click();

  const card = page.getByRole('listitem').filter({ hasText: 'Quick wrists' });
  await expect(card).toContainText('2 exercises');
  await card.getByLabel('Use for reminders').check();
  await expect(card.getByLabel('Use for reminders')).toBeChecked();

  // An exercise used by a program cannot be deleted.
  await page.getByRole('button', { name: 'Delete Pen twirls' }).click();
  await page.getByRole('button', { name: 'Confirm deletion' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'This exercise is used by a program. Remove it from the program first.',
  );

  // Editor links survive a reload.
  await card.getByRole('link', { name: 'Edit Quick wrists' }).click();
  await page.reload();
  await expect(page.getByLabel('Name')).toHaveValue('Quick wrists');
});
