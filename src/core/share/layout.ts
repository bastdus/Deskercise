import type { ShareFormat } from '../schemas/vocabulary';

/** Card themes: Classic for everyone, Sunrise from level 8 (GAMIFICATION §9). */
export const CARD_THEMES = ['classic', 'sunrise'] as const;
export type CardTheme = (typeof CARD_THEMES)[number];
export const THEME_LEVEL: Record<CardTheme, number> = { classic: 1, sunrise: 8 };

export const CARD_SIZES: Record<ShareFormat, { width: number; height: number }> = {
  square: { width: 1080, height: 1080 },
  story: { width: 1080, height: 1920 },
  landscape: { width: 1200, height: 627 },
};

/** Stats that can be toggled on the card, in display order. `breaks` is the ring. */
export const CARD_STATS = ['breaks', 'minutes', 'exercises', 'streak', 'level', 'xp', 'zone'] as const;
export type CardStat = (typeof CARD_STATS)[number];

export type Paint = string | { from: string; to: string };

/** What the canvas renderer draws, in order. Coordinates in card pixels. */
export type DrawOp =
  | { op: 'rect'; x: number; y: number; w: number; h: number; radius: number; fill: Paint }
  | {
      op: 'text';
      x: number;
      y: number;
      text: string;
      size: number;
      /** The renderer shrinks the text down to this size, then cuts it with an ellipsis. */
      minSize: number;
      weight: 400 | 600 | 700 | 800;
      color: string;
      align: 'left' | 'center' | 'right';
      maxWidth: number;
    }
  | {
      op: 'ring';
      cx: number;
      cy: number;
      radius: number;
      width: number;
      progress: number;
      track: string;
      color: string;
    }
  | { op: 'svg'; markup: string; x: number; y: number; size: number }
  | { op: 'dot'; cx: number; cy: number; r: number; fill: string };

/** Text already translated and formatted by the page. */
export interface CardStrings {
  appName: string;
  title: string;
  date: string;
  /** "by Sam", only when the user chose to show their nickname. */
  byline?: string;
  /** The ring's centre ("3/6", or "✓") and its caption. */
  ringValue: string;
  ringCaption: string;
  stats: Partial<Record<Exclude<CardStat, 'breaks'>, { value: string; label: string }>>;
  footer: string;
}

export interface CardInput {
  format: ShareFormat;
  theme: CardTheme;
  /** Enabled stats; a stat without a string is left out. */
  stats: readonly CardStat[];
  /** 0…1 for the ring. */
  progress: number;
  celebrate: boolean;
  /** Mascot SVG markup (core/mascot/svg-tree.ts). */
  mascot?: string;
  /** Seeds the confetti so a card is reproducible. */
  seed: string;
  strings: CardStrings;
}

interface Palette {
  background: Paint;
  text: string;
  muted: string;
  accent: string;
  tile: string;
  track: string;
  ring: string;
  confetti: readonly string[];
}

const PALETTES: Record<CardTheme, Palette> = {
  classic: {
    background: { from: '#f0fdf4', to: '#d1fae5' },
    text: '#14532d',
    muted: '#3f6212',
    accent: '#15803d',
    tile: '#ffffff',
    track: '#bbf7d0',
    ring: '#16a34a',
    confetti: ['#22c55e', '#f59e0b', '#38bdf8', '#f472b6'],
  },
  sunrise: {
    background: { from: '#fff7ed', to: '#fecdd3' },
    text: '#7c2d12',
    muted: '#9a3412',
    accent: '#ea580c',
    tile: '#fffbf5',
    track: '#fed7aa',
    ring: '#f97316',
    confetti: ['#f97316', '#facc15', '#ec4899', '#a855f7'],
  },
};

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where each part goes, per format. */
interface Frame {
  pad: number;
  header: { y: number; size: number };
  title: { y: number; size: number };
  byline: { y: number; size: number };
  ring: { cx: number; cy: number; radius: number; width: number; value: number; caption: number };
  mascot: { x: number; y: number; size: number };
  tiles: Box & { columns: number; value: number; label: number };
  footer: { y: number; size: number; align: 'left' | 'center' };
}

