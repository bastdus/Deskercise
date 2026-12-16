import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from './fixtures';

test('opens the onboarding page on install', async ({ context, extensionId }) => {
  const onboardingUrl = `chrome-extension://${extensionId}/onboarding.html`;
  // The tab opens once the background has set up the database, and may start as about:blank.
  const findPage = () => context.pages().find((candidate) => candidate.url() === onboardingUrl);
  await expect.poll(() => findPage() !== undefined, { timeout: 15_000 }).toBe(true);
  const page = findPage();
  if (!page) {
    throw new Error('onboarding page expected');
  }
  // A tab the extension opens itself may not get Playwright's locale emulation, so it can follow
  // the operating system's language: compare with the strings of the language actually shown.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const language = await page.locator('html').getAttribute('lang');
  const strings = JSON.parse(readFileSync(resolve(import.meta.dirname, `../../locales/${language}.json`), 'utf8'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(strings.onboarding.title);
  await expect(page.getByRole('note').getByRole('heading')).toHaveText(strings.onboarding.safetyTitle);
  // Automatic backups are explained and on by default; the user can turn them off here.
  await expect(page.getByLabel(strings.backup.auto.label)).toBeChecked();
});

test('the popup holds the whole app, one tab at a time', async ({ context, extensionUrl }) => {
  const page = await context.newPage();
  // The size Chrome gives the popup, which grows to fit its content.
  await page.setViewportSize({ width: 400, height: 600 });
  await page.goto(extensionUrl('popup.html'));
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  // Home also holds the program reminders use.
  await expect(page.getByRole('radio', { name: /^Full Body/ })).toBeChecked();
  const tabs = page.getByRole('navigation', { name: 'Sections' });
  for (const [tab, heading] of [
    ['Programs', 'Programs'],
    ['Exercises', 'Exercises'],
    ['Share', 'Share'],
    ['Settings', 'Settings'],
  ] as const) {
    await tabs.getByRole('link', { name: tab }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(tabs.getByRole('link', { name: tab })).toHaveAttribute('aria-current', 'page');
  }
  // The popup keeps its fixed frame: long screens scroll inside it, never the frame itself.
  const size = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
  expect(size).toEqual([400, 600]);
  // Chrome's default `font-size: 75%` for extension pages must not leak into ours.
  expect(await page.evaluate(() => getComputedStyle(document.body).fontSize)).toBe('16px');
});

test('language and theme can be changed and are shared across pages', async ({ context, extensionUrl }) => {
  const options = await context.newPage();
  await options.goto(extensionUrl('options.html#/settings'));
  await expect(options.getByRole('heading', { level: 1 })).toHaveText('Settings');

  await options.getByLabel('Language').selectOption('fr');
  await expect(options.getByRole('heading', { level: 1 })).toHaveText('Réglages');
  await expect(options.locator('html')).toHaveAttribute('lang', 'fr');

  await options.getByLabel('Thème').selectOption('dark');
  await expect(options.locator('html')).toHaveClass(/dark/);

  const popup = await context.newPage();
  await popup.goto(extensionUrl('popup.html'));
  await expect(popup.getByRole('heading', { level: 1 })).toHaveText("Aujourd'hui");
  await expect(popup.locator('html')).toHaveClass(/dark/);
});

for (const [language, heading] of [
  ['es', 'Ajustes'],
  ['it', 'Impostazioni'],
  ['de', 'Einstellungen'],
  ['pt', 'Configurações'],
] as const) {
  test(`the interface is available in ${language}`, async ({ context, extensionUrl }) => {
    const page = await context.newPage();
    await page.goto(extensionUrl('options.html#/settings'));
    await page.getByLabel('Language').selectOption(language);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  });
}
