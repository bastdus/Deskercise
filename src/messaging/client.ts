import { browser } from 'wxt/browser';
import type {
  CommandError,
  CommandName,
  CommandPayload,
  CommandRequest,
  CommandResponse,
  CommandResults,
} from './contract';

/** A command the background refused or could not run. */
export class CommandRejectedError extends Error {
  override readonly name = 'CommandRejectedError';
  constructor(readonly error: CommandError) {
    super(error.details ? `${error.messageKey}: ${error.details}` : error.messageKey);
  }
}

/**
 * Send a command to the background and wait for its result. Each call has its own `opId`, so a
 * message delivered twice is applied once.
 */
export async function sendCommand<C extends CommandName>(
  cmd: C,
  payload: CommandPayload<C>,
): Promise<CommandResults[C]> {
  const request: CommandRequest = { kind: 'deskercise/command', cmd, opId: crypto.randomUUID(), payload };
  let response: CommandResponse<C> | undefined;
  try {
    response = (await browser.runtime.sendMessage(request)) as CommandResponse<C> | undefined;
  } catch (error) {
    throw new CommandRejectedError({
      code: 'unavailable',
      messageKey: 'errors.backgroundUnavailable',
      details: error instanceof Error ? error.name : undefined,
    });
  }
  if (!response) {
    throw new CommandRejectedError({ code: 'unavailable', messageKey: 'errors.backgroundUnavailable' });
  }
  if (!response.ok) {
    throw new CommandRejectedError(response.error);
  }
  return response.result;
}
