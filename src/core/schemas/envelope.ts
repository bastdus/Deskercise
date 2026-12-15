import {
  AchievementUnlockWire,
  ExerciseLogSchema,
  MilestoneWire,
  QuestInstanceWire,
  SessionWire,
  XpEventWire,
} from './history';
import { ChallengeWire, ExerciseWire, MAX_PROGRAM_STEPS, ProgramWire, TEXT_LIMITS, TimeOffWire } from './library';
import { InstantCodec, SemverSchema, UuidSchema } from './primitives';
import { SettingsWire } from './settings';
import { CarryOverSchema, DailySummaryWire } from './summary';
import { plainText } from './text';
import { z } from './zod';

/**
 * The Deskercise exchange format, version 1 (docs/JSON_FORMAT.md). Once released, this
 * version is frozen: new optional fields are allowed, anything breaking needs version 2.
 */
export const FORMAT = 'deskercise';
export const SCHEMA_VERSION = 1;
export const FILE_TYPES = ['exercise', 'exercises', 'program', 'programs', 'challenge', 'backup'] as const;
export type FileType = (typeof FILE_TYPES)[number];

export const SCHEMA_BASE_URL = 'https://bastdus.github.io/Deskercise/schemas/v1';

/** Public URL of a JSON Schema; `deskercise` validates any Deskercise file. */
export function schemaUrl(name: FileType | 'deskercise'): string {
  return `${SCHEMA_BASE_URL}/${name}.schema.json`;
}

export const SHARE_LIMITS = { exercises: 200, programs: 50 } as const;
export const BACKUP_LIMITS = {
  exercises: 10_000,
  programs: 2_000,
  timeOff: 10_000,
  challenges: 1_000,
  historyRows: 2_000_000,
} as const;

const header = {
  /** Informational only: the importer never fetches it. */
  $schema: z.string().max(300).optional(),
  format: z.literal(FORMAT),
  schemaVersion: z.literal(SCHEMA_VERSION),
  exportedAt: InstantCodec,
  /** `0.0.0` for files made by other tools. */
  appVersion: SemverSchema,
  /** The nickname is only included when the user opts in. */
  author: z.object({ nickname: plainText(TEXT_LIMITS.nickname).optional() }).default({}),
};

/** An envelope of the given type around `data`. */
export function envelope<T extends FileType, D extends z.ZodType>(type: T, data: D) {
  return z.object({ ...header, type: z.literal(type), data });
}

type Ctx = z.core.$RefinementCtx;
type Path = (string | number)[];

function checkUniqueIds(items: readonly { id: string }[], path: Path, ctx: Ctx): void {
  const seen = new Set<string>();
  items.forEach((item, index) => {
    if (seen.has(item.id)) {
      ctx.addIssue({ code: 'custom', message: 'ids.duplicate', path: [...path, index, 'id'], input: item.id });
    }
    seen.add(item.id);
  });
}

/** Shared programs are self-contained: every step must point to an exercise of the same file. */
function checkStepsResolve(
  programs: readonly { steps: readonly { exerciseId: string }[] }[],
  exercises: readonly { id: string }[],
  programPath: (index: number) => Path,
  ctx: Ctx,
): void {
  const ids = new Set(exercises.map((exercise) => exercise.id));
  programs.forEach((program, programIndex) => {
    program.steps.forEach((step, stepIndex) => {
      if (!ids.has(step.exerciseId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'steps.unknownExercise',
          path: [...programPath(programIndex), 'steps', stepIndex, 'exerciseId'],
          input: step.exerciseId,
        });
      }
    });
  });
}

export const ExerciseFileSchema = envelope('exercise', z.object({ exercise: ExerciseWire }));

export const ExercisesFileSchema = envelope(
  'exercises',
  z
    .object({ exercises: z.array(ExerciseWire).min(1).max(SHARE_LIMITS.exercises) })
    .superRefine((data, ctx) => checkUniqueIds(data.exercises, ['exercises'], ctx)),
);

export const ProgramFileSchema = envelope(
  'program',
  z
    .object({ program: ProgramWire, exercises: z.array(ExerciseWire).max(MAX_PROGRAM_STEPS) })
    .superRefine((data, ctx) => {
      checkUniqueIds(data.exercises, ['exercises'], ctx);
      checkStepsResolve([data.program], data.exercises, () => ['program'], ctx);
    }),
);

