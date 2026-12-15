import { describe, expect, it } from 'vitest';
import { findUnknownFields } from './unknown-fields';

describe('findUnknownFields', () => {
  it('lists the properties dropped by validation, with their paths', () => {
    const raw = { a: 1, extra: true, nested: { b: 2, image: 'x' }, list: [{ c: 3, d: 4 }] };
    const parsed = { a: 1, nested: { b: 2 }, list: [{ c: 3 }] };
    expect(findUnknownFields(raw, parsed)).toEqual(['extra', 'nested.image', 'list[0].d']);
  });

  it('ignores values transformed by validation and keys added as defaults', () => {
    expect(findUnknownFields({ at: '2026-12-15T00:00:00.000Z' }, { at: 1_797_292_800_000, tags: [] })).toEqual([]);
    expect(findUnknownFields('text', 'text')).toEqual([]);
  });
});
