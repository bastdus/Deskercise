import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gCounterTotal, mergeGCounters, unionSorted } from './crdt';

const device = fc.constantFrom('a', 'b', 'c', 'd');
const counter = fc.dictionary(device, fc.nat({ max: 10_000 }));

describe('grow-only counters', () => {
  it('merge is commutative, associative and idempotent', () => {
    fc.assert(
      fc.property(counter, counter, counter, (a, b, c) => {
        expect(mergeGCounters(a, b)).toEqual(mergeGCounters(b, a));
        expect(mergeGCounters(mergeGCounters(a, b), c)).toEqual(mergeGCounters(a, mergeGCounters(b, c)));
        expect(mergeGCounters(a, a)).toEqual(mergeGCounters(a));
      }),
    );
  });

  it('never decreases a total', () => {
    fc.assert(
      fc.property(counter, counter, (a, b) => {
        const merged = gCounterTotal(mergeGCounters(a, b));
        expect(merged).toBeGreaterThanOrEqual(gCounterTotal(a));
        expect(merged).toBeGreaterThanOrEqual(gCounterTotal(b));
      }),
    );
  });

  it('unions sets in a stable order', () => {
    expect(unionSorted(['b', 'a'], ['c', 'a'], [])).toEqual(['a', 'b', 'c']);
  });
});
