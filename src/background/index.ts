import { browser } from 'wxt/browser';
import { createIdGenerator } from '@/core/ids/uuid';
import { systemClock } from '@/core/time/clock';
import { DB_CHANGES_CHANNEL } from '@/db/names';
import { createDatabase } from '@/db/schema';
import { dispatchCommand, isCommandRequest } from '@/messaging/server';
import { openExtensionPage } from '@/platform/runtime';
import { readLocal, writeLocal } from '@/platform/storage';
import { createBackgroundApp } from './app';
import { loadBuiltins } from './builtins';

/**
 * Background entry point (service worker on Chromium, event page on Firefox).
 *
 * Rules (see docs/ARCHITECTURE.md §6): register every listener synchronously here, keep no
 * state that matters in memory, make every handler idempotent, schedule with alarms only.
 */
export function startBackground(): void {
  const changes = new BroadcastChannel(DB_CHANGES_CHANNEL);
  const app = createBackgroundApp({
    db: createDatabase(),
    clock: systemClock,
    newId: createIdGenerator(systemClock),
    readMirror: () => readLocal('critical'),
    writeMirror: (state) => writeLocal('critical', state),
    builtins: loadBuiltins,
    announce: (change) => changes.postMessage(change),
  });

  browser.runtime.onInstalled.addListener(({ reason }) => {
    void app.ensureReady().then((status) => {
      if (reason === 'install' && (status.diagnosis === 'fresh-install' || status.safeMode)) {
        return openExtensionPage('/onboarding.html');
      }
      return undefined;
    });
  });

  browser.runtime.onStartup.addListener(() => {
    void app.ensureReady();
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!isCommandRequest(message) || sender.id !== browser.runtime.id) {
      return undefined;
    }
    void dispatchCommand(app.handlers, message).then(sendResponse);
    return true;
  });

  void app.ensureReady();
}
