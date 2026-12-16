import { describe, expect, it } from 'vitest';
import {
  DEVICE_ID,
  EXERCISE_ID,
  envelope,
  exerciseWire,
  OTHER_EXERCISE_ID,
  PROGRAM_ID,
  programFile,
  programWire,
} from '../../../tests/fixtures/exchange';
import {
  BACKUP_LIMITS,
  BackupDataSchema,
  DeskerciseFileSchema,
  ExercisesFileSchema,
  ProgramFileSchema,
  schemaUrl,
} from './envelope';
import { createDefaultSettings, SettingsWire } from './settings';
import { z } from './zod';

const messages = (result: { error?: { issues: { message: string; path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`) ?? [];

describe('envelope', () => {
  it('parses every share type and keeps the author nickname', () => {
    const file = DeskerciseFileSchema.parse(programFile());
    expect(file.type).toBe('program');
    expect(file.author.nickname).toBe('Camille');
    expect(file.exportedAt).toBe(Date.UTC(2026, 11, 15, 16, 42, 7));
  });

  it('round-trips a program file', () => {
    const parsed = ProgramFileSchema.parse(programFile());
    expect(ProgramFileSchema.parse(z.encode(ProgramFileSchema, parsed))).toEqual(parsed);
  });

  it('rejects other formats, versions and types', () => {
    expect(DeskerciseFileSchema.safeParse({ ...programFile(), format: 'other' }).success).toBe(false);
    expect(DeskerciseFileSchema.safeParse({ ...programFile(), schemaVersion: 2 }).success).toBe(false);
    expect(DeskerciseFileSchema.safeParse({ ...programFile(), type: 'theme' }).success).toBe(false);
    expect(DeskerciseFileSchema.safeParse({ ...programFile(), appVersion: 'latest' }).success).toBe(false);
  });

  it('defaults a missing author to anonymous', () => {
    const { author, ...anonymous } = envelope('exercise', { exercise: exerciseWire() });
    expect(DeskerciseFileSchema.parse(anonymous).author).toEqual({});
  });

  it('publishes schema URLs on GitHub Pages', () => {
    expect(schemaUrl('program')).toBe('https://bastdus.github.io/Deskercise/schemas/v1/program.schema.json');
  });
});

describe('cross-reference checks', () => {
  it('requires self-contained programs', () => {
    const file = programFile();
    const data = file.data as { exercises: unknown[] };
    const result = ProgramFileSchema.safeParse({ ...file, data: { ...data, exercises: data.exercises.slice(0, 1) } });
    expect(messages(result)).toEqual(['data.program.steps.1.exerciseId: steps.unknownExercise']);
  });

  it('rejects duplicate ids', () => {
    const file = envelope('exercises', { exercises: [exerciseWire(), exerciseWire()] });
    expect(messages(ExercisesFileSchema.safeParse(file))).toEqual(['data.exercises.1.id: ids.duplicate']);
  });

  it('checks programs files and challenges', () => {
    const exercises = [exerciseWire(), exerciseWire({ id: OTHER_EXERCISE_ID })];
    const programs = envelope('programs', { programs: [programWire(), programWire()], exercises });
    expect(messages(DeskerciseFileSchema.safeParse(programs))).toEqual(['data.programs.1.id: ids.duplicate']);

    const challenge = {
      id: '019b2190-1c2d-7e3f-8a4b-5c6d7e8f9a0b',
      createdAt: '2026-12-15T16:41:00.000Z',
      updatedAt: '2026-12-15T16:41:00.000Z',
      name: 'Leg Week',
      programId: PROGRAM_ID,
      goal: { kind: 'program-days', count: 5, consecutiveWorkdays: true },
    };
    const valid = envelope('challenge', { challenge, program: programWire(), exercises });
    expect(DeskerciseFileSchema.safeParse(valid).success).toBe(true);
    const mismatch = envelope('challenge', {
      challenge: { ...challenge, programId: EXERCISE_ID },
      program: programWire(),
      exercises,
    });
    expect(messages(DeskerciseFileSchema.safeParse(mismatch))).toEqual([
      'data.challenge.programId: challenge.programMismatch',
    ]);
  });
});

describe('backup', () => {
  const backup = () => ({
    kind: 'full',
    since: null,
    until: '2026-12-15T16:42:07.000Z',
    device: { deviceId: DEVICE_ID },
    settings: z.encode(SettingsWire, createDefaultSettings(Date.UTC(2026, 11, 1), [PROGRAM_ID])),
    library: { exercises: [exerciseWire()], programs: [] },
    history: { sessions: [], exerciseLogs: [], dailySummaries: [], xpEvents: [] },
    progress: { carryOver: {} },
  });

  it('parses a full backup', () => {
    const file = DeskerciseFileSchema.parse(envelope('backup', backup(), { author: {} }));
    expect(file.type).toBe('backup');
  });

  it('still parses a backup written before D78, dropping its badges, quests and challenges', () => {
    const older = {
      ...backup(),
      library: { exercises: [exerciseWire()], programs: [], challenges: [] },
      progress: {
        achievements: [],
        milestones: [{ id: 'first-backup', at: '2026-12-15T16:42:07.000Z' }],
        quests: [],
        carryOver: {},
      },
    };
    const file = BackupDataSchema.parse(older);
    expect(file.library).not.toHaveProperty('challenges');
    expect(file.progress).toEqual({ carryOver: {} });
  });

  it('requires `since` for incremental backups, before `until`', () => {
    expect(messages(BackupDataSchema.safeParse({ ...backup(), kind: 'incremental' }))).toEqual([
      'since: backup.sinceRequired',
    ]);
    expect(messages(BackupDataSchema.safeParse({ ...backup(), since: '2026-12-16T00:00:00.000Z' }))).toEqual([
      'until: dates.endBeforeStart',
    ]);
  });

  it('caps the number of history rows', () => {
    expect(BACKUP_LIMITS.historyRows).toBe(2_000_000);
  });
});
