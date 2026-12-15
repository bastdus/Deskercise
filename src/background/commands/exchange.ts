import { applyImportPlan, planImport } from '@/core/exchange/import-plan';
import { parseShareText } from '@/core/exchange/parse';
import type { ExerciseRow, ProgramRow } from '@/core/schemas/rows';
import { CommandFailure, type CommandHandlers } from '@/messaging/server';
import type { BackgroundContext } from '../context';

const byId = <T extends { id: string }>(rows: readonly (T | undefined)[]) =>
  new Map(rows.flatMap((row) => (row ? [[row.id, row] as const] : [])));

/** Share files: the import is planned again here from the file itself, then written at once. */
export function exchangeHandlers({
  db,
  clock,
  newId,
  commit,
  writable,
}: BackgroundContext): Pick<CommandHandlers, 'exchange.import'> {
  return {
    'exchange.import': async ({ text, choices }, { opId }) => {
      await writable();
      const parsed = parseShareText(text);
      if (!parsed.ok) {
        throw new CommandFailure({ code: 'invalid', messageKey: 'errors.invalidFile' });
      }
      const { contents } = parsed;
      const { result, writeSeq } = await commit(
        ['exercises', 'programs'],
        async () => {
          // The whole library (a few hundred rows): matching ids, and names taken for "(2)" copies.
          const [exercises, programs] = await Promise.all([db.exercises.toArray(), db.programs.toArray()]);
          const local = { exercises: byId<ExerciseRow>(exercises), programs: byId<ProgramRow>(programs) };
          const writes = applyImportPlan(planImport(contents, local), choices, { now: clock.now(), newId, local });
          await db.exercises.bulkPut(writes.exercises);
          await db.programs.bulkPut(writes.programs);
          return writes.counts;
        },
        opId,
      );
      return { writeSeq, counts: result };
    },
  };
}
