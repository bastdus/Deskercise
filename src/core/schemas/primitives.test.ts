import { describe, expect, it } from 'vitest';
import {
  ContentIdSchema,
  HostnameSchema,
  InstantCodec,
  LocaleSchema,
  MeasureSchema,
  setOf,
  TagSchema,
  TimeOfDaySchema,
  TimeZoneSchema,
  UuidSchema,
} from './primitives';
import { z } from './zod';

const valid = (schema: z.ZodType, value: unknown) => schema.safeParse(value).success;

describe('primitives', () => {
  it('validates identifiers and tags', () => {
    expect(valid(UuidSchema, '0199a8e0-0000-7000-8000-000000000022')).toBe(true);
    expect(valid(UuidSchema, 'not-a-uuid')).toBe(false);
    expect(valid(TagSchema, 'upper-body')).toBe(true);
    expect(valid(TagSchema, 'Upper Body')).toBe(false);
    expect(valid(TagSchema, `a${'-b'.repeat(15)}`)).toBe(false);
    expect(valid(ContentIdSchema, 'first-share')).toBe(true);
    expect(valid(ContentIdSchema, '__proto__')).toBe(false);
  });

  it('validates locales, times, time zones and host names', () => {
    expect(['fr', 'pt-BR', 'yue'].every((locale) => valid(LocaleSchema, locale))).toBe(true);
    expect(['FR', 'pt_BR', 'pt-br', '__proto__'].some((locale) => valid(LocaleSchema, locale))).toBe(false);
    expect(valid(TimeOfDaySchema, '09:30')).toBe(true);
    expect(valid(TimeOfDaySchema, '24:00')).toBe(false);
    expect(
      ['UTC', 'Europe/Paris', 'America/Argentina/Buenos_Aires', 'Etc/GMT+5'].every((zone) =>
        valid(TimeZoneSchema, zone),
      ),
    ).toBe(true);
    expect(valid(TimeZoneSchema, '../etc')).toBe(false);
    expect(valid(HostnameSchema, 'mastodon.social')).toBe(true);
    expect(['https://mastodon.social', 'localhost', 'a..b', '-a.org'].some((host) => valid(HostnameSchema, host))).toBe(
      false,
    );
  });

  it('decodes ISO instants and encodes them back', () => {
    expect(InstantCodec.parse('2026-12-15T16:42:07.000Z')).toBe(Date.UTC(2026, 11, 15, 16, 42, 7));
    expect(z.encode(InstantCodec, 0)).toBe('1970-01-01T00:00:00.000Z');
    expect(valid(InstantCodec, '2026-12-15T16:42:07+01:00')).toBe(false);
    expect(valid(InstantCodec, 1_797_352_927_000)).toBe(false);
  });

  it('fills in the default seconds per repetition', () => {
    expect(MeasureSchema.parse({ kind: 'reps', reps: 10 })).toEqual({ kind: 'reps', reps: 10, secondsPerRep: 3 });
    expect(valid(MeasureSchema, { kind: 'duration', seconds: 4 })).toBe(false);
    expect(valid(MeasureSchema, { kind: 'distance', meters: 10 })).toBe(false);
  });

  it('builds set-like lists without duplicates', () => {
    const tags = setOf(TagSchema, 2);
    expect(tags.parse(undefined)).toEqual([]);
    expect(valid(tags, ['a', 'a'])).toBe(false);
    expect(valid(tags, ['a', 'b', 'c'])).toBe(false);
  });
});