export const ProgramsFileSchema = envelope(
  'programs',
  z
    .object({
      programs: z.array(ProgramWire).min(1).max(SHARE_LIMITS.programs),
      exercises: z.array(ExerciseWire).max(SHARE_LIMITS.exercises),
    })
    .superRefine((data, ctx) => {
      checkUniqueIds(data.programs, ['programs'], ctx);
      checkUniqueIds(data.exercises, ['exercises'], ctx);
      checkStepsResolve(data.programs, data.exercises, (index) => ['programs', index], ctx);
    }),
);

export const ChallengeFileSchema = envelope(
  'challenge',
  z
    .object({
      challenge: ChallengeWire,
      program: ProgramWire,
      exercises: z.array(ExerciseWire).max(MAX_PROGRAM_STEPS),
    })
    .superRefine((data, ctx) => {
      if (data.challenge.programId !== data.program.id) {
        ctx.addIssue({
          code: 'custom',
          message: 'challenge.programMismatch',
          path: ['challenge', 'programId'],
          input: data.challenge.programId,
        });
      }
      checkUniqueIds(data.exercises, ['exercises'], ctx);
      checkStepsResolve([data.program], data.exercises, () => ['program'], ctx);
    }),
);

const rows = <T extends z.ZodType>(row: T) => z.array(row).max(BACKUP_LIMITS.historyRows);

export const BackupDataSchema = z
  .object({
    kind: z.enum(['full', 'incremental']),
    /** Incremental backups contain the rows with `updatedAt > since`. */
    since: InstantCodec.nullable(),
    until: InstantCodec,
    device: z.object({ deviceId: UuidSchema }),
    settings: SettingsWire,
    library: z.object({
      exercises: z.array(ExerciseWire).max(BACKUP_LIMITS.exercises),
      programs: z.array(ProgramWire).max(BACKUP_LIMITS.programs),
      timeOff: z.array(TimeOffWire).max(BACKUP_LIMITS.timeOff),
      challenges: z.array(ChallengeWire).max(BACKUP_LIMITS.challenges),
    }),
    history: z.object({
      sessions: rows(SessionWire),
      exerciseLogs: rows(ExerciseLogSchema),
      dailySummaries: rows(DailySummaryWire),
      xpEvents: rows(XpEventWire),
    }),
    progress: z.object({
      achievements: z.array(AchievementUnlockWire).max(1_000),
      milestones: z.array(MilestoneWire).max(100),
      quests: z.array(QuestInstanceWire).max(100_000),
      carryOver: z.record(UuidSchema, CarryOverSchema),
    }),
  })
  .superRefine((data, ctx) => {
    if (data.kind === 'incremental' && data.since === null) {
      ctx.addIssue({ code: 'custom', message: 'backup.sinceRequired', path: ['since'], input: data.since });
    }
    if (data.since !== null && data.since > data.until) {
      ctx.addIssue({ code: 'custom', message: 'dates.endBeforeStart', path: ['until'], input: data.until });
    }
    const { sessions, exerciseLogs, dailySummaries, xpEvents } = data.history;
    if (sessions.length + exerciseLogs.length + dailySummaries.length + xpEvents.length > BACKUP_LIMITS.historyRows) {
      ctx.addIssue({ code: 'custom', message: 'backup.tooManyRows', path: ['history'], input: data.history });
    }
  });

export const BackupFileSchema = envelope('backup', BackupDataSchema);

/** Any Deskercise file, discriminated by `type`. */
export const DeskerciseFileSchema = z.discriminatedUnion('type', [
  ExerciseFileSchema,
  ExercisesFileSchema,
  ProgramFileSchema,
  ProgramsFileSchema,
  ChallengeFileSchema,
  BackupFileSchema,
]);
export type DeskerciseFile = z.output<typeof DeskerciseFileSchema>;
export type DeskerciseFileInput = z.input<typeof DeskerciseFileSchema>;

/** The schema of each file type, used to generate the public JSON Schemas. */
export const FILE_SCHEMAS = {
  exercise: ExerciseFileSchema,
  exercises: ExercisesFileSchema,
  program: ProgramFileSchema,
  programs: ProgramsFileSchema,
  challenge: ChallengeFileSchema,
  backup: BackupFileSchema,
} as const satisfies Record<FileType, z.ZodType>;
