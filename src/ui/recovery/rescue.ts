import { DATABASE_NAME, TABLE_NAMES } from '@/db/names';

/** A raw copy of whatever could be read from a damaged database. Backup import accepts it (phase 2). */
export interface RescueDump {
  format: 'deskercise-rescue';
  version: 1;
  exportedAt: string;
  appVersion: string;
  tables: Record<string, unknown[]>;
  unreadable: string[];
}

function openExisting(): Promise<IDBDatabase | undefined> {
  return new Promise((resolve) => {
    const open = indexedDB.open(DATABASE_NAME);
    open.onupgradeneeded = () => open.transaction?.abort();
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => resolve(undefined);
  });
}

function readAll(db: IDBDatabase, table: string): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    try {
      const request = db.transaction(table, 'readonly').objectStore(table).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    } catch (error) {
      reject(error);
    }
  });
}

/** Read table by table; a table that fails is listed in `unreadable` and the rest is kept. */
export async function rescueDatabase(appVersion: string, now: Date): Promise<RescueDump> {
  const dump: RescueDump = {
    format: 'deskercise-rescue',
    version: 1,
    exportedAt: now.toISOString(),
    appVersion,
    tables: {},
    unreadable: [],
  };
  const db = await openExisting();
  if (!db) {
    dump.unreadable = [...TABLE_NAMES];
    return dump;
  }
  try {
    for (const table of TABLE_NAMES) {
      try {
        dump.tables[table] = await readAll(db, table);
      } catch {
        dump.unreadable.push(table);
      }
    }
  } finally {
    db.close();
  }
  return dump;
}
