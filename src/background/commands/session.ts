import { CommandFailure, type CommandHandlers } from '@/messaging/server';
import type { BackgroundContext } from '../context';
import type { ReminderService } from '../reminders';

type SessionCommands =
  'session.start' | 'session.complete' | 'session.abandon' | 'session.skip' | 'session.snooze' | 'dev.remindNow';

/** Breaks: start, finish (logs, XP and the day's progress in one write unit), skip and snooze. */
export function sessionHandlers(
  { clock }: BackgroundContext,
  reminders: ReminderService,
  options: { devCommands: boolean },
): Pick<CommandHandlers, SessionCommands> {
  const finish =
    (type: 'complete' | 'abandon'): CommandHandlers['session.complete'] =>
    ({ id, steps, activeSeconds }) =>
      reminders.finish(
        id,
        { type, at: clock.now(), stepsDone: steps.filter((step) => step.status === 'done').length, activeSeconds },
        steps,
      );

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
