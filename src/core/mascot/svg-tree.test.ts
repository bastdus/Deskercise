import { describe, expect, it } from 'vitest';
import { MASCOT_STAGES } from '../gamification/mascot';
import { mascotTree, svgString } from './svg-tree';

describe('mascot tree', () => {
  it('grows leaves and flowers with the stage', () => {
    const count = (stage: (typeof MASCOT_STAGES)[number], tag: string) =>
      mascotTree(stage, 'calm').children?.[0]?.children?.filter((node) => node.tag === tag).length;
    expect(MASCOT_STAGES.map((stage) => count(stage, 'ellipse'))).toEqual([1, 2, 4, 6, 7, 7, 9]);
    expect(count('grand', 'circle')).toBe(5);
  });

  it('serialises to standalone SVG markup, escaped', () => {
    const markup = svgString(mascotTree('sprout', 'sleepy'), 128);
    expect(
      markup.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128">'),
    ).toBe(true);
    expect(markup).toContain('>z z</text>');
    expect(svgString({ tag: 'text', attrs: { x: '"<' }, text: 'a&b' })).toBe('<text x="&quot;&lt;">a&amp;b</text>');
  });

  it('is stable', () => {
    expect(svgString(mascotTree('blooming', 'radiant'))).toMatchSnapshot();
  });
});
