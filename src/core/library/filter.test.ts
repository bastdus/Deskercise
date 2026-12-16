import { describe, expect, it } from 'vitest';
import type { Exercise } from '../schemas/library';
import { compareNames, filterExercises, NO_FILTERS, searchKey } from './filter';

function exercise(overrides: Partial<Exercise>): Exercise {
  return {
    id: overrides.name ?? 'x',
    createdAt: 0,
    updatedAt: 0,
    name: 'Exercise',
    instructions: 'Do it.',
    measure: { kind: 'duration', seconds: 30 },
    zones: ['neck'],
    discreet: false,
    ...overrides,
  };
}

const items = [
  exercise({ name: 'Neck rolls', discreet: true, translations: { fr: { name: 'Rotations du cou' } } }),
  exercise({ name: 'Wall sit', zones: ['legs', 'core'] }),
  exercise({ name: 'Shoulder shrugs', zones: ['shoulders'] }),
  exercise({ name: 'Gone', deletedAt: 5 }),
];
const names = (list: Exercise[]) => list.map((item) => item.name);

describe('exercise filters', () => {
  it('hides deleted exercises', () => {
    expect(names(filterExercises(items, NO_FILTERS, 'en'))).toEqual(['Neck rolls', 'Wall sit', 'Shoulder shrugs']);
  });

  it('matches any of the zones', () => {
    expect(names(filterExercises(items, { ...NO_FILTERS, zone: 'core' }, 'en'))).toEqual(['Wall sit']);
    expect(names(filterExercises(items, { ...NO_FILTERS, zone: 'legs' }, 'en'))).toEqual(['Wall sit']);
  });

  it('filters by discretion', () => {
    expect(names(filterExercises(items, { ...NO_FILTERS, discreetOnly: true }, 'en'))).toEqual(['Neck rolls']);
  });

  it('searches the displayed name and the main name, ignoring accents and case', () => {
    expect(names(filterExercises(items, { ...NO_FILTERS, query: 'COU rot' }, 'fr'))).toEqual(['Neck rolls']);
    expect(names(filterExercises(items, { ...NO_FILTERS, query: 'wall' }, 'fr'))).toEqual(['Wall sit']);
    expect(searchKey('Étirement Été')).toBe('etirement ete');
  });
});

describe('name order', () => {
  it('ignores a leading emoji', () => {
    expect(['🦵 Lower Body', '⚡ Full Body', 'Arms'].sort((a, b) => compareNames(a, b, 'en'))).toEqual([
      'Arms',
      '⚡ Full Body',
      '🦵 Lower Body',
    ]);
  });
});
