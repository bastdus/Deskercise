import type { Translation } from '../schemas/library';

interface Translatable {
  name: string;
  instructions?: string;
  description?: string;
  safetyNote?: string;
  translations?: Record<string, Translation>;
}

export type LocalizedTexts<T extends Translatable> = Pick<T, Extract<keyof T, keyof Translation>>;

/**
 * The texts of an exercise or a program in the requested language: the exact locale (`pt-BR`),
 * then its primary language (`pt`), field by field, falling back to the main texts.
 */
export function localizeTexts<T extends Translatable>(item: T, locale: string): LocalizedTexts<T> {
  const primary = locale.split('-')[0] ?? locale;
  const exact = item.translations?.[locale];
  const base = primary === locale ? undefined : item.translations?.[primary];
  const pick = <K extends keyof Translation>(key: K) => exact?.[key] ?? base?.[key] ?? item[key];
  const texts: Partial<Translation> = { name: pick('name') };
  for (const key of ['instructions', 'description', 'safetyNote'] as const) {
    const value = pick(key);
    if (value !== undefined) {
      texts[key] = value;
    }
  }
  return texts as LocalizedTexts<T>;
}

export type EditableTexts = Partial<Translation> & { name: string };

/**
 * Write texts edited in `locale` back into an item. If the item has a translation for that locale
 * (exact, then primary language), the translation is updated; otherwise the main texts are. Other
 * languages are left untouched. An empty optional text is removed; texts not given are kept.
 */
export function withLocalizedTexts<T extends Translatable>(item: T, locale: string, texts: EditableTexts): T {
  const primary = locale.split('-')[0] ?? locale;
  const slot = item.translations?.[locale] ? locale : item.translations?.[primary] ? primary : undefined;
  const target: Record<string, unknown> = slot
    ? { ...item.translations?.[slot] }
    : { ...(item as Record<string, unknown>) };
  for (const key of ['name', 'instructions', 'description', 'safetyNote'] as const) {
    if (!(key in texts) && key !== 'name') {
      continue;
    }
    const value = texts[key];
    if (value === undefined || value === '') {
      delete target[key];
    } else {
      target[key] = value;
    }
  }
  if (!slot) {
    return target as T;
  }
  return { ...item, translations: { ...item.translations, [slot]: target as Translation } };
}
