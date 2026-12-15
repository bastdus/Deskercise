import { describe, expect, it } from 'vitest';
import { formatWhen, readReminderStatus } from './status';

describe('popup reminder status', () => {
  it('keeps only valid instants', () => {
    expect(readReminderStatus({ v: 1, nextDueAt: 5, pausedUntil: -1, discreetUntil: 'soon' })).toEqual({
      nextDueAt: 5,
    });
    expect(readReminderStatus(undefined)).toEqual({});
  });

  it('adds the weekday only for another day', () => {
    const now = Date.UTC(2026, 11, 15, 9, 0);
    expect(formatWhen('en-GB', Date.UTC(2026, 11, 15, 13, 25), now, 'UTC')).toBe('13:25');
    expect(formatWhen('en-GB', Date.UTC(2026, 11, 16, 9, 45), now, 'UTC')).toBe('Wed 09:45');
  });
});
