/** A fake browser profile for background tests: fake IndexedDB, in-memory mirror, manual clock. */
import { vi } from 'vitest';
import { type BackgroundApp, createBackgroundApp } from '@/background/app';
import { loadBuiltins } from '@/background/builtins';
import { parseCriticalState } from '@/core/durability/critical-state';
import { createIdGenerator } from '@/core/ids/uuid';
import type { CriticalState } from '@/core/schemas/critical-state';
import { createManualClock } from '@/core/time/clock';
import { createDatabase, type DeskerciseDb } from '@/db/schema';
import type { CommandName, CommandResponse } from '@/messaging/contract';
import { dispatchCommand } from '@/messaging/server';
import type { IdleState, ReminderNotification, ReminderPlatform } from '@/platform/reminders';
import { NOW } from './durability';

const databases: DeskerciseDb[] = [];

/** A browser profile: one database name and one `storage.local` that outlive worker restarts. */
export function createProfile() {
  const name = `test-${crypto.randomUUID()}`;
  const clock = createManualClock(NOW, 'Europe/Paris');
  let stored: unknown;
  const writeMirror = vi.fn(async (state: CriticalState) => {
    stored = JSON.parse(JSON.stringify(state));
  });
  const announce = vi.fn();
  const browser = createFakeBrowser();
  return {
    clock,
    writeMirror,
    announce,
    browser,
    mirror: () => parseCriticalState(stored),
    setMirror: (value: unknown) => {
      stored = value;
    },
    /** Start a new worker (a fresh in-memory state, same persistent storage). */
    start(): { app: BackgroundApp; db: DeskerciseDb } {
      const db = createDatabase(name);
      databases.push(db);
      const app = createBackgroundApp({
        db,
        clock,
        newId: createIdGenerator(clock),
        readMirror: async () => stored,
        writeMirror,
        builtins: loadBuiltins,
        announce,
        platform: browser.platform,
        devCommands: true,
      });
      return { app, db };
    },
  };
}

export async function command<C extends CommandName>(
  app: BackgroundApp,
  cmd: C,
  payload: unknown,
  opId: string = crypto.randomUUID(),
): Promise<CommandResponse<C>> {
  return (await dispatchCommand(app.handlers, {
    kind: 'deskercise/command',
    cmd,
    opId,
    payload,
  })) as CommandResponse<C>;
}

/** Delete every database the profiles of a test created (call it in `afterEach`). */
export async function deleteProfiles(): Promise<void> {
  for (const db of databases.splice(0)) {
    await db.delete();
  }
}

/** The browser side of reminders, in memory: alarms, notifications, idle state, storage.local. */
export function createFakeBrowser() {
  const state = {
    reminderAlarm: undefined as number | undefined,
    tick: false,
    maintenance: false,
    idle: 'active' as IdleState,
    idleThreshold: 0,
    notifications: new Map<string, ReminderNotification>(),
    opened: [] as { sessionId: string | undefined; openIn: 'window' | 'tab' }[],
    runtime: undefined as unknown,
    badge: '',
  };
  const platform: ReminderPlatform = {
    async setReminderAlarm(when) {
      state.reminderAlarm = when;
    },
    async ensureAlarms() {
      state.tick = true;
      state.maintenance = true;
    },
    setIdleThreshold(seconds) {
      state.idleThreshold = seconds;
    },
    idleState: async () => state.idle,
    async showNotification(id, notification) {
      state.notifications.set(id, notification);
    },
    async clearNotification(id) {
      state.notifications.delete(id);
    },
    async setBadge(text) {
      state.badge = text;
    },
    async openSession(sessionId, openIn) {
      state.opened.push({ sessionId, openIn });
    },
    readRuntime: async () => state.runtime,
    async writeRuntime(runtime) {
      state.runtime = JSON.parse(JSON.stringify(runtime));
    },
    translator: async (language) => (key, params) => `${language}:${key}${params ? JSON.stringify(params) : ''}`,
    browserLanguages: () => ['fr-FR'],
  };
  return { state, platform };
}
