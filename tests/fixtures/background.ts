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
import type { BackupDownloads } from '@/platform/downloads';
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
        downloads: browser.downloads,
        appVersion: '0.1.0',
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
    backupCheck: false,
    /** Files in the fake Downloads folder, by download id. */
    files: new Map<number, { name: string; file: Blob }>(),
    nextDownloadId: 1,
    failDownloads: false,
  };
  const downloads: BackupDownloads = {
    async save(file, name) {
      if (state.failDownloads) {
        throw new Error('disk full');
      }
      const id = state.nextDownloadId++;
      state.files.set(id, { name, file });
      return id;
    },
    async remove(id) {
      state.files.delete(id);
    },
  };
  const platform: ReminderPlatform = {
    async setReminderAlarm(when) {
      state.reminderAlarm = when;
    },
    async ensureAlarms() {
      state.tick = true;
      state.maintenance = true;
      state.backupCheck = true;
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
  return { state, platform, downloads };
}
