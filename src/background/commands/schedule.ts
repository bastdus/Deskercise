import type { CommandHandlers } from '@/messaging/server';
import type { BackgroundContext } from '../context';
import type { ReminderService } from '../reminders';

type ScheduleCommands = 'schedule.startDay' | 'schedule.pauseToday' | 'schedule.resume';

/** Starting the day and pausing reminders for today. Each change re-arms the next reminder. */
export function scheduleHandlers(
  _context: BackgroundContext,
  reminders: ReminderService,
): Pick<CommandHandlers, ScheduleCommands> {
  return {
    'schedule.startDay': () => reminders.startDay(),
    'schedule.pauseToday': () => reminders.pauseToday(),
    'schedule.resume': async () => {
      await reminders.resume();
      return {};
    },
  };
}
