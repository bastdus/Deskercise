import { describe, expect, it } from 'vitest';
import { parseTags } from './format';

describe('tag input', () => {
  it('turns free text into valid tags', () => {
    expect(parseTags(' Desk stretch, Neck,, neck , Épaules!', 10)).toEqual(['desk-stretch', 'neck', 'epaules']);
    expect(parseTags('a,b,c', 2)).toEqual(['a', 'b']);
    expect(parseTags(`${'x'.repeat(29)} y`, 10)).toEqual(['x'.repeat(29)]);
  });
});
