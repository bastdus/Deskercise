import { expect, test } from './fixtures';

test.describe('right after install', () => {
  // The setup is the only write so far.
  test.use({ onboarded: false });

  test('the critical-state mirror is written after setup', async ({ context }) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    await expect
      .poll(() =>
        worker.evaluate(async () => {
          // Runs inside the service worker, where the extension API is the `chrome` global.
          const api = (globalThis as unknown as { chrome: typeof import('wxt/browser').browser }).chrome;
          const { critical } = await api.storage.local.get('critical');
          return critical as { v: number; writeSeq: number } | undefined;
        }),
      )
      .toMatchObject({ v: 1, writeSeq: 1 });
  });
});
