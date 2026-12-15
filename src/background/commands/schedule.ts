import { CommandFailure, type CommandHandlers } from '@/messaging/server';
import type { BackgroundContext } from '../context';
import type { ReminderService } from '../reminders';

type ScheduleCommands =
  'schedule.pauseToday' | 'schedule.resume' | 'schedule.discreetFor' | 'timeOff.add' | 'timeOff.remove';

/** Pause, discreet mode and time off. Each change re-arms the next reminder. */
export function scheduleHandlers(
  { db, clock, newId, commit, writable }: BackgroundContext,
  reminders: ReminderService,
): Pick<CommandHandlers, ScheduleCommands> {
  return {
    'schedule.pauseToday': () => reminders.pauseToday(),
    'schedule.resume': async () => {
      await reminders.resume();
      return {};
    },
    'schedule.discreetFor': ({ minutes }) => reminders.discreetFor(minutes),

    'timeOff.add': async (range, { opId }) => {
      await writable();
      const id = newId();
      const now = clock.now();
      const { writeSeq } = await commit(
        ['timeOff'],
        async () => {
          await db.timeOff.put({ id, ...range, createdAt: now, updatedAt: now });
        },
        opId,
      );
      await reminders.reschedule();
      return { id, writeSeq };
    },

    'timeOff.remove': async ({ id }, { opId }) => {
      await writable();
      const { writeSeq } = await commit(
        ['timeOff'],
        async () => {
          const existing = await db.timeOff.get(id);
          if (!existing || existing.deletedAt !== undefined) {
            throw new CommandFailure({ code: 'invalid', messageKey: 'errors.timeOffNotFound' });
          }
          const now = clock.now();
          await db.timeOff.put({ ...existing, deletedAt: now, updatedAt: Math.max(now, existing.updatedAt + 1) });
        },
        opId,
      );
      await reminders.reschedule();
      return { writeSeq };
    },
  };
}
