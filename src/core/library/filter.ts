import { localizeTexts } from '../i18n/content';
import type { Exercise } from '../schemas/library';
import type { BodyZone } from '../schemas/vocabulary';

export interface ExerciseFilters {
  query: string;
  zone: BodyZone | 'all';
  discreetOnly: boolean;
}

export const NO_FILTERS: ExerciseFilters = {
  query: '',
  zone: 'all',
  discreetOnly: false,
};

/** Lowercase, without accents: "Étirement" matches "etir". */
export function searchKey(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase();
}

/**
 * Exercises matching the filters, in the displayed language: any of their zones, and the words
 * of the search in their name.
 */
export function filterExercises<T extends Exercise>(
  exercises: readonly T[],
  filters: ExerciseFilters,
  locale: string,
): T[] {
  const words = searchKey(filters.query).split(/\s+/).filter(Boolean);
  return exercises.filter((exercise) => {
    if (exercise.deletedAt !== undefined) {
      return false;
    }
    if (filters.zone !== 'all' && !exercise.zones.includes(filters.zone)) {
      return false;
    }
    if (filters.discreetOnly && !exercise.discreet) {
      return false;
    }
    if (words.length === 0) {
      return true;
    }
    const haystack = searchKey([localizeTexts(exercise, locale).name, exercise.name].join(' '));
    return words.every((word) => haystack.includes(word));
  });
}

/** Compare names for display, ignoring a leading emoji or symbol ("🏋 Full Body" sorts as "Full Body"). */
export function compareNames(a: string, b: string, locale?: string): number {
  const key = (name: string) => name.replace(/^[^\p{L}\p{N}]+/u, '');
  return key(a).localeCompare(key(b), locale);
}
