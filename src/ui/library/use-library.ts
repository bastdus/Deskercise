import { readLibrary } from '@/db/read/library';
import { readSettings } from '@/db/read/settings';
import { useDbQuery } from '@/ui/hooks/use-db-query';

const TABLES = ['exercises', 'programs', 'settings'] as const;

/** The library and the programs used for reminders, kept up to date with background writes. */
export function useLibrary() {
  return useDbQuery(
    TABLES,
    async (store) => {
      const [library, settings] = await Promise.all([readLibrary(store), readSettings(store)]);
      return {
        ...library,
        exercisesById: new Map(library.exercises.map((exercise) => [exercise.id, exercise])),
        activeIds: settings?.programs.activeIds ?? [],
      };
    },
    [],
  );
}

export type LibraryData = NonNullable<ReturnType<typeof useLibrary>>;
