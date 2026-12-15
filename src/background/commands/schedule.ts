import { toRanges } from '@/core/gamification/days';
import { addDays, localDateOf } from '@/core/time/local-date';
import { CommandFailure, type CommandHandlers } from '@/messaging/server';
import type { BackgroundContext } from '../context';
import { PROGRESS_TABLES } from '../progress';
import type { ReminderService } from '../reminders';

type ScheduleCommands =
  | 'schedule.pauseToday'
  | 'schedule.resume'
  | 'schedule.discreetFor'
  | 'timeOff.add'
  | 'timeOff.remove'
  | 'streak.markAway';

/** Pause, discreet mode and time off. Each change re-arms the next reminder; time off mends the streak. */
export function scheduleHandlers(
  { db, clock, newId, commit, writable, rules }: BackgroundContext,
  reminders: ReminderService,
): Pick<CommandHandlers, ScheduleCommands> {
  const today = () => localDateOf(clock.now(), clock.timeZone());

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
        PROGRESS_TABLES,
        async () => {
          await db.timeOff.put({ id, ...range, createdAt: now, updatedAt: now });
          await reminders.progress.refold(today());
        },
        opId,
      );
      await reminders.reschedule();
      return { id, writeSeq };
    },

    'timeOff.remove': async ({ id }, { opId }) => {
      await writable();
      const { writeSeq } = await commit(
        PROGRESS_TABLES,
        async () => {
          const existing = await db.timeOff.get(id);
          if (!existing || existing.deletedAt !== undefined) {
            throw new CommandFailure({ code: 'invalid', messageKey: 'errors.timeOffNotFound' });
          }
          const now = clock.now();
          await db.timeOff.put({ ...existing, deletedAt: now, updatedAt: Math.max(now, existing.updatedAt + 1) });
          await reminders.progress.refold(today());
        },
        opId,
      );
      await reminders.reschedule();
      return { writeSeq };
    },

    'streak.markAway': async ({ dates }, { opId }) => {
      await writable();
      const current = today();
      const earliest = addDays(current, -rules.gamification.streak.retroTimeOffDays);
      if (dates.some((date) => date < earliest || date >= current)) {
        throw new CommandFailure({ code: 'invalid', messageKey: 'errors.awayDatesOutOfRange' });
      }
      const now = clock.now();
      const { writeSeq } = await commit(
        PROGRESS_TABLES,
        async () => {
          for (const range of toRanges(dates)) {
            await db.timeOff.put({ id: newId(), ...range, kind: 'rest', createdAt: now, updatedAt: now });
          }
          await reminders.progress.refold(current);
        },
        opId,
      );
      await reminders.reschedule();
      return { writeSeq };
    },
  };
}
