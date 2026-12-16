import { describe, expect, it } from 'vitest';
import type { QuestInstance } from '../schemas/history';
import { MilestoneWire, QuestInstanceWire } from '../schemas/history';
import type { Challenge, TimeOff } from '../schemas/library';
import { ChallengeWire, TimeOffWire } from '../schemas/library';
import { z } from '../schemas/zod';
import { backupFileName, encodeBackupRow } from './encode';

const AT = Date.UTC(2026, 11, 15, 16, 42, 7);

/** Encoding by hand gives what the schema's codec gives, and decodes back to the row. */
function roundTrip<S extends z.ZodType>(wire: S, row: z.output<S>, encode: (row: never) => unknown) {
  const encoded = encode(row as never);
  expect(encoded).toEqual(z.encode(wire, row));
  expect(wire.parse(encoded)).toEqual(row);
}

describe('backup row encoding', () => {
  it('writes instants as ISO strings and decodes back, for every kind of row', () => {
    const challenge: Challenge = {
      id: '0199a8e0-0000-7000-8000-000000000c01',
      createdAt: AT,
      updatedAt: AT + 1,
      deletedAt: AT + 2,
      name: 'Five days',
      programId: '0199a8e0-0000-7000-8000-000000000a01',
      goal: { kind: 'program-days', count: 5, consecutiveWorkdays: false },
    };
    roundTrip(ChallengeWire, challenge, encodeBackupRow.challenges);
    const timeOff: TimeOff = {
      id: '0199a8e0-0000-7000-8000-000000000d01',
      from: '2026-12-24',
      to: '2026-12-31',
      kind: 'vacation',
      createdAt: AT,
      updatedAt: AT,
    };
    roundTrip(TimeOffWire, timeOff, encodeBackupRow.timeOff);
    const quest: QuestInstance = {
      id: 'daily:neck:2026-12-15',
      kind: 'daily',
      defId: 'neck',
      from: '2026-12-15',
      to: '2026-12-15',
      target: 3,
      progress: 3,
      status: 'completed',
      completedAt: AT,
      rewardXp: 20,
    };
    roundTrip(QuestInstanceWire, quest, encodeBackupRow.quests);
    roundTrip(MilestoneWire, { id: 'first-backup', at: AT }, encodeBackupRow.milestones);
  });

  it('names files after the local date', () => {
    expect(backupFileName('2026-12-15', true)).toBe('deskercise-backup-2026-12-15.deskercise.json.gz');
    expect(backupFileName('2026-12-15', false, 'safety-backup')).toBe(
      'deskercise-safety-backup-2026-12-15.deskercise.json',
    );
  });
});
