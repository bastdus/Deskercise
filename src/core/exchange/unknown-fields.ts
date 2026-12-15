/**
 * Paths of the properties that validation stripped: present in the raw JSON, absent from the
 * parsed value. Zod objects strip unknown keys; this makes them visible ("2 unknown fields were
 * ignored") and lets the built-in content checker reject typos.
 */
export function findUnknownFields(raw: unknown, parsed: unknown, path = ''): string[] {
  if (Array.isArray(raw) && Array.isArray(parsed)) {
    return raw.flatMap((item, index) => findUnknownFields(item, parsed[index], `${path}[${index}]`));
  }
  if (!isPlainObject(raw) || !isPlainObject(parsed)) {
    return [];
  }
  const unknown: string[] = [];
  for (const key of Object.keys(raw)) {
    const childPath = path ? `${path}.${key}` : key;
    if (Object.hasOwn(parsed, key)) {
      unknown.push(...findUnknownFields(raw[key], parsed[key], childPath));
    } else {
      unknown.push(childPath);
    }
  }
  return unknown;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
