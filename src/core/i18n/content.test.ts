import { describe, expect, it } from 'vitest';
import { localizeTexts, withLocalizedTexts } from './content';

const exercise = {
  name: 'Chair squats',
  instructions: 'Stand up.',
  safetyNote: 'Use a stable chair.',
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
      safetyNote: 'Use a stable chair.',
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
    expect(localizeTexts({ name: 'Full Body', description: 'Eight moves.' }, 'fr')).toEqual({
      name: 'Full Body',
      description: 'Eight moves.',
    });
  });
});

describe('editing localized texts', () => {
  const item: {
    name: string;
    instructions: string;
    safetyNote?: string;
    translations: Record<string, { name?: string; instructions?: string; safetyNote?: string }>;
  } = {
    name: 'Neck rolls',
    instructions: 'Roll slowly.',
    safetyNote: 'Stop if dizzy.',
    translations: { fr: { name: 'Rotations du cou', instructions: 'Tournez lentement.' } },
  };

  it('updates the translation of the edited language only', () => {
    const edited = withLocalizedTexts(item, 'fr-FR', { name: 'Rotations de la tête', instructions: 'Doucement.' });
    expect(edited.name).toBe('Neck rolls');
    expect(edited.translations?.fr).toEqual({ name: 'Rotations de la tête', instructions: 'Doucement.' });
    expect(item.translations.fr?.name).toBe('Rotations du cou');
  });

  it('updates the main texts when the language has no translation', () => {
    const edited = withLocalizedTexts(item, 'de', { name: 'Neck circles', safetyNote: '' });
    expect(edited).toMatchObject({ name: 'Neck circles', instructions: 'Roll slowly.' });
    expect(edited).not.toHaveProperty('safetyNote');
    expect(edited.translations).toEqual(item.translations);
  });

  it('adds a missing optional text to the translation', () => {
    const edited = withLocalizedTexts(item, 'fr', { name: 'Rotations du cou', safetyNote: 'Arrêtez si vertige.' });
    expect(edited.translations?.fr?.safetyNote).toBe('Arrêtez si vertige.');
    expect(edited.safetyNote).toBe('Stop if dizzy.');
  });
});
