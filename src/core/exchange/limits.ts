/** Import limits for share files (docs/JSON_FORMAT.md §8). Item counts live in `SHARE_LIMITS`. */
export const SHARE_MAX_BYTES = 1024 * 1024;
export const MAX_JSON_DEPTH = 12;

/**
 * Nesting depth of a JSON value: a scalar is 0, `{}` or `[]` is 1. With a `limit`, counting stops
 * past it (the result is then above the limit but not exact), so huge files are not walked.
 */
export function jsonDepth(value: unknown, limit = Number.POSITIVE_INFINITY): number {
  if (typeof value !== 'object' || value === null) {
    return 0;
  }
  if (limit <= 0) {
    return 1;
  }
  let deepest = 0;
  for (const child of Object.values(value)) {
    deepest = Math.max(deepest, jsonDepth(child, limit - 1));
    if (deepest >= limit) {
      break;
    }
  }
  return deepest + 1;
}
