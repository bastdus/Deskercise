import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommandRejectedError, sendCommand } from '@/messaging/client';
import type { CommandName, CommandPayload, CommandResults } from '@/messaging/contract';

/**
 * Send commands from a component, with a pending flag and a translated error message. A failed
 * command resolves to undefined; the error stays until the next command or `clearError`.
 */
export function useCommand() {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const run = useCallback(
    async <C extends CommandName>(cmd: C, payload: CommandPayload<C>): Promise<CommandResults[C] | undefined> => {
      setPending(true);
      setError(undefined);
      try {
        return await sendCommand(cmd, payload);
      } catch (failure) {
        const key = failure instanceof CommandRejectedError ? failure.error.messageKey : 'errors.internal';
        setError(t(key, { defaultValue: t('errors.internal') }));
        return undefined;
      } finally {
        setPending(false);
      }
    },
    [t],
  );

  return { run, pending, error, clearError: useCallback(() => setError(undefined), []) };
}
