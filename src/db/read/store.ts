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
  /**
   * Every row of a query, in key order, `pageSize` rows at a time. Each page is read in its own
   * short transaction, so the caller may await anything between pages (a backup compresses its
   * output there); rows written meanwhile may or may not be seen.
   */
  scan<T>(table: TableName, query?: Pick<ReadQuery, 'index' | 'range'>, pageSize?: number): AsyncGenerator<T[]>;
  close(): void;
}

interface Position {
  key: IDBValidKey;
  primaryKey: IDBValidKey;
}

/** The query's range, starting again at the last row read. */
function resumeRange(range: IDBKeyRange | undefined, after: Position, onIndex: boolean): IDBKeyRange {
  // On an index several rows share a key: start at that key and skip what was already read.
  const lowerOpen = !onIndex;
  if (range?.upper === undefined) {
    return IDBKeyRange.lowerBound(after.key, lowerOpen);
  }
  return IDBKeyRange.bound(after.key, range.upper, lowerOpen, range.upperOpen);
}

/** The primary key of a row, from the store's key path (`id`, or `[localDate, deviceId]`). */
function primaryKeyOf(row: unknown, keyPath: string | string[]): IDBValidKey {
  const value = row as Record<string, IDBValidKey>;
  return typeof keyPath === 'string'
    ? (value[keyPath] as IDBValidKey)
    : keyPath.map((path) => value[path] as IDBValidKey);
}

/** Without an index, `getAll` reads a page at once, many times faster than walking a cursor. */
async function readKeyPage<T>(
  db: IDBDatabase,
  table: TableName,
  range: IDBKeyRange | undefined,
  pageSize: number,
): Promise<{ rows: T[]; last?: Position }> {
  const store = db.transaction(table, 'readonly').objectStore(table);
  const rows = (await request(store.getAll(range, pageSize))) as T[];
  const lastRow = rows.at(-1);
  if (lastRow === undefined) {
    return { rows };
  }
  const key = primaryKeyOf(lastRow, store.keyPath as string | string[]);
  return { rows, last: { key, primaryKey: key } };
}

function readPage<T>(
  db: IDBDatabase,
  table: TableName,
  query: Pick<ReadQuery, 'index' | 'range'>,
  after: Position | undefined,
  pageSize: number,
): Promise<{ rows: T[]; last?: Position }> {
  const onIndex = query.index !== undefined;
  if (!onIndex) {
    return readKeyPage<T>(db, table, after ? resumeRange(query.range, after, false) : query.range, pageSize);
  }
  return new Promise((resolve, reject) => {
    const rows: T[] = [];
    let last: Position | undefined;
    const cursorRequest = source(db, table, query.index).openCursor(
      after ? resumeRange(query.range, after, onIndex) : query.range,
    );
    cursorRequest.onerror = () => reject(cursorRequest.error);
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (!cursor) {
        resolve(last ? { rows, last } : { rows });
        return;
      }
      if (after && onIndex && indexedDB.cmp(cursor.key, after.key) === 0) {
        const order = indexedDB.cmp(cursor.primaryKey, after.primaryKey);
        if (order < 0) {
          cursor.continuePrimaryKey(after.key, after.primaryKey);
          return;
        }
        if (order === 0) {
          cursor.continue();
          return;
        }
      }
      rows.push(cursor.value as T);
      last = { key: cursor.key, primaryKey: cursor.primaryKey };
      if (rows.length >= pageSize) {
        resolve({ rows, last });
        return;
      }
      cursor.continue();
    };
  });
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
    async *scan<T>(table: TableName, query: Pick<ReadQuery, 'index' | 'range'> = {}, pageSize = 1000) {
      let after: Position | undefined;
      for (;;) {
        const page: { rows: T[]; last?: Position } = await readPage<T>(db, table, query, after, pageSize);
        if (page.rows.length > 0) {
          yield page.rows;
        }
        if (page.rows.length < pageSize || !page.last) {
          return;
        }
        after = page.last;
      }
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
