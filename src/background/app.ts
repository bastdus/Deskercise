import { type Diagnosis, diagnose } from '@/core/durability/consistency';
import { buildCriticalState, parseCriticalState } from '@/core/durability/critical-state';
import type { CriticalState } from '@/core/schemas/critical-state';
import type { Clock } from '@/core/time/clock';
import { localDateOf } from '@/core/time/local-date';
import { getMeta, setMeta } from '@/db/meta';
import type { DbChange } from '@/db/names';
import type { DeskerciseDb, TableName } from '@/db/schema';
import { INITIALIZE_TABLES, initializeDatabase } from '@/db/write/initialize';
import { readMirrorInput } from '@/db/write/mirror-input';
import { probeDatabase } from '@/db/write/probe';
import { resetUserData } from '@/db/write/reset';
import { RESTORE_TABLES, restoreFromMirror } from '@/db/write/restore';
import { type Builtins, seedBuiltins } from '@/db/write/seed';
import { type SettingsPatch, updateSettings } from '@/db/write/settings';
import { runWriteUnit, type WriteUnitOutcome } from '@/db/write/unit';
import type { AppStatus } from '@/messaging/contract';
import { CommandFailure, type CommandHandlers } from '@/messaging/server';
import type { BackupDownloads } from '@/platform/downloads';
import { type AutoBackup, createAutoBackup } from './auto-backup';
import { createBackupImport } from './backup-import';
import { backupHandlers } from './commands/backup';
import { exchangeHandlers } from './commands/exchange';
import { libraryHandlers } from './commands/library';
import { scheduleHandlers } from './commands/schedule';
import { sessionHandlers } from './commands/session';
import { shareHandlers } from './commands/share';
import type { BackgroundContext } from './context';
import { createMaintenance, type Maintenance } from './maintenance';
import { createReminderService, type ReminderPlatform, type ReminderService } from './reminders';
import { loadRules } from './rules';

export interface BackgroundDeps {
  db: DeskerciseDb;
  clock: Clock;
  newId: () => string;
  readMirror: () => Promise<unknown>;
  writeMirror: (state: CriticalState) => Promise<void>;
  builtins: () => Builtins & { defaultProgramIds: readonly string[] };
  /** Tell open pages which tables changed (a BroadcastChannel in production). */
  announce: (change: DbChange) => void;
  /** Alarms, idle detection, notifications and windows. */
  platform: ReminderPlatform;
  /** Development and E2E builds accept `dev.*` commands; release builds refuse them. */
  devCommands: boolean;
  /** Saves automatic backups into Downloads. */
  downloads: BackupDownloads;
  /** Written into backup files. */
  appVersion: string;
}

export interface BackgroundApp {
  /** Runs the startup check once per worker lifetime; every command waits for it. */
  ensureReady: () => Promise<AppStatus>;
  refreshMirror: () => Promise<void>;
  handlers: CommandHandlers;
  reminders: ReminderService;
  /** The `maintenance` alarm's work: rollup of old detail. */
  maintenance: Maintenance;
  /** The `backup` alarm's work: an automatic backup when one is due. */
  autoBackup: AutoBackup;
}

const SETUP_TABLES: readonly TableName[] = [
  ...new Set([...INITIALIZE_TABLES, ...RESTORE_TABLES, 'exercises', 'programs'] as const),
];

/**
 * The background's logic, independent of extension APIs so it can be tested against a fake
 * IndexedDB and storage. `background/index.ts` wires it to the real browser.
 */
