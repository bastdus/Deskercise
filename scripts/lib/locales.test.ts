import { describe, expect, it } from 'vitest';
import { chromeLocaleDirs, compareLocale, flattenMessages, placeholdersOf, unusedKeys } from './locales';

describe('flattenMessages', () => {
  it('produces dotted keys', () => {
    expect([...flattenMessages({ a: { b: 'x', c: { d: 'y' } }, e: 'z' })]).toEqual([
      ['a.b', 'x'],
      ['a.c.d', 'y'],
      ['e', 'z'],
    ]);
  });
});

describe('unusedKeys', () => {
  it('reports the messages no source mentions, plurals and templates included', () => {
    const english = { a: { used: 'x', gone: 'x' }, zones: { neck: 'x' }, breaks_one: 'x', breaks_other: 'x' };
    const sources = `t('a.used'); t(\`zones.\${zone}\`); t('breaks', { count })`;
    expect(unusedKeys(english, sources)).toEqual(['a.gone']);
  });
});

describe('placeholdersOf', () => {
  it('lists interpolation names, including formatted ones', () => {
    expect(placeholdersOf('Hi {{name}}, {{ count, number }} breaks')).toEqual(['count', 'name']);
    expect(placeholdersOf('No placeholder')).toEqual([]);
  });
});

describe('compareLocale', () => {
  const english = {
    greeting: 'Hello {{name}}',
    nested: { item: 'Item' },
    breaks_one: 'One break',
    breaks_other: '{{count}} breaks',
  };

  it('accepts a complete translation', () => {
    const french = {
      greeting: 'Bonjour {{name}}',
      nested: { item: 'Élément' },
      breaks_one: 'Une pause',
      breaks_other: '{{count}} pauses',
    };
    expect(compareLocale('fr', english, french)).toEqual([]);
  });

  it('reports missing, empty, unknown keys and placeholder mismatches', () => {
    const broken = { greeting: 'Bonjour {{nom}}', nested: { item: '  ' }, extra: 'x' };
    const problems = compareLocale('fr', english, broken).map((problem) => `${problem.key}: ${problem.message}`);
    expect(problems).toEqual([
      'greeting: placeholders differ from English: expected {{name}}, found {{nom}}',
      'nested.item: must be a non-empty string',
      'breaks_one: missing translation',
      'breaks_other: missing translation',
      'extra: unknown key (not in English)',
    ]);
  });

  it('accepts other plural forms for the same key', () => {
    const polishLike = {
      greeting: 'Cześć {{name}}',
      nested: { item: 'Element' },
      breaks_one: 'Jedna przerwa',
      breaks_few: '{{count}} przerwy',
      breaks_many: '{{count}} przerw',
      breaks_other: '{{count}} przerwy',
    };
    expect(compareLocale('pl', english, polishLike)).toEqual([]);
  });
});

describe('chromeLocaleDirs', () => {
  it('maps Portuguese to both store variants', () => {
    expect(chromeLocaleDirs('pt')).toEqual(['pt_BR', 'pt_PT']);
    expect(chromeLocaleDirs('de')).toEqual(['de']);
  });
});
