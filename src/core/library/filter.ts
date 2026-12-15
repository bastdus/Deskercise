import { localizeTexts } from '../i18n/content';
import type { Exercise } from '../schemas/library';
import type { BodyZone, Difficulty, Position } from '../schemas/vocabulary';

export interface ExerciseFilters {
  query: string;
  zone: BodyZone | 'all';
  position: Position | 'all';
  difficulty: Difficulty | 'all';
  discreetOnly: boolean;
}

export const NO_FILTERS: ExerciseFilters = {
  query: '',
  zone: 'all',
  position: 'all',
  difficulty: 'all',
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
 * Exercises matching the filters, in the displayed language. A zone matches the main zone or a
 * secondary one; "seated" and "standing" also match exercises doable either way; the search looks
 * at the name and tags.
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
    if (
      filters.zone !== 'all' &&
      exercise.bodyZone !== filters.zone &&
      !exercise.secondaryZones.includes(filters.zone)
    ) {
      return false;
    }
    if (filters.position !== 'all' && exercise.position !== filters.position && exercise.position !== 'either') {
      return false;
    }
    if (filters.difficulty !== 'all' && exercise.difficulty !== filters.difficulty) {
      return false;
    }
    if (filters.discreetOnly && !exercise.discreet) {
      return false;
    }
    if (words.length === 0) {
      return true;
    }
    const haystack = searchKey([localizeTexts(exercise, locale).name, exercise.name, ...exercise.tags].join(' '));
    return words.every((word) => haystack.includes(word));
  });
}
