import { describe, expect, it } from 'vitest';
import { createManualClock, systemClock } from './clock';

describe('createManualClock', () => {
  it('starts at the given instant and time zone', () => {
    const clock = createManualClock(1_765_800_000_000, 'Europe/Paris');
    expect(clock.now()).toBe(1_765_800_000_000);
    expect(clock.timeZone()).toBe('Europe/Paris');
  });

  it('defaults to UTC', () => {
    expect(createManualClock(0).timeZone()).toBe('UTC');
  });

  it('can be set and advanced', () => {
    const clock = createManualClock(1_000);
    clock.advance(500);
    expect(clock.now()).toBe(1_500);
    clock.set(42);
    expect(clock.now()).toBe(42);
  });

  it('can change time zone', () => {
    const clock = createManualClock(0);
    clock.setTimeZone('America/New_York');
    expect(clock.timeZone()).toBe('America/New_York');
  });

  it('rejects invalid instants', () => {
    expect(() => createManualClock(-1)).toThrow(RangeError);
    expect(() => createManualClock(1.5)).toThrow(RangeError);
    const clock = createManualClock(10);
    expect(() => clock.advance(-11)).toThrow(RangeError);
    expect(() => clock.set(Number.NaN)).toThrow(RangeError);
  });

  it('rejects invalid time zones', () => {
    expect(() => createManualClock(0, 'Mars/Olympus_Mons')).toThrow(RangeError);
    const clock = createManualClock(0);
    expect(() => clock.setTimeZone('Not/AZone')).toThrow(RangeError);
    expect(clock.timeZone()).toBe('UTC');
  });
});

describe('systemClock', () => {
  it('returns the current time and a time zone', () => {
    const before = Date.now();
    const now = systemClock.now();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(systemClock.timeZone()).toMatch(/\w/);
  });
});
