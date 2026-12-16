import { describe, expect, it } from 'vitest';
import { MASCOT_STAGES } from '../gamification/mascot';
import { mascotTree } from './svg-tree';

describe('mascot tree', () => {
  it('grows leaves and flowers with the stage', () => {
    const count = (stage: (typeof MASCOT_STAGES)[number], tag: string) =>
      mascotTree(stage, 'calm').children?.[0]?.children?.filter((node) => node.tag === tag).length;
    expect(MASCOT_STAGES.map((stage) => count(stage, 'ellipse'))).toEqual([1, 2, 4, 6, 7, 7, 9]);
    expect(count('grand', 'circle')).toBe(5);
  });
});
