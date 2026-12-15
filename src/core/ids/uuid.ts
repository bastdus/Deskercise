import type { Clock } from '../time/clock';

export type RandomBytes = (count: number) => Uint8Array;

const MAX_TIMESTAMP = 2 ** 48 - 1;

/**
 * A UUID version 7 (RFC 9562): 48-bit Unix milliseconds, then random bits. Ids generated later
 * sort after earlier ones, which keeps IndexedDB inserts append-only and exports readable.
 * `random` must hold at least 10 bytes.
 */
export function uuidv7(unixMs: number, random: Uint8Array): string {
  if (!Number.isSafeInteger(unixMs) || unixMs < 0 || unixMs > MAX_TIMESTAMP) {
    throw new RangeError(`Invalid UUIDv7 timestamp: ${unixMs}`);
  }
  if (random.length < 10) {
    throw new RangeError('UUIDv7 needs 10 random bytes');
  }
  const bytes = new Uint8Array(16);
  let timestamp = unixMs;
  for (let index = 5; index >= 0; index--) {
    bytes[index] = timestamp % 256;
    timestamp = Math.floor(timestamp / 256);
  }
  bytes.set(random.subarray(0, 10), 6);
  bytes[6] = 0x70 | ((bytes[6] ?? 0) & 0x0f); // version 7
  bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f); // variant 10
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const cryptoRandomBytes: RandomBytes = (count) => crypto.getRandomValues(new Uint8Array(count));

/** Returns a function that creates UUIDv7 ids from the clock and a random source. */
export function createIdGenerator(clock: Clock, random: RandomBytes = cryptoRandomBytes): () => string {
  return () => uuidv7(clock.now(), random(10));
}
