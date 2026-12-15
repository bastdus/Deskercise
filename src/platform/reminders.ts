import { browser } from 'wxt/browser';
import type { Language } from '@/core/i18n/languages';
import type { RuntimeState } from '@/core/schemas/runtime';
import { createI18n } from '@/i18n';
import { readLocal, writeLocal } from './storage';

export type IdleState = 'active' | 'idle' | 'locked';
export type Translate = (key: string, params?: Record<string, string | number>) => string;

export interface ReminderNotification {
  title: string;
  message: string;
  /** Start, then snooze. Browsers without notification buttons (Firefox) open the break on click. */
  buttons: [string, string];
  requireInteraction: boolean;
}

/** Browser APIs the reminders use, injected so the logic runs in tests with fakes. */
export interface ReminderPlatform {
  /** One-shot `reminder` alarm; undefined clears it. */
  setReminderAlarm(when: number | undefined): Promise<void>;
  ensureTickAlarm(): Promise<void>;
  setIdleThreshold(seconds: number): void;
  idleState(thresholdSeconds: number): Promise<IdleState>;
  showNotification(id: string, notification: ReminderNotification): Promise<void>;
  clearNotification(id: string): Promise<void>;
  /** Open the break page, for a given session or a new break. */
  openSession(sessionId: string | undefined, openIn: 'window' | 'tab'): Promise<void>;
  readRuntime(): Promise<unknown>;
  writeRuntime(state: RuntimeState): Promise<void>;
  translator(language: Language): Promise<Translate>;
  browserLanguages(): readonly string[];
}

const TICK_MINUTES = 5;
const SESSION_WINDOW = { width: 440, height: 720 };

/** The reminder pipeline's browser side: alarms, idle, notifications, windows, storage. */
export function createBrowserReminderPlatform(): ReminderPlatform {
  const translators = new Map<Language, Promise<Translate>>();
  return {
    async setReminderAlarm(when) {
      await browser.alarms.clear('reminder');
      if (when !== undefined) {
        await browser.alarms.create('reminder', { when });
      }
    },
    async ensureTickAlarm() {
      if (!(await browser.alarms.get('tick'))) {
        await browser.alarms.create('tick', { periodInMinutes: TICK_MINUTES, delayInMinutes: 1 });
      }
    },
    setIdleThreshold(seconds) {
      browser.idle.setDetectionInterval(Math.max(15, seconds));
    },
    idleState: (seconds) => browser.idle.queryState(Math.max(15, seconds)),
    async showNotification(id, notification: ReminderNotification) {
      await browser.notifications.create(id, {
        type: 'basic',
        iconUrl: browser.runtime.getURL('/icon/128.png'),
        title: notification.title,
        message: notification.message,
        // Firefox has neither buttons nor `requireInteraction`: a click opens the break.
        ...(import.meta.env.FIREFOX
          ? {}
          : {
              buttons: notification.buttons.map((title) => ({ title })),
              requireInteraction: notification.requireInteraction,
            }),
      });
    },
    async clearNotification(id) {
      await browser.notifications.clear(id);
    },
    async openSession(sessionId, openIn) {
      const url = browser.runtime.getURL(`/session.html${sessionId ? `?session=${sessionId}` : ''}`);
      if (openIn === 'tab') {
        await browser.tabs.create({ url });
        return;
      }
      await browser.windows.create({ url, type: 'popup', focused: true, ...SESSION_WINDOW });
    },
    readRuntime: () => readLocal('runtime'),
    writeRuntime: (state: RuntimeState) => writeLocal('runtime', state),
    translator(language) {
      let translator = translators.get(language);
      if (!translator) {
        translator = createI18n(language).then(
          (instance) => (key: string, params?: Record<string, string | number>) =>
            // Keys are checked by the locale tests; dynamic keys bypass the typed overloads here.
            (instance.t as unknown as (key: string, options?: object) => string)(key, params),
        );
        translators.set(language, translator);
      }
      return translator;
    },
    browserLanguages: () => navigator.languages,
  };
}