const FRAMES: Record<ShareFormat, Frame> = {
  square: {
    pad: 80,
    header: { y: 120, size: 40 },
    title: { y: 250, size: 88 },
    byline: { y: 312, size: 36 },
    ring: { cx: 280, cy: 530, radius: 150, width: 34, value: 76, caption: 30 },
    mascot: { x: 580, y: 350, size: 360 },
    tiles: { x: 80, y: 750, w: 920, h: 210, columns: 3, value: 50, label: 26 },
    footer: { y: 1020, size: 28, align: 'center' },
  },
  story: {
    pad: 90,
    header: { y: 200, size: 46 },
    title: { y: 370, size: 104 },
    byline: { y: 445, size: 42 },
    ring: { cx: 540, cy: 760, radius: 220, width: 46, value: 110, caption: 40 },
    mascot: { x: 360, y: 1010, size: 360 },
    tiles: { x: 90, y: 1390, w: 900, h: 390, columns: 2, value: 60, label: 32 },
    footer: { y: 1840, size: 34, align: 'center' },
  },
  landscape: {
    pad: 56,
    header: { y: 96, size: 30 },
    title: { y: 180, size: 66 },
    byline: { y: 228, size: 28 },
    ring: { cx: 860, cy: 300, radius: 128, width: 28, value: 62, caption: 24 },
    mascot: { x: 1004, y: 340, size: 160 },
    tiles: { x: 56, y: 290, w: 640, h: 230, columns: 3, value: 40, label: 22 },
    footer: { y: 584, size: 22, align: 'left' },
  },
};

