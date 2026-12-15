import { describe, expect, it } from 'vitest';
import { localizeTexts } from './content';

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
