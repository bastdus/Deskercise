import { type DependencyList, useEffect, useState } from 'react';
import type { TableName } from '@/db/names';
import type { ReadStore } from '@/db/read/store';
import { onTablesChanged, pageStore } from '@/ui/database';

/**
 * Read from the database, and read again whenever the background commits a change to one of
 * `tables`. Returns undefined until the first result.
 */
export function useDbQuery<T>(
  tables: readonly TableName[],
  query: (store: ReadStore) => Promise<T>,
  deps: DependencyList,
): T | undefined {
  const [value, setValue] = useState<T>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the caller lists the query's dependencies.
  useEffect(() => {
    let cancelled = false;
    const run = () => {
      pageStore()
        .then(query)
        .then(
          (result) => {
            if (!cancelled) {
              setValue(result);
            }
          },
          (error: unknown) => console.error('Deskercise: database read failed', error),
        );
    };
    run();
    const stop = onTablesChanged(tables, run);
    return () => {
      cancelled = true;
      stop();
    };
  }, [tables.join(), ...deps]);
  return value;
}
