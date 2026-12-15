import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests load the built Chromium extension (.output/chrome-mv3-e2e, built with `wxt build --mode e2e`).
 * `pnpm e2e` builds it first.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
});
