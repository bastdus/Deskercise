/**
 * Instants are stored as epoch milliseconds (compact, fast to index) and written to
 * exchange files as ISO 8601 UTC strings. These two functions are the only conversion
 * points; both are deterministic because the strings always carry a `Z` offset.
 */
export type Instant = number;

export function instantToIso(instant: Instant): string {
  return new Date(instant).toISOString();
}

export function isoToInstant(iso: string): Instant {
  const instant = Date.parse(iso);
  if (Number.isNaN(instant)) {
    throw new RangeError(`Invalid ISO 8601 instant: ${iso}`);
  }
  return instant;
}
