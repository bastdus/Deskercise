import { z } from '@/core/schemas/zod';
import {
  COMMAND_PAYLOADS,
  type CommandError,
  type CommandName,
  type CommandRequest,
  CommandRequestSchema,
  type CommandResponse,
  type CommandResults,
} from './contract';

export interface CommandContext {
  opId: string;
}

export type CommandHandlers = {
  [C in CommandName]: (
    payload: z.output<(typeof COMMAND_PAYLOADS)[C]>,
    context: CommandContext,
  ) => Promise<CommandResults[C]>;
};

/** An error a handler throws on purpose, with a code and a translated message key. */
export class CommandFailure extends Error {
  override readonly name = 'CommandFailure';
  constructor(readonly error: CommandError) {
    super(error.messageKey);
  }
}

export function isCommandRequest(message: unknown): boolean {
  return (
    typeof message === 'object' && message !== null && (message as { kind?: unknown }).kind === 'deskercise/command'
  );
}

/**
 * Validate a request and run its handler. Never throws: every failure becomes an error response,
 * and unexpected errors only report their name (no personal data in messages).
 */
export async function dispatchCommand(
  handlers: CommandHandlers,
  message: unknown,
): Promise<CommandResponse<CommandName>> {
  const request = CommandRequestSchema.safeParse(message);
  if (!request.success) {
    return { ok: false, error: { code: 'invalid', messageKey: 'errors.invalidRequest' } };
  }
  return runCommand(handlers, request.data);
}

async function runCommand(handlers: CommandHandlers, request: CommandRequest): Promise<CommandResponse<CommandName>> {
  const { cmd, opId } = request;
  const payload = COMMAND_PAYLOADS[cmd].safeParse(request.payload);
  if (!payload.success) {
    return {
      ok: false,
      error: { code: 'invalid', messageKey: 'errors.invalidRequest', details: z.prettifyError(payload.error) },
    };
  }
  try {
    const handler = handlers[cmd] as (payload: unknown, context: CommandContext) => Promise<unknown>;
    const result = await handler(payload.data, { opId });
    return { ok: true, result } as CommandResponse<CommandName>;
  } catch (error) {
    if (error instanceof CommandFailure) {
      return { ok: false, error: error.error };
    }
    if (error instanceof z.ZodError) {
      return {
        ok: false,
        error: { code: 'invalid', messageKey: 'errors.invalidRequest', details: z.prettifyError(error) },
      };
    }
    const name = error instanceof Error ? error.name : 'UnknownError';
    return { ok: false, error: { code: 'internal', messageKey: 'errors.internal', details: name } };
  }
}