export function createBackgroundApp(deps: BackgroundDeps): BackgroundApp {
  const { db, clock } = deps;
  let ready: Promise<AppStatus> | undefined;

  const today = () => localDateOf(clock.now(), clock.timeZone());

  async function refreshMirror(): Promise<void> {
    const input = await readMirrorInput(db, clock.now(), today());
    if (input) {
      await deps.writeMirror(buildCriticalState(input));
    }
  }

  /** Run a write unit, then refresh the mirror and tell open pages: commit first, mirror second. */
  async function commit<T>(
    tables: readonly TableName[],
    work: () => Promise<T>,
    opId?: string,
  ): Promise<WriteUnitOutcome<T>> {
    const outcome = await runWriteUnit(db, tables, work, { opId });
    if (!outcome.replayed) {
      await refreshMirror();
      deps.announce({ tables: [...tables], writeSeq: outcome.writeSeq });
    }
    return outcome;
  }

  /** Create what is missing (device, settings, aggregates) and add new built-in content. */
  async function setUp(mirror: CriticalState | undefined, diagnosis: Diagnosis): Promise<void> {
    const builtins = deps.builtins();
    const restore = diagnosis === 'evicted' || diagnosis === 'partial-loss';
    const needsSetup =
      restore ||
      diagnosis === 'fresh-install' ||
      (await getMeta(db, 'seedVersion')) !== builtins.version ||
      (await db.settings.count()) === 0;
    if (!needsSetup) {
      return;
    }
    await commit(SETUP_TABLES, async () => {
      if (restore && mirror) {
        await restoreFromMirror(db, mirror, {
          now: clock.now(),
          timeZone: clock.timeZone(),
          newDeviceId: deps.newId,
          notice: diagnosis,
        });
      }
      await initializeDatabase(db, {
        now: clock.now(),
        today: today(),
        newDeviceId: deps.newId,
        defaultProgramIds: builtins.defaultProgramIds,
      });
      await seedBuiltins(db, builtins);
      // The popup shows the welcome until it is finished (D68); no tab opens at install.
      if (diagnosis === 'fresh-install') {
        await setMeta(db, 'onboardingPending', true);
      }
    });
  }

  async function bootstrap(): Promise<AppStatus> {
    const probe = await probeDatabase(db);
    const mirror = parseCriticalState(await deps.readMirror());
    const diagnosis = diagnose(probe, mirror);
    if (diagnosis === 'broken') {
      return { diagnosis, safeMode: true, mirrorAvailable: mirror !== undefined };
    }
    try {
      await setUp(mirror, diagnosis);
      if (diagnosis === 'mirror-behind') {
        await refreshMirror();
      }
    } catch (error) {
      // A database that opens but cannot be written to is treated like a broken one.
      console.error('Deskercise: startup failed', error);
      return { diagnosis: 'broken', safeMode: true, mirrorAvailable: mirror !== undefined };
    }
    return { diagnosis, safeMode: false, mirrorAvailable: mirror !== undefined };
  }

  function ensureReady(): Promise<AppStatus> {
    ready ??= bootstrap();
    return ready;
  }

  // Another context deleted or upgraded the database (eviction, a reset from a page, an update):
  // Dexie closes this connection, and the next command runs the startup check again.
  db.on('versionchange', () => {
    ready = undefined;
  });

  async function writable(): Promise<void> {
    const status = await ensureReady();
    if (status.safeMode) {
      throw new CommandFailure({ code: 'safe-mode', messageKey: 'errors.safeMode' });
    }
  }

  const context: BackgroundContext = { db, clock, newId: deps.newId, commit, writable, rules: loadRules() };
  const reminders = createReminderService(context, deps.platform);
  const imports = createBackupImport(context, reminders.progress, () =>
    resetUserData(db, { now: clock.now(), today: today(), newDeviceId: deps.newId, builtins: deps.builtins() }),
  );
  const maintenance = createMaintenance(context, reminders.progress, imports);
  const autoBackup = createAutoBackup(context, {
    downloads: deps.downloads,
    idleState: (seconds) => deps.platform.idleState(seconds),
    appVersion: deps.appVersion,
  });

  const handlers: CommandHandlers = {
    ...libraryHandlers(context),
    ...exchangeHandlers(context),
    ...sessionHandlers(context, reminders, { devCommands: deps.devCommands }),
    ...scheduleHandlers(context, reminders),
    ...shareHandlers(context),
    // Settings may have changed: work hours, interval, the program in use.
    ...backupHandlers(
      context,
      { imports, autoBackup, afterImport: () => reminders.reschedule() },
      { devCommands: deps.devCommands },
    ),

    'app.status': () => ensureReady(),

    'settings.update': async (payload, { opId }) => {
      await writable();
      const { writeSeq } = await commit(
        ['settings'],
        async () => {
          await updateSettings(db, payload as SettingsPatch, clock.now());
          return null;
        },
        opId,
      );
      // Work hours, sessions a day or idle threshold may have changed.
      await reminders.reschedule();
      return { writeSeq };
    },

    'recovery.restoreFromMirror': async (_payload, { opId }) => {
      await writable();
      const mirror = parseCriticalState(await deps.readMirror());
      if (!mirror) {
        throw new CommandFailure({ code: 'unavailable', messageKey: 'errors.noMirror' });
      }
      const { result, writeSeq } = await commit(
        SETUP_TABLES,
        async () => {
          const restored = await restoreFromMirror(db, mirror, {
            now: clock.now(),
            timeZone: clock.timeZone(),
            newDeviceId: deps.newId,
            notice: undefined,
          });
          return { badgesRestored: restored.badgesRestored };
        },
        opId,
      );
      return { writeSeq, badgesRestored: result.badgesRestored };
    },

    'recovery.resetDatabase': async () => {
      ready = undefined;
      await db.delete();
      const status = await ensureReady();
      // A repaired database is not a new user: the popup goes on to Settings › Backups.
      if (!status.safeMode) {
        await commit(['meta'], () => db.meta.delete('onboardingPending'));
      }
      return status;
    },

    'onboarding.finish': async (_payload, { opId }) => {
      await writable();
      const { writeSeq } = await commit(
        ['meta'],
        async () => {
          await db.meta.delete('onboardingPending');
          return null;
        },
        opId,
      );
      return { writeSeq };
    },

    'recovery.dismissNotice': async (_payload, { opId }) => {
      await writable();
      const { writeSeq } = await commit(
        ['meta'],
        async () => {
          await db.meta.delete('recoveryNotice');
          return null;
        },
        opId,
      );
      return { writeSeq };
    },
  };

  return { ensureReady, refreshMirror, handlers, reminders, maintenance, autoBackup };
}
