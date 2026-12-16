import { describe, expect, it } from 'vitest';
import { type ExerciseLog, ExerciseLogSchema, XpEventWire } from '../schemas/history';
import { type DailySummary, DailySummaryWire } from '../schemas/summary';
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
  const DEVICE = '0199a8e0-0000-7000-8000-ffffffffffff';
  const SESSION = '0199a8e0-0000-7000-8000-00000000000a';
  const summary: DailySummary = {
    localDate: '2026-12-15',
    deviceId: DEVICE,
    reminders: 2,
    completed: 1,
    partial: 0,
    skipped: 1,
    missed: 0,
    manual: 0,
    counted: 1,
    exercisesDone: 4,
    activeSeconds: 120,
    sessionXp: 50,
    goalSnapshot: 6,
    workdaySnapshot: true,
    detail: 'live',
    revision: 3,
    updatedAt: AT,
  };
  const log: ExerciseLog = {
    id: `${SESSION}:0`,
    sessionId: SESSION,
    deviceId: DEVICE,
    localDate: '2026-12-15',
    exerciseId: '0199a8e0-0000-7000-8000-00000000000e',
    index: 0,
    status: 'done',
    measure: { kind: 'reps', reps: 10, secondsPerRep: 3 },
    activeSeconds: 30,
    xp: 12,
  };

  it('writes instants as ISO strings and decodes back', () => {
    roundTrip(DailySummaryWire, summary, encodeBackupRow.dailySummaries);
    roundTrip(ExerciseLogSchema, log, encodeBackupRow.exerciseLogs);
    roundTrip(
      XpEventWire,
      { id: 'goal:2026-12-15', kind: 'goal', amount: 25, localDate: '2026-12-15', deviceId: DEVICE, at: AT },
      encodeBackupRow.xpEvents,
    );
    // Current logs are written as they are, without a copy.
    expect(encodeBackupRow.exerciseLogs(log)).toBe(log);
  });

  it('leaves out the fields older rows still hold (D78)', () => {
    const olderLog = { ...log, zone: 'legs', tags: [], discreet: true } as ExerciseLog;
    expect(encodeBackupRow.exerciseLogs(olderLog)).toEqual(log);
    const olderSummary = {
      ...summary,
      discreetBreaks: 1,
      firstStartMinute: 600,
      lastStartMinute: 600,
      byZone: { legs: { count: 1, seconds: 30 } },
      byExercise: {},
      byProgram: {},
      byTag: {},
    } as DailySummary;
    expect(encodeBackupRow.dailySummaries(olderSummary)).toEqual(z.encode(DailySummaryWire, summary));
  });

  it('names files after the local date', () => {
    expect(backupFileName('2026-12-15', true)).toBe('deskercise-backup-2026-12-15.deskercise.json.gz');
    expect(backupFileName('2026-12-15', false, 'safety-backup')).toBe(
      'deskercise-safety-backup-2026-12-15.deskercise.json',
    );
  });
});
