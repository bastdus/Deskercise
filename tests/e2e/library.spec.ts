import { expect, test } from './fixtures';
import { rowAction } from './helpers';

test('the tabs are in order and Home selects the program reminders use', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('options.html'));
  const nav = page.getByRole('navigation', { name: 'Sections' });
  await expect(nav.getByRole('link')).toHaveText(['Home', 'Programs', 'Profile', 'Settings']);
  await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home');
  await expect(page.getByRole('button', { name: 'Start 🏋 Full Body' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Your program' })).toBeVisible();
  // Each program opens and closes on its own, whether chosen or not.
  const steps = page.getByRole('group', { name: 'Your program' }).getByRole('listitem');
  await expect(steps).toHaveCount(0);
  await page.getByRole('button', { name: 'Details: 🏋 Full Body' }).click();
  await expect(steps).toHaveCount(8);
  await page.getByRole('button', { name: 'Details: 🦵 Lower Body' }).click();
  await expect(steps).not.toHaveCount(8);
  await page.getByRole('button', { name: 'Details: 🏋 Full Body' }).click();
  await page.getByRole('button', { name: 'Details: 🦵 Lower Body' }).click();
  await expect(steps).toHaveCount(0);
  await expect(page.getByRole('radio', { name: /^🏋 Full Body/ })).toBeChecked();
  await expect(page.getByRole('radio')).toHaveCount(5);

  // Choose by keyboard: arrows move the choice inside the radio group.
  await page.getByRole('radio', { name: /^🏋 Full Body/ }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: /^🦵 Lower Body/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: /^🏋 Full Body/ })).not.toBeChecked();

  // The choice is saved: it survives a reload and shows in the Programs tab.
  await page.reload();
  await expect(page.getByRole('radio', { name: /^🦵 Lower Body/ })).toBeChecked();
  await nav.getByRole('link', { name: 'Programs' }).click();
  const lower = page.getByRole('listitem').filter({ hasText: '🦵 Lower Body' });
  await expect(lower.getByLabel('Current program')).toBeVisible();
  // A program unfolds to show its description and every exercise.
  await expect(lower.getByRole('listitem')).toHaveCount(0);
  await lower.getByRole('button', { name: /^🦵 Lower Body/ }).click();
  await expect(lower.getByRole('listitem')).not.toHaveCount(0);
  await expect(page.getByText('Built-in')).toHaveCount(0);

  // The current program cannot be deleted.
  await rowAction(page, '🦵 Lower Body', 'Delete');
  await expect(page.getByRole('alert')).toHaveText(
    'This is your current program. Choose another one on the Home tab before deleting it.',
  );
});

test('create an exercise and a program, reorder steps by keyboard, and protect used exercises', async ({
  context,
  extensionUrl,
}) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('options.html#/exercises'));

  // A new exercise.
  await page.getByRole('button', { name: 'New exercise' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New exercise');
  await page.getByLabel('Name').fill('Pen twirls');
  await page.getByLabel('Instructions').fill('Twirl a pen between your fingers.\nSwitch hands.');
  await page.getByLabel('Seconds', { exact: true }).fill('20');
  // At least one zone: the last one cannot be unchecked.
  await page.getByRole('checkbox', { name: 'Wrists and hands' }).check();
  await page.getByRole('checkbox', { name: 'Neck', exact: true }).uncheck();
  await expect(page.getByRole('checkbox', { name: 'Wrists and hands' })).toBeDisabled();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Exercises');
  await page.getByLabel('Search').fill('pen twirl');
  await expect(page.getByText('1 exercise', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pen twirls', exact: true }).click();
  await expect(page.getByText('Wrists and hands · 20 s · Discreet · Yours')).toBeVisible();

  // The name keeps the row: every action is in the menu at its right end.
  const row = page.getByRole('listitem').filter({ hasText: 'Pen twirls' });
  const nameBox = await row.getByRole('button', { name: 'Pen twirls', exact: true }).boundingBox();
  const menuBox = await row.getByRole('button', { name: 'Actions: Pen twirls' }).boundingBox();
  expect(nameBox && menuBox && Math.abs(nameBox.y + nameBox.height / 2 - (menuBox.y + menuBox.height / 2)) < 4).toBe(
    true,
  );
  expect(nameBox && menuBox && menuBox.x > nameBox.x + nameBox.width - 1).toBe(true);

  // A program using it, with the steps reordered from the keyboard.
  await page.getByRole('link', { name: 'Programs', exact: true }).click();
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

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Programs');
  const card = page.getByRole('listitem').filter({ hasText: 'Quick wrists' });
  await card.getByRole('button', { name: 'Quick wrists', exact: true }).click();
  await expect(card).toContainText('2 exercises');
  await expect(card).toContainText('Yours');

  // An exercise used by a program cannot be deleted.
  // The exercises are one tap away from the programs.
  await page.getByRole('button', { name: 'Exercises', exact: true }).click();
  await rowAction(page, 'Pen twirls', 'Delete');
  await expect(page.getByRole('alert')).toHaveText(
    'This exercise is used by a program. Remove it from the program first.',
  );

  // Editor links survive a reload, and go back to their own tab.
  await page.getByRole('link', { name: 'Programs', exact: true }).click();
  await rowAction(page, 'Quick wrists', 'Edit');
  await page.reload();
  await expect(page.getByLabel('Name')).toHaveValue('Quick wrists');
  await page.getByRole('link', { name: 'Back to programs' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Programs');
});
