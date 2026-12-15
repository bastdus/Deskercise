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
  return {
    clock,
    writeMirror,
    announce,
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
