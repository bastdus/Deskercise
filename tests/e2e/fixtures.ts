import { resolve } from 'node:path';
import { type BrowserContext, test as base, chromium } from '@playwright/test';

// Built with `wxt build --mode e2e`: same code as a release, plus the `dev.*` test commands.
const EXTENSION_PATH = resolve(import.meta.dirname, '../../.output/chrome-mv3-e2e');

interface ExtensionFixtures {
  context: BrowserContext;
  extensionId: string;
  extensionUrl: (path: string) => string;
}

/** A fresh browser profile with the built extension loaded (a second one for device-to-device tests). */
export function launchProfile(): Promise<BrowserContext> {
  return chromium.launchPersistentContext('', {
    channel: 'chromium',
    locale: 'en-US',
    args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
  });
}

/** The extension pages of a profile: `chrome-extension://<id>/<path>`. */
export async function extensionUrlOf(context: BrowserContext): Promise<(path: string) => string> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  return (path: string) => `chrome-extension://${id}/${path.replace(/^\//, '')}`;
}

export const test = base.extend<ExtensionFixtures>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright fixtures require an object pattern.
  context: async ({}, use) => {
    const context = await launchProfile();
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    await use(new URL(worker.url()).host);
  },
  extensionUrl: async ({ extensionId }, use) => {
    await use((path: string) => `chrome-extension://${extensionId}/${path.replace(/^\//, '')}`);
  },
});

export const expect = test.expect;
