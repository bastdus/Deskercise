import { describe, expect, it } from 'vitest';
import { localizeTexts, withLocalizedTexts } from './content';

const exercise = {
  name: 'Chair squats',
  instructions: 'Stand up.',
  translations: {
    fr: { name: 'Squats sur chaise', instructions: 'Levez-vous.' },
    pt: { name: 'Agachamentos', instructions: 'Levante-se.' },
    'pt-BR': { name: 'Agachamentos com cadeira' },
  },
};

describe('localizeTexts', () => {
  it('uses the translation, falling back to the main text field by field', () => {
    expect(localizeTexts(exercise, 'fr')).toEqual({
      name: 'Squats sur chaise',
      instructions: 'Levez-vous.',
    });
  });

  it('prefers the exact locale, then the primary language', () => {
    expect(localizeTexts(exercise, 'pt-BR')).toMatchObject({
      name: 'Agachamentos com cadeira',
      instructions: 'Levante-se.',
    });
    expect(localizeTexts(exercise, 'fr-CA').name).toBe('Squats sur chaise');
  });

  it('returns the main texts for other languages and untranslated items', () => {
    expect(localizeTexts(exercise, 'de').name).toBe('Chair squats');
    expect(localizeTexts({ name: 'Full Body' }, 'fr')).toEqual({ name: 'Full Body' });
  });
});

describe('editing localized texts', () => {
  const item: {
    name: string;
    instructions: string;
    translations: Record<string, { name?: string; instructions?: string }>;
  } = {
    name: 'Neck rolls',
    instructions: 'Roll slowly.',
    translations: { fr: { name: 'Rotations du cou' } },
  };

  it('updates the translation of the edited language only', () => {
    const edited = withLocalizedTexts(item, 'fr-FR', { name: 'Rotations de la tête', instructions: 'Doucement.' });
    expect(edited.name).toBe('Neck rolls');
    expect(edited.translations?.fr).toEqual({ name: 'Rotations de la tête', instructions: 'Doucement.' });
    expect(item.translations.fr?.name).toBe('Rotations du cou');
  });

  it('updates the main texts when the language has no translation', () => {
    const edited = withLocalizedTexts(item, 'de', { name: 'Neck circles' });
    expect(edited).toMatchObject({ name: 'Neck circles', instructions: 'Roll slowly.' });
    expect(edited.translations).toEqual(item.translations);
  });

  it('removes an emptied optional text', () => {
    const edited = withLocalizedTexts(item, 'fr', { name: 'Rotations du cou', instructions: '' });
    expect(edited.translations?.fr).toEqual({ name: 'Rotations du cou' });
    expect(edited.instructions).toBe('Roll slowly.');
  });
});
