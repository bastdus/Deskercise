import { describe, expect, it } from 'vitest';
import { UuidSchema } from '../schemas/primitives';
import { createManualClock } from '../time/clock';
import { createIdGenerator, cryptoRandomBytes, uuidv7 } from './uuid';

const zeros = new Uint8Array(10);
const ones = new Uint8Array(10).fill(0xff);

describe('uuidv7', () => {
  it('encodes the timestamp, the version and the variant', () => {
    expect(uuidv7(0x0199a8e00000, zeros)).toBe('0199a8e0-0000-7000-8000-000000000000');
    expect(uuidv7(0x0199a8e00000, ones)).toBe('0199a8e0-0000-7fff-bfff-ffffffffffff');
  });

  it('produces ids accepted by the schemas', () => {
    expect(UuidSchema.safeParse(uuidv7(Date.UTC(2026, 11, 15), cryptoRandomBytes(10))).success).toBe(true);
  });

  it('sorts by creation time', () => {
    const earlier = uuidv7(1_000, ones);
    const later = uuidv7(1_001, zeros);
    expect(earlier < later).toBe(true);
  });

  it('rejects invalid timestamps and short random input', () => {
    expect(() => uuidv7(-1, zeros)).toThrow(RangeError);
    expect(() => uuidv7(2 ** 48, zeros)).toThrow(RangeError);
    expect(() => uuidv7(1.5, zeros)).toThrow(RangeError);
    expect(() => uuidv7(0, new Uint8Array(9))).toThrow(RangeError);
  });
});

describe('createIdGenerator', () => {
  it('uses the clock and the random source', () => {
    const clock = createManualClock(0x0199a8e00000);
    const nextId = createIdGenerator(clock, () => zeros);
    expect(nextId()).toBe('0199a8e0-0000-7000-8000-000000000000');
    clock.advance(1);
    expect(nextId()).toBe('0199a8e0-0001-7000-8000-000000000000');
  });

  it('defaults to cryptographic randomness', () => {
    const nextId = createIdGenerator(createManualClock(0));
    expect(nextId()).not.toBe(nextId());
  });
});
