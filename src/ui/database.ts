import { DATABASE_NAME, DB_CHANGES_CHANNEL, type DbChange, type TableName } from '@/db/names';
import { openReadStore, type ReadStore } from '@/db/read/store';

let store: Promise<ReadStore> | undefined;

/** The page's read-only connection, opened once. A failed open is retried on the next call. */
export function pageStore(): Promise<ReadStore> {
  store ??= openReadStore(DATABASE_NAME, () => window.location.reload()).catch((error: unknown) => {
    store = undefined;
    throw error;
  });
  return store;
}

/** Call `listener` after each write unit the background commits to one of `tables`. */
export function onTablesChanged(tables: readonly TableName[], listener: () => void): () => void {
  const channel = new BroadcastChannel(DB_CHANGES_CHANNEL);
  channel.onmessage = (event: MessageEvent<DbChange>) => {
    if (event.data.tables.some((table) => tables.includes(table))) {
      listener();
    }
  };
  return () => channel.close();
}
