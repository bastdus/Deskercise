import { browser } from 'wxt/browser';
import { openExtensionPage } from '@/platform/runtime';

/**
 * Background entry point (service worker on Chromium, event page on Firefox).
 *
 * Rules (see docs/ARCHITECTURE.md §6): register every listener synchronously here, keep no
 * state that matters in memory, make every handler idempotent, schedule with alarms only.
 */
export function startBackground(): void {
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      void openExtensionPage('/onboarding.html');
    }
  });
}
