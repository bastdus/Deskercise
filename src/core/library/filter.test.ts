import { describe, expect, it } from 'vitest';
import type { Exercise } from '../schemas/library';
import { filterExercises, NO_FILTERS, searchKey } from './filter';

function exercise(overrides: Partial<Exercise>): Exercise {
  return {
    id: overrides.name ?? 'x',
    createdAt: 0,
    updatedAt: 0,
    name: 'Exercise',
    instructions: 'Do it.',
    measure: { kind: 'duration', seconds: 30 },
    perSide: false,
    difficulty: 1,
    bodyZone: 'neck',
    secondaryZones: [],
    discreet: false,
    position: 'seated',
    equipment: [],
    tags: [],
    ...overrides,
  };
}

const items = [
  exercise({ name: 'Neck rolls', discreet: true, translations: { fr: { name: 'Rotations du cou' } } }),
  exercise({
    name: 'Wall sit',
    bodyZone: 'legs',
    secondaryZones: ['core'],
    position: 'standing',
    difficulty: 3,
    tags: ['strength'],
  }),
  exercise({ name: 'Shoulder shrugs', bodyZone: 'shoulders', position: 'either', difficulty: 2 }),
  exercise({ name: 'Gone', deletedAt: 5 }),
];
const names = (list: Exercise[]) => list.map((item) => item.name);

describe('exercise filters', () => {
  it('hides deleted exercises', () => {
    expect(names(filterExercises(items, NO_FILTERS, 'en'))).toEqual(['Neck rolls', 'Wall sit', 'Shoulder shrugs']);
  });

  it('matches secondary zones and "either" positions', () => {
    expect(names(filterExercises(items, { ...NO_FILTERS, zone: 'core' }, 'en'))).toEqual(['Wall sit']);
    expect(names(filterExercises(items, { ...NO_FILTERS, position: 'standing' }, 'en'))).toEqual([
      'Wall sit',
      'Shoulder shrugs',
    ]);
  });

  it('filters by difficulty and discretion', () => {
    expect(names(filterExercises(items, { ...NO_FILTERS, difficulty: 2 }, 'en'))).toEqual(['Shoulder shrugs']);
    expect(names(filterExercises(items, { ...NO_FILTERS, discreetOnly: true }, 'en'))).toEqual(['Neck rolls']);
  });

  it('searches the displayed name, the main name and tags, ignoring accents and case', () => {
    expect(names(filterExercises(items, { ...NO_FILTERS, query: 'COU rot' }, 'fr'))).toEqual(['Neck rolls']);
    expect(names(filterExercises(items, { ...NO_FILTERS, query: 'strength' }, 'fr'))).toEqual(['Wall sit']);
    expect(searchKey('Étirement Été')).toBe('etirement ete');
  });
});
