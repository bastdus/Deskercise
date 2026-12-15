import type { TableName } from '../names';

export interface ReadQuery {
  index?: string;
  range?: IDBKeyRange;
  direction?: 'next' | 'prev';
  limit?: number;
}

/**
 * Read-only access to the database for pages, on plain IndexedDB: pages never write, and Dexie
 * (about 33 KB gzip) stays out of their bundles (docs/ARCHITECTURE.md §8, popup budget).
 */
export interface ReadStore {
  get<T>(table: TableName, key: IDBValidKey): Promise<T | undefined>;
  getAll<T>(table: TableName, query?: ReadQuery): Promise<T[]>;
  close(): void;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function source(db: IDBDatabase, table: TableName, index: string | undefined): IDBObjectStore | IDBIndex {
  const store = db.transaction(table, 'readonly').objectStore(table);
  return index === undefined ? store : store.index(index);
}

export function createReadStore(db: IDBDatabase): ReadStore {
  return {
    async get<T>(table: TableName, key: IDBValidKey) {
      return (await request(db.transaction(table, 'readonly').objectStore(table).get(key))) as T | undefined;
    },
    async getAll<T>(table: TableName, query: ReadQuery = {}) {
      const target = source(db, table, query.index);
      if (query.direction !== 'prev') {
        return (await request(target.getAll(query.range, query.limit))) as T[];
      }
      // getAll() has no direction: walk a cursor backwards for "latest first" pages.
      return new Promise<T[]>((resolve, reject) => {
        const rows: T[] = [];
        const cursorRequest = target.openCursor(query.range, 'prev');
        cursorRequest.onerror = () => reject(cursorRequest.error);
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result;
          if (!cursor || (query.limit !== undefined && rows.length >= query.limit)) {
            resolve(rows);
            return;
          }
          rows.push(cursor.value as T);
          cursor.continue();
        };
      });
    },
    close: () => db.close(),
  };
}

export class DatabaseUnavailableError extends Error {
  override readonly name = 'DatabaseUnavailableError';
}

/**
 * Open the existing database without upgrading it. Only the background creates or upgrades the
 * schema; when it does, `onVersionChange` lets the page close and reload.
 */
export function openReadStore(name: string, onVersionChange: () => void): Promise<ReadStore> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onupgradeneeded = () => {
      // The database does not exist yet: do not create an empty one behind the background's back.
      open.transaction?.abort();
    };
    open.onerror = () => reject(open.error ?? new DatabaseUnavailableError('Cannot open the database'));
    open.onblocked = () => reject(new DatabaseUnavailableError('Database is being upgraded'));
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => {
        db.close();
        onVersionChange();
      };
      resolve(createReadStore(db));
    };
  });
}
