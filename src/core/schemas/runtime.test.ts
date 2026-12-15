import { describe, expect, it } from 'vitest';
import { EMPTY_RUNTIME, parseRuntimeState } from './runtime';

describe('runtime state', () => {
  it('keeps valid state and starts over on anything else', () => {
    expect(parseRuntimeState({ v: 1, pausedUntil: 5, extra: true })).toEqual({ v: 1, pausedUntil: 5 });
    expect(parseRuntimeState(undefined)).toEqual(EMPTY_RUNTIME);
    expect(parseRuntimeState({ v: 2 })).toEqual(EMPTY_RUNTIME);
    expect(parseRuntimeState({ v: 1, pendingSessionId: 'nope' })).toEqual(EMPTY_RUNTIME);
  });
});
