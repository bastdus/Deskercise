import type { CommandHandlers } from '@/messaging/server';
import type { BackgroundContext } from '../context';
import type { ReminderService } from '../reminders';

type ScheduleCommands = 'schedule.pauseToday' | 'schedule.resume' | 'schedule.discreetFor';

/** Pause and discreet mode. Each change re-arms the next reminder. */
export function scheduleHandlers(
  _context: BackgroundContext,
  reminders: ReminderService,
): Pick<CommandHandlers, ScheduleCommands> {
  return {
    'schedule.pauseToday': () => reminders.pauseToday(),
    'schedule.resume': async () => {
      await reminders.resume();
      return {};
    },
    'schedule.discreetFor': ({ minutes }) => reminders.discreetFor(minutes),
  };
}
