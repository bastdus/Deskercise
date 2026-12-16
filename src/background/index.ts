import { browser } from 'wxt/browser';
import { createIdGenerator } from '@/core/ids/uuid';
import { systemClock } from '@/core/time/clock';
import { DB_CHANGES_CHANNEL } from '@/db/names';
import { createDatabase } from '@/db/schema';
import { dispatchCommand, isCommandRequest } from '@/messaging/server';
import { createBrowserDownloads } from '@/platform/downloads';
import { createBrowserReminderPlatform } from '@/platform/reminders';
import { appVersion, openExtensionPage } from '@/platform/runtime';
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
  const platform = createBrowserReminderPlatform();
  const app = createBackgroundApp({
    db: createDatabase(),
    clock: systemClock,
    newId: createIdGenerator(systemClock),
    readMirror: () => readLocal('critical'),
    writeMirror: (state) => writeLocal('critical', state),
    builtins: loadBuiltins,
    announce: (change) => changes.postMessage(change),
    platform,
    devCommands: import.meta.env.MODE !== 'production',
    downloads: createBrowserDownloads(),
    appVersion: appVersion(),
  });
  const { reminders } = app;

  browser.runtime.onInstalled.addListener(({ reason }) => {
    void app.ensureReady().then((status) => {
      if (reason === 'install' && (status.diagnosis === 'fresh-install' || status.safeMode)) {
        void openExtensionPage('/onboarding.html');
      }
      return reminders.onBrowserStart();
    });
  });

  browser.runtime.onStartup.addListener(() => {
    void app.ensureReady().then(() => reminders.onBrowserStart());
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    void app.ensureReady().then(() => {
      if (alarm.name === 'maintenance') {
        return app.maintenance.run().then(
          () => undefined,
          (error: unknown) => console.warn('Deskercise: maintenance failed', error),
        );
      }
      if (alarm.name === 'backup') {
        return app.autoBackup.run().then(
          () => undefined,
          (error: unknown) => console.warn('Deskercise: automatic backup failed', error),
        );
      }
      return reminders.onAlarm(alarm.name);
    });
  });

  browser.idle.onStateChanged.addListener((state) => {
    void app.ensureReady().then(() => reminders.onIdleChange(state));
  });

  // The notification id is the session id. Start opens the break; snooze brings it back later.
  browser.notifications.onClicked.addListener((sessionId) => {
    void reminders.openBreak(sessionId);
  });
  browser.notifications.onButtonClicked?.addListener((sessionId, button) => {
    if (button === 0) {
      void reminders.openBreak(sessionId);
    } else {
      void reminders.snooze(sessionId).catch((error: unknown) => console.warn('Deskercise: snooze failed', error));
    }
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
