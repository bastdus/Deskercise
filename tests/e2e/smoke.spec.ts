import { expect, test } from './fixtures';

test('opens the onboarding page on install', async ({ context, extensionId }) => {
  const onboardingUrl = `chrome-extension://${extensionId}/onboarding.html`;
  const page =
    context.pages().find((candidate) => candidate.url() === onboardingUrl) ??
    (await context.waitForEvent('page', { predicate: (candidate) => candidate.url() === onboardingUrl }));
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome to Deskercise' })).toBeVisible();
  await expect(page.getByRole('note')).toContainText('Stop if anything hurts');
});

test('the popup renders', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  await page.goto(extensionUrl('popup.html'));
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Deskercise' }).first()).toBeVisible();
});

test('language and theme can be changed and are shared across pages', async ({ context, extensionUrl }) => {
  const options = await context.newPage();
  await options.goto(extensionUrl('options.html'));
  await expect(options.getByRole('heading', { level: 1 })).toHaveText('Welcome to Deskercise');

  await options.getByLabel('Language').selectOption('fr');
  await expect(options.getByRole('heading', { level: 1 })).toHaveText('Bienvenue dans Deskercise');
  await expect(options.locator('html')).toHaveAttribute('lang', 'fr');

  await options.getByLabel('Thème').selectOption('dark');
  await expect(options.locator('html')).toHaveClass(/dark/);

  const popup = await context.newPage();
  await popup.goto(extensionUrl('popup.html'));
  await expect(popup.getByRole('heading', { level: 1 })).toHaveText("Aujourd'hui");
  await expect(popup.locator('html')).toHaveClass(/dark/);
});

for (const [language, heading] of [
  ['es', 'Te damos la bienvenida a Deskercise'],
  ['it', 'Ti diamo il benvenuto in Deskercise'],
  ['de', 'Willkommen bei Deskercise'],
  ['pt', 'Boas-vindas ao Deskercise'],
] as const) {
  test(`the interface is available in ${language}`, async ({ context, extensionUrl }) => {
    const page = await context.newPage();
    await page.goto(extensionUrl('options.html'));
    await page.getByLabel('Language').selectOption(language);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  });
}
