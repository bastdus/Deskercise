import type { ExerciseLog } from '@/core/schemas/history';
import { CommandFailure, type CommandHandlers } from '@/messaging/server';
import type { BackgroundContext } from '../context';
import type { ReminderService } from '../reminders';

type SessionCommands =
  'session.start' | 'session.complete' | 'session.abandon' | 'session.skip' | 'session.snooze' | 'dev.remindNow';

/** Breaks: start, finish (with one log per exercise shown), skip and snooze. */
export function sessionHandlers(
  { db, clock }: BackgroundContext,
  reminders: ReminderService,
  options: { devCommands: boolean },
): Pick<CommandHandlers, SessionCommands> {
  const finish =
    (type: 'complete' | 'abandon'): CommandHandlers['session.complete'] =>
    async ({ id, steps, activeSeconds }) => {
      const stepsDone = steps.filter((step) => step.status === 'done').length;
      const session = await reminders.finish(id, { type, at: clock.now(), stepsDone, activeSeconds }, async (ended) => {
        // Snapshots of zone, tags and discretion keep stats right after later edits.
        const exercises = await db.exercises.bulkGet(steps.map((step) => step.exerciseId));
        const logs: ExerciseLog[] = steps.flatMap((step, position) => {
          const exercise = exercises[position];
          return exercise
            ? [
                {
                  id: `${ended.id}:${step.index}`,
                  sessionId: ended.id,
                  deviceId: ended.deviceId,
                  localDate: ended.localDate,
                  exerciseId: step.exerciseId,
                  index: step.index,
                  status: step.status,
                  measure: step.measure,
                  activeSeconds: step.activeSeconds,
                  // XP comes with the gamification loop (increment 6).
                  xp: 0,
                  zone: exercise.bodyZone,
                  tags: exercise.tags,
                  discreet: exercise.discreet,
                },
              ]
            : [];
        });
        await db.exerciseLogs.bulkPut(logs);
      });
      return { session };
    };

  return {
    'session.start': async ({ id }) => reminders.start(id),
    'session.complete': finish('complete'),
    'session.abandon': finish('abandon'),
    'session.skip': async ({ id }) => {
      await reminders.skip(id);
      return {};
    },
    'session.snooze': async ({ id }) => reminders.snooze(id),
    'dev.remindNow': async () => {
      if (!options.devCommands) {
        throw new CommandFailure({ code: 'invalid', messageKey: 'errors.invalidRequest' });
      }
      await reminders.remindNow();
      return {};
    },
  };
}