/** A small deterministic generator (mulberry32) seeded from a string. */
function random(seed: string): () => number {
  let state = 0;
  for (const char of seed) {
    state = (Math.imul(state, 31) + char.charCodeAt(0)) >>> 0;
  }
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (value: number) => Math.round(value * 10) / 10;

const inside = (x: number, y: number, box: Box) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

/** Confetti bursting around the goal ring, kept off the text, the tiles and the mascot. */
function confetti(input: CardInput, frame: Frame, palette: Palette, width: number, height: number): DrawOp[] {
  const next = random(input.seed);
  const { ring, pad } = frame;
  const titleWidth = input.format === 'landscape' ? frame.tiles.w : width - pad * 2;
  const textBottom = (input.strings.byline ? frame.byline.y : frame.title.y) + 24;
  const margin = 18;
  const keepOut: Box[] = [
    { x: 0, y: 0, w: width, h: frame.header.y + margin },
    { x: 0, y: 0, w: pad + titleWidth + margin, h: textBottom },
    {
      x: frame.tiles.x - margin,
      y: frame.tiles.y - margin,
      w: frame.tiles.w + margin * 2,
      h: frame.tiles.h + margin * 2,
    },
    { x: frame.mascot.x, y: frame.mascot.y, w: frame.mascot.size, h: frame.mascot.size },
    { x: 0, y: frame.footer.y - frame.footer.size - margin, w: width, h: height },
  ];
  const dots: DrawOp[] = [];
  for (let attempt = 0; attempt < 400 && dots.length < 26; attempt++) {
    const angle = next() * Math.PI * 2;
    const distance = ring.radius + 22 + next() * ring.radius * 0.55;
    const r = round(5 + next() * 9);
    const cx = round(ring.cx + Math.cos(angle) * distance);
    const cy = round(ring.cy + Math.sin(angle) * distance);
    const blocked =
      cx - r < margin ||
      cy - r < margin ||
      cx + r > width - margin ||
      cy + r > height - margin ||
      keepOut.some((box) => inside(cx, cy, { x: box.x - r, y: box.y - r, w: box.w + r * 2, h: box.h + r * 2 }));
    if (!blocked) {
      dots.push({
        op: 'dot',
        cx,
        cy,
        r,
        fill: palette.confetti[dots.length % palette.confetti.length] ?? palette.accent,
      });
    }
  }
  return dots;
}

/** The card as drawing operations: pure, so it is snapshot-tested and drawn the same everywhere. */
export function layoutCard(input: CardInput): DrawOp[] {
  const { width, height } = CARD_SIZES[input.format];
  const frame = FRAMES[input.format];
  const palette = PALETTES[input.theme];
  const inner = width - frame.pad * 2;
  const ops: DrawOp[] = [{ op: 'rect', x: 0, y: 0, w: width, h: height, radius: 0, fill: palette.background }];
  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    weight: 400 | 600 | 700 | 800,
    color: string,
    align: 'left' | 'center' | 'right',
    maxWidth: number,
  ): DrawOp => ({
    op: 'text',
    x,
    y,
    text: value,
    size,
    minSize: Math.round(size * 0.6),
    weight,
    color,
    align,
    maxWidth,
  });

  if (input.celebrate) {
    ops.push(...confetti(input, frame, palette, width, height));
  }

  // Header: the app name, and the date on the right.
  ops.push(
    text(input.strings.appName, frame.pad, frame.header.y, frame.header.size, 700, palette.accent, 'left', inner / 2),
  );
  ops.push(
    text(
      input.strings.date,
      width - frame.pad,
      frame.header.y,
      frame.header.size * 0.8,
      600,
      palette.muted,
      'right',
      inner / 2,
    ),
  );
  const titleWidth = input.format === 'landscape' ? frame.tiles.w : inner;
  ops.push(
    text(input.strings.title, frame.pad, frame.title.y, frame.title.size, 800, palette.text, 'left', titleWidth),
  );
  if (input.strings.byline) {
    ops.push(
      text(input.strings.byline, frame.pad, frame.byline.y, frame.byline.size, 400, palette.muted, 'left', titleWidth),
    );
  }

  if (input.stats.includes('breaks')) {
    const ring = frame.ring;
    ops.push({
      op: 'ring',
      cx: ring.cx,
      cy: ring.cy,
      radius: ring.radius,
      width: ring.width,
      progress: Math.min(1, Math.max(0, input.progress)),
      track: palette.track,
      color: palette.ring,
    });
    const span = (ring.radius - ring.width) * 1.7;
    ops.push(
      text(input.strings.ringValue, ring.cx, ring.cy + ring.value * 0.2, ring.value, 800, palette.text, 'center', span),
    );
    ops.push(
      text(
        input.strings.ringCaption,
        ring.cx,
        ring.cy + ring.value * 0.2 + ring.caption * 1.5,
        ring.caption,
        600,
        palette.muted,
        'center',
        span,
      ),
    );
  }
  if (input.mascot) {
    ops.push({ op: 'svg', markup: input.mascot, ...frame.mascot });
  }

  // Stat tiles, row by row.
  const stats = input.stats.flatMap((key) => {
    if (key === 'breaks') {
      return [];
    }
    const stat = input.strings.stats[key];
    return stat ? [stat] : [];
  });
  if (stats.length > 0) {
    const box = frame.tiles;
    const gap = Math.round(box.w * 0.025);
    const columns = Math.min(box.columns, stats.length);
    const rows = Math.ceil(stats.length / box.columns);
    const maxRows = Math.ceil(6 / box.columns);
    const tileW = (box.w - gap * (columns - 1)) / columns;
    const tileH = (box.h - gap * (maxRows - 1)) / maxRows;
    // Fewer rows sit at the bottom of the area.
    const top = box.y + (maxRows - rows) * (tileH + gap);
    stats.forEach((stat, index) => {
      const x = round(box.x + (index % columns) * (tileW + gap));
      const y = round(top + Math.floor(index / columns) * (tileH + gap));
      const centre = round(x + tileW / 2);
      ops.push({ op: 'rect', x, y, w: round(tileW), h: round(tileH), radius: 24, fill: palette.tile });
      ops.push(
        text(stat.value, centre, round(y + tileH * 0.5), box.value, 800, palette.accent, 'center', round(tileW - 32)),
      );
      ops.push(
        text(
          stat.label,
          centre,
          round(y + tileH * 0.5 + box.label * 1.4),
          box.label,
          600,
          palette.muted,
          'center',
          round(tileW - 32),
        ),
      );
    });
  }

  const footerX = frame.footer.align === 'center' ? width / 2 : frame.pad;
  ops.push(
    text(
      input.strings.footer,
      footerX,
      frame.footer.y,
      frame.footer.size,
      600,
      palette.muted,
      frame.footer.align,
      inner,
    ),
  );
  return ops;
}
