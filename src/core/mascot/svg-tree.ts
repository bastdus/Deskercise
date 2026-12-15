import type { MascotMood, MascotStage } from '../gamification/mascot';

/** A tiny SVG element tree: rendered by React in pages, serialised to a string for share cards. */
export interface SvgNode {
  tag: 'svg' | 'g' | 'path' | 'ellipse' | 'circle' | 'rect' | 'text';
  attrs: Record<string, string | number>;
  children?: SvgNode[];
  text?: string;
}

const COLORS = {
  stem: '#15803d',
  leaf: '#22c55e',
  bush: '#16a34a',
  seed: '#b45309',
  pot: '#c2410c',
  rim: '#9a3412',
  face: '#431407',
  petal: '#f472b6',
  heart: '#fde047',
  sparkle: '#fbbf24',
  sleep: '#64748b',
};

const SHAPES: Record<MascotStage, { stem: number; leaves: number; flowers: number; bush: boolean }> = {
  seed: { stem: 0, leaves: 0, flowers: 0, bush: false },
  sprout: { stem: 8, leaves: 2, flowers: 0, bush: false },
  seedling: { stem: 14, leaves: 4, flowers: 0, bush: false },
  young: { stem: 20, leaves: 6, flowers: 0, bush: false },
  bushy: { stem: 18, leaves: 6, flowers: 0, bush: true },
  blooming: { stem: 20, leaves: 6, flowers: 3, bush: true },
  grand: { stem: 22, leaves: 8, flowers: 5, bush: true },
};

const SOIL_Y = 40;
const round = (value: number) => Math.round(value * 100) / 100;

/** The plant part (it sways in pages). */
function plant(stage: MascotStage, mood: MascotMood): SvgNode[] {
  const shape = SHAPES[stage];
  const nodes: SvgNode[] = [];
  const stemTop = SOIL_Y - shape.stem;
  // Leaves point up when radiant, relax when sleepy.
  const tilt = mood === 'radiant' ? 25 : mood === 'sleepy' ? 65 : 45;
  if (shape.stem > 0) {
    nodes.push({
      tag: 'path',
      attrs: {
        d: `M32 ${SOIL_Y} Q ${shape.stem > 12 ? 30 : 32} ${SOIL_Y - shape.stem / 2} 32 ${stemTop}`,
        fill: 'none',
        stroke: COLORS.stem,
        'stroke-width': 2,
        'stroke-linecap': 'round',
      },
    });
  }
  if (shape.bush) {
    nodes.push({ tag: 'ellipse', attrs: { cx: 32, cy: stemTop + 2, rx: 13, ry: 9, fill: COLORS.bush } });
  }
  for (let index = 0; index < shape.leaves; index++) {
    const y = round(SOIL_Y - 4 - (index * (shape.stem - 4)) / Math.max(1, shape.leaves - 1));
    const side = index % 2 === 0 ? -1 : 1;
    const size = round(5 + (shape.leaves - index) * 0.4);
    nodes.push({
      tag: 'ellipse',
      attrs: {
        cx: round(32 + side * size * 0.8),
        cy: y,
        rx: size,
        ry: round(size * 0.45),
        transform: `rotate(${side * -tilt} 32 ${y})`,
        fill: COLORS.leaf,
      },
    });
  }
  if (stage === 'seed') {
    nodes.push({ tag: 'ellipse', attrs: { cx: 32, cy: SOIL_Y - 4, rx: 3.2, ry: 2.2, fill: COLORS.seed } });
    nodes.push({
      tag: 'path',
      attrs: {
        d: `M32 ${SOIL_Y - 6} q1.5 -3 4 -3`,
        fill: 'none',
        stroke: COLORS.leaf,
        'stroke-width': 1.5,
        'stroke-linecap': 'round',
      },
    });
  }
  for (let index = 0; index < shape.flowers; index++) {
    const angle = (index / shape.flowers) * Math.PI * 2;
    nodes.push({
      tag: 'circle',
      attrs: {
        cx: round(32 + Math.cos(angle) * 9),
        cy: round(stemTop + 2 + Math.sin(angle) * 5),
        r: 2.4,
        fill: COLORS.petal,
        stroke: COLORS.heart,
        'stroke-width': 1,
      },
    });
  }
  return nodes;
}

/** The pot with its face, and the mood's extras (sparkles, "z z"). */
function pot(mood: MascotMood): SvgNode[] {
  const line = { fill: 'none', stroke: COLORS.face, 'stroke-width': 1.3, 'stroke-linecap': 'round' };
  const nodes: SvgNode[] = [
    { tag: 'path', attrs: { d: 'M17 40 H47 L43 60 H21 Z', fill: COLORS.pot } },
    { tag: 'rect', attrs: { x: 15, y: 38, width: 34, height: 5, rx: 1.5, fill: COLORS.rim } },
  ];
  if (mood === 'sleepy') {
    nodes.push({ tag: 'path', attrs: { d: 'M24.5 49 q2 1.6 4 0', ...line } });
    nodes.push({ tag: 'path', attrs: { d: 'M35.5 49 q2 1.6 4 0', ...line } });
  } else {
    nodes.push({ tag: 'circle', attrs: { cx: 26.5, cy: 49, r: 1.6, fill: COLORS.face } });
    nodes.push({ tag: 'circle', attrs: { cx: 37.5, cy: 49, r: 1.6, fill: COLORS.face } });
  }
  const mouth = mood === 'radiant' ? 'M27 53 q5 4.5 10 0' : mood === 'sleepy' ? 'M30 54 h4' : 'M28 53.5 q4 3 8 0';
  nodes.push({ tag: 'path', attrs: { d: mouth, ...line } });
  if (mood === 'sleepy') {
    nodes.push({
      tag: 'text',
      attrs: { x: 48, y: 30, fill: COLORS.sleep, 'font-size': 7, 'font-weight': 600, 'font-family': 'sans-serif' },
      text: 'z z',
    });
  }
  if (mood === 'radiant') {
    nodes.push({
      tag: 'path',
      attrs: { d: 'M12 22 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2 z', fill: COLORS.sparkle },
    });
    nodes.push({
      tag: 'path',
      attrs: { d: 'M52 14 l1 2.2 2.2 1 -2.2 1 -1 2.2 -1 -2.2 -2.2 -1 2.2 -1 z', fill: COLORS.sparkle },
    });
  }
  return nodes;
}

/** Sprout, the desk plant, in a 64 × 64 box: the plant group first (index 0), then the pot. */
export function mascotTree(stage: MascotStage, mood: MascotMood): SvgNode {
  return {
    tag: 'svg',
    attrs: { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 64 64' },
    children: [{ tag: 'g', attrs: { 'data-part': 'plant' }, children: plant(stage, mood) }, ...pot(mood)],
  };
}

const escapeXml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The tree as SVG markup (share cards draw it as an image). */
export function svgString(node: SvgNode, size?: number): string {
  const attrs = { ...node.attrs, ...(node.tag === 'svg' && size ? { width: size, height: size } : {}) };
  const attributes = Object.entries(attrs)
    .map(([key, value]) => ` ${key}="${escapeXml(String(value))}"`)
    .join('');
  const inner =
    (node.children ?? []).map((child) => svgString(child)).join('') + (node.text ? escapeXml(node.text) : '');
  return `<${node.tag}${attributes}>${inner}</${node.tag}>`;
}
