import { deletedRow, nextActivePrograms, savedExercise, savedProgram } from '@/core/library/save';
import { SETTINGS_ROW_ID } from '@/core/schemas/keys';
import { ExerciseSchema, ProgramSchema } from '@/core/schemas/library';
import { CommandFailure, type CommandHandlers } from '@/messaging/server';
import type { BackgroundContext } from '../context';

type LibraryCommands = 'exercise.save' | 'exercise.delete' | 'program.save' | 'program.delete' | 'program.setActive';

const notFound = (messageKey: string) => new CommandFailure({ code: 'invalid', messageKey });

/** Exercises and programs: create, edit, delete (soft) and the reminder rotation. */
export function libraryHandlers({
  db,
  clock,
  newId,
  commit,
  writable,
}: BackgroundContext): Pick<CommandHandlers, LibraryCommands> {
  return {
    'exercise.save': async ({ id, exercise }, { opId }) => {
      await writable();
      const { result, writeSeq } = await commit(
        ['exercises'],
        async () => {
          const existing = id === undefined ? undefined : await db.exercises.get(id);
          if (id !== undefined && !existing) {
            throw notFound('errors.exerciseNotFound');
          }
          const row = savedExercise(existing, exercise, { now: clock.now(), newId });
          ExerciseSchema.parse(row);
          await db.exercises.put(row);
          return row.id;
        },
        opId,
      );
      return { id: result, writeSeq };
    },

    'exercise.delete': async ({ id }, { opId }) => {
      await writable();
      const { writeSeq } = await commit(
        ['exercises', 'programs'],
        async () => {
          const existing = await db.exercises.get(id);
          if (!existing || existing.deletedAt !== undefined) {
            throw notFound('errors.exerciseNotFound');
          }
          const programs = await db.programs.toArray();
          const usedBy = programs.filter(
            (program) => program.deletedAt === undefined && program.steps.some((step) => step.exerciseId === id),
          );
          if (usedBy.length > 0) {
            throw new CommandFailure({
              code: 'invalid',
              messageKey: 'errors.exerciseInUse',
              details: usedBy.map((program) => program.id).join(','),
            });
          }
          await db.exercises.put(deletedRow(existing, clock.now()));
          return null;
        },
        opId,
      );
      return { writeSeq };
    },

    'program.save': async ({ id, program }, { opId }) => {
      await writable();
      const { result, writeSeq } = await commit(
        ['programs', 'exercises'],
        async () => {
          const existing = id === undefined ? undefined : await db.programs.get(id);
          if (id !== undefined && !existing) {
            throw notFound('errors.programNotFound');
          }
          const row = savedProgram(existing, program, { now: clock.now(), newId });
          ProgramSchema.parse(row);
          const exercises = await db.exercises.bulkGet(row.steps.map((step) => step.exerciseId));
          if (exercises.some((exercise) => !exercise || exercise.deletedAt !== undefined)) {
            throw notFound('errors.unknownExercise');
          }
          await db.programs.put(row);
          return row.id;
        },
        opId,
      );
      return { id: result, writeSeq };
    },

    'program.delete': async ({ id }, { opId }) => {
      await writable();
      const { writeSeq } = await commit(
        ['programs', 'settings'],
        async () => {
          const existing = await db.programs.get(id);
          const settings = await db.settings.get(SETTINGS_ROW_ID);
          if (!existing || existing.deletedAt !== undefined || !settings) {
            throw notFound('errors.programNotFound');
          }
          if (settings.programs.activeIds.includes(id)) {
            const next = nextActivePrograms(settings.programs.activeIds, id, false);
            if (!next.ok) {
              throw new CommandFailure({ code: 'invalid', messageKey: `errors.${next.error}` });
            }
            const now = clock.now();
            await db.settings.put({
              ...settings,
              programs: { ...settings.programs, activeIds: next.activeIds, updatedAt: now },
            });
          }
          await db.programs.put(deletedRow(existing, clock.now()));
          return null;
        },
        opId,
      );
      return { writeSeq };
    },

    'program.setActive': async ({ id, active }, { opId }) => {
      await writable();
      const { result, writeSeq } = await commit(
        ['settings', 'programs'],
        async () => {
          const program = await db.programs.get(id);
          const settings = await db.settings.get(SETTINGS_ROW_ID);
          if (!program || program.deletedAt !== undefined || !settings) {
            throw notFound('errors.programNotFound');
          }
          const next = nextActivePrograms(settings.programs.activeIds, id, active);
          if (!next.ok) {
            throw new CommandFailure({ code: 'invalid', messageKey: `errors.${next.error}` });
          }
          await db.settings.put({
            ...settings,
            programs: { ...settings.programs, activeIds: next.activeIds, updatedAt: clock.now() },
          });
          return next.activeIds;
        },
        opId,
      );
      return { activeIds: result, writeSeq };
    },
  };
}
