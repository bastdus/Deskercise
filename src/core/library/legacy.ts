/**
 * Exercises and programs saved before D72 had a main zone plus secondary zones, a difficulty, a
 * position, equipment, tags, a safety note, a "per side" flag, and program descriptions. These
 * helpers bring such raw objects to today's shape before validation, so old databases, backups
 * and shared files still load. Anything already in today's shape is returned as is.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Longest duration a measure allows (MEASURE_LIMITS.seconds.max). */
const MAX_SECONDS = 600;

function withoutKeys(value: unknown, keys: readonly string[]): unknown {
  if (!isRecord(value)) {
    return value;
  }
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
}

function withoutInTranslations(translations: unknown, keys: readonly string[]): unknown {
  if (!isRecord(translations)) {
    return translations;
  }
  return Object.fromEntries(Object.entries(translations).map(([locale, texts]) => [locale, withoutKeys(texts, keys)]));
}

export function upgradeLegacyExercise(raw: unknown): unknown {
  if (!isRecord(raw) || 'zones' in raw || typeof raw.bodyZone !== 'string') {
    return raw;
  }
  const { bodyZone, secondaryZones, perSide, difficulty, position, equipment, tags, safetyNote, ...rest } = raw;
  const zones = [...new Set([bodyZone, ...(Array.isArray(secondaryZones) ? secondaryZones : [])])];
  let measure = rest.measure;
  // A timed move done on each side now runs once, for both sides' time.
  if (perSide === true && isRecord(measure) && measure.kind === 'duration' && typeof measure.seconds === 'number') {
    measure = { ...measure, seconds: Math.min(MAX_SECONDS, measure.seconds * 2) };
  }
  const upgraded: Record<string, unknown> = { ...rest, measure, zones };
  if ('translations' in rest) {
    upgraded.translations = withoutInTranslations(rest.translations, ['safetyNote', 'description']);
  }
  return upgraded;
}

export function upgradeLegacyProgram(raw: unknown): unknown {
  if (!isRecord(raw) || !('description' in raw || 'tags' in raw)) {
    return raw;
  }
  const { description, tags, ...rest } = raw;
  return 'translations' in rest
    ? { ...rest, translations: withoutInTranslations(rest.translations, ['description']) }
    : rest;
}

const UPGRADES: Record<string, (raw: unknown) => unknown> = {
  exercise: upgradeLegacyExercise,
  program: upgradeLegacyProgram,
};

/**
 * A copy of `container` whose `exercise`, `exercises`, `program` and `programs` entries are
 * upgraded: the `data` of a share file, the `library` of a backup, the tables of a rescue file.
 */
export function upgradeLegacyLibrary(container: unknown): unknown {
  if (!isRecord(container)) {
    return container;
  }
  const result: Record<string, unknown> = { ...container };
  for (const [kind, upgrade] of Object.entries(UPGRADES)) {
    if (kind in result) {
      result[kind] = upgrade(result[kind]);
    }
    const plural = `${kind}s`;
    const list = result[plural];
    if (Array.isArray(list)) {
      result[plural] = list.map(upgrade);
    }
  }
  return result;
}
