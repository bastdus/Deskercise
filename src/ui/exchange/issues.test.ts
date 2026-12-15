import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import { parseShareText } from '@/core/exchange/parse';
import en from '../../../locales/en.json';
import { programFile } from '../../../tests/fixtures/exchange';
import { issueMessage } from './issues';

const i18n = i18next.createInstance();
await i18n.init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
const t = i18n.t;

function issuesOf(file: unknown) {
  const result = parseShareText(typeof file === 'string' ? file : JSON.stringify(file));
  if (result.ok) {
    throw new Error('expected a rejected file');
  }
  return result.issues.map((issue) => issueMessage(t, issue));
}

describe('import issue messages', () => {
  it('explains file-level problems in full sentences', () => {
    expect(issuesOf('not json')).toEqual(['This file is not valid JSON.']);
    expect(issuesOf({ format: 'deskercise', schemaVersion: 99, type: 'program' })).toEqual([
      'This file was made by a newer version of Deskercise (format 99). Update the extension to import it.',
    ]);
  });

  it('names the item and the field, without the editor hints', () => {
    const file = programFile();
    const data = file.data as { exercises: Record<string, unknown>[] };
    const [first] = data.exercises;
    if (!first) {
      throw new Error('fixture');
    }
    first.instructions = 'x '.repeat(600);
    first.secondaryZones = ['neck', 'neck'];
    expect(issuesOf(file)).toEqual([
      'Exercise 1 “Chair squats” › Instructions: is too long (at most 1000 characters)',
      'Exercise 1 “Chair squats” › Other zones worked: contains the same value twice',
    ]);
  });

  it('falls back to a generic message for unknown keys', () => {
    expect(issueMessage(t, { key: 'something.new', field: 'weird.path' })).toBe('weird.path: is not valid');
  });
});
