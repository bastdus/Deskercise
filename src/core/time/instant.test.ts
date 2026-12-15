import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { instantToIso, isoToInstant } from './instant';

describe('instant conversions', () => {
  it('converts epoch milliseconds to ISO 8601 UTC and back', () => {
    expect(instantToIso(0)).toBe('1970-01-01T00:00:00.000Z');
    expect(isoToInstant('2026-12-15T16:42:07.000Z')).toBe(Date.UTC(2026, 11, 15, 16, 42, 7));
  });

  it('round-trips any instant', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 8_640_000_000_000_000 }), (instant) => {
        expect(isoToInstant(instantToIso(instant))).toBe(instant);
      }),
    );
  });

  it('rejects strings that are not instants', () => {
    expect(() => isoToInstant('yesterday')).toThrow(RangeError);
  });
});
