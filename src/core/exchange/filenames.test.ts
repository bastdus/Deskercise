import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { shareFileName, slugify } from './filenames';

describe('slugify', () => {
  it('makes ASCII kebab-case slugs', () => {
    expect(slugify('Leg Burner')).toBe('leg-burner');
    expect(slugify('Étirement de l’épaule — bras croisé!')).toBe('etirement-de-lepaule-bras-croise');
    expect(slugify('Stretch & Posture')).toBe('stretch-posture');
    expect(slugify('20-20-20 eye break')).toBe('20-20-20-eye-break');
    expect(slugify('Fußkreisen, Œuvre')).toBe('fusskreisen-oeuvre');
  });

  it('cuts long names at a word boundary', () => {
    expect(slugify('A very long program name that keeps going and going')).toBe('a-very-long-program-name-that-keeps');
    expect(slugify('x'.repeat(50))).toBe('x'.repeat(40));
  });

  it('returns an empty string when nothing usable is left', () => {
    expect(slugify('🙂🙂')).toBe('');
  });

  it('always returns a short, safe slug', () => {
    fc.assert(
      fc.property(fc.string(), (name) => {
        const slug = slugify(name);
        expect(slug.length).toBeLessThanOrEqual(40);
        expect(slug).toMatch(/^([a-z0-9]+(-[a-z0-9]+)*)?$/);
      }),
    );
  });
});

describe('shareFileName', () => {
  it('names share files after the type and the name', () => {
    expect(shareFileName('program', 'Leg Burner')).toBe('deskercise-program-leg-burner.json');
    expect(shareFileName('exercise', '???')).toBe('deskercise-exercise.json');
  });
});
