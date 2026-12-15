import { describe, expect, it } from 'vitest';
import type { Origin } from '../schemas/rows';
import { planSeed, seedVersion } from './seed';

interface Item {
  id: string;
  updatedAt: number;
  name: string;
}
type Row = Item & { origin: Origin; userModified: boolean };

const builtins: Item[] = [
  { id: 'new', updatedAt: 10, name: 'New' },
  { id: 'updated', updatedAt: 20, name: 'Updated' },
  { id: 'edited', updatedAt: 20, name: 'Shipped' },
  { id: 'same', updatedAt: 5, name: 'Same' },
  { id: 'imported', updatedAt: 30, name: 'Shipped' },
];

const existing = new Map<string, Row>([
  ['updated', { id: 'updated', updatedAt: 10, name: 'Old', origin: 'builtin', userModified: false }],
  ['edited', { id: 'edited', updatedAt: 15, name: 'Mine', origin: 'builtin', userModified: true }],
  ['same', { id: 'same', updatedAt: 5, name: 'Same', origin: 'builtin', userModified: false }],
  ['imported', { id: 'imported', updatedAt: 1, name: 'Friend', origin: 'imported', userModified: false }],
]);

describe('built-in seeding', () => {
  it('adds new built-ins and updates only untouched, older ones', () => {
    expect(planSeed(builtins, existing).map((row) => [row.id, row.name, row.origin])).toEqual([
      ['new', 'New', 'builtin'],
      ['updated', 'Updated', 'builtin'],
    ]);
  });

  it('fingerprints the shipped content', () => {
    expect(seedVersion(builtins)).toBe('5:30');
    expect(seedVersion([])).toBe('0:0');
  });
});
