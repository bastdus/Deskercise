import { describe, expect, it } from 'vitest';
import { SHARE_FORMATS } from '../schemas/vocabulary';
import { CARD_SIZES, type CardInput, type DrawOp, layoutCard } from './layout';

const strings: CardInput['strings'] = {
  appName: 'Deskercise',
  title: "Today's wins",
  date: 'Tuesday, December 15',
  byline: 'by Sam',
  ringValue: '4/6',
  ringCaption: 'breaks',
  stats: {
    minutes: { value: '12', label: 'active minutes' },
    exercises: { value: '18', label: 'exercises' },
    streak: { value: '9', label: 'day streak' },
    level: { value: '7', label: 'level' },
    xp: { value: '+240', label: 'XP' },
  },
  footer: '#Deskercise · github.com/bastdus/Deskercise',
};

const input = (overrides: Partial<CardInput> = {}): CardInput => ({
  format: 'square',
  theme: 'classic',
  stats: ['breaks', 'minutes', 'exercises', 'streak', 'level', 'xp', 'zone'],
  progress: 4 / 6,
  celebrate: false,
  mascot: '<svg/>',
  seed: '2026-12-15',
  strings,
  ...overrides,
});

const texts = (ops: DrawOp[]) => ops.flatMap((op) => (op.op === 'text' ? [op.text] : []));

describe('share card layout', () => {
  it.each(SHARE_FORMATS)('keeps every part of the %s card inside the card', (format) => {
    const { width, height } = CARD_SIZES[format];
    for (const op of layoutCard(input({ format, celebrate: true }))) {
      if (op.op === 'rect' || op.op === 'svg') {
        const w = op.op === 'rect' ? op.w : op.size;
        const h = op.op === 'rect' ? op.h : op.size;
        expect(op.x).toBeGreaterThanOrEqual(0);
        expect(op.y).toBeGreaterThanOrEqual(0);
        expect(op.x + w).toBeLessThanOrEqual(width);
        expect(op.y + h).toBeLessThanOrEqual(height);
      }
      if (op.op === 'text') {
        const left = op.align === 'left' ? op.x : op.align === 'right' ? op.x - op.maxWidth : op.x - op.maxWidth / 2;
        expect(left).toBeGreaterThanOrEqual(0);
        expect(left + op.maxWidth).toBeLessThanOrEqual(width);
        expect(op.y).toBeLessThanOrEqual(height);
      }
      if (op.op === 'ring') {
        expect(op.cx - op.radius).toBeGreaterThanOrEqual(0);
        expect(op.cx + op.radius).toBeLessThanOrEqual(width);
      }
    }
  });

  it('leaves out what the user turned off, and stats without a value', () => {
    const ops = layoutCard(input({ stats: ['minutes', 'zone'], strings: { ...strings, byline: undefined } }));
    expect(texts(ops)).toEqual([
      'Deskercise',
      'Tuesday, December 15',
      "Today's wins",
      '12',
      'active minutes',
      strings.footer,
    ]);
    expect(ops.some((op) => op.op === 'ring')).toBe(false);
  });

  it.each(SHARE_FORMATS)('bursts confetti around the %s ring, off the text and the tiles', (format) => {
    const ops = layoutCard(
      input({ format, celebrate: true, strings: { ...strings, title: 'Mes victoires du jour, vraiment' } }),
    );
    const dots = ops.filter((op) => op.op === 'dot');
    expect(dots.length).toBeGreaterThan(10);
    const title = ops.find((op) => op.op === 'text' && op.text.startsWith('Mes'));
    const tiles = ops.filter((op) => op.op === 'rect' && op.radius > 0);
    for (const dot of dots) {
      if (title?.op === 'text') {
        expect(dot.cy - dot.r > title.y || dot.cx - dot.r > title.x + title.maxWidth).toBe(true);
      }
      for (const tile of tiles) {
        if (tile.op === 'rect') {
          const overlaps =
            dot.cx + dot.r > tile.x &&
            dot.cx - dot.r < tile.x + tile.w &&
            dot.cy + dot.r > tile.y &&
            dot.cy - dot.r < tile.y + tile.h;
          expect(overlaps).toBe(false);
        }
      }
    }
  });

  it('scatters the same confetti for the same day, only when celebrating', () => {
    const dots = (ops: DrawOp[]) => ops.filter((op) => op.op === 'dot');
    expect(dots(layoutCard(input()))).toHaveLength(0);
    expect(dots(layoutCard(input({ celebrate: true })))).toEqual(dots(layoutCard(input({ celebrate: true }))));
    expect(dots(layoutCard(input({ celebrate: true, seed: 'other' })))).not.toEqual(
      dots(layoutCard(input({ celebrate: true }))),
    );
  });

  it('clamps the ring', () => {
    const ring = layoutCard(input({ progress: 1.7 })).find((op) => op.op === 'ring');
    expect(ring).toMatchObject({ progress: 1 });
  });

  it.each(SHARE_FORMATS)('lays out the %s card the same way (snapshot)', (format) => {
    expect(layoutCard(input({ format, theme: 'sunrise', celebrate: true }))).toMatchSnapshot();
  });
});
