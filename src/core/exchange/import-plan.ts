import type { Exercise, Program } from '../schemas/library';
import { TEXT_LIMITS } from '../schemas/library';
import type { ExerciseRow, Origin, ProgramRow } from '../schemas/rows';
import type { ShareContents } from './parse';

export type ImportKind = 'exercise' | 'program';
/** docs/JSON_FORMAT.md §4. */
export type ImportStatus = 'new' | 'same' | 'update' | 'older' | 'deleted';
export type ImportAction = 'add' | 'skip' | 'replace' | 'keep-both' | 'restore';

const CHOICES: Readonly<Record<ImportStatus, readonly ImportAction[]>> = {
  new: ['add', 'skip'],
  same: ['skip'],
  update: ['replace', 'skip', 'keep-both'],
  older: ['skip', 'replace', 'keep-both'],
  deleted: ['skip', 'restore'],
};

export interface PlanItem<T extends Exercise | Program = Exercise | Program> {
  /** `exercise:<id>` or `program:<id>`: the key of the user's choice. */
  key: string;
  kind: ImportKind;
  incoming: T;
  status: ImportStatus;
  /** Allowed actions, the default first. */
  choices: readonly ImportAction[];
}

export interface ImportPlan {
  exercises: PlanItem<Exercise>[];
  programs: PlanItem<Program>[];
}

export interface LocalLibrary {
  exercises: ReadonlyMap<string, ExerciseRow>;
  programs: ReadonlyMap<string, ProgramRow>;
}

const LOCAL_ONLY = new Set(['origin', 'userModified', 'importedAt', 'createdAt', 'updatedAt', 'deletedAt']);

/** Stable JSON of the shared content of an item: local fields and timestamps are ignored. */
export function canonicalContent(item: object): string {
  const sortKeys = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(sortKeys);
    }
    if (typeof value === 'object' && value !== null) {
      return Object.fromEntries(
        Object.entries(value)
          .filter(([key, child]) => child !== undefined && !LOCAL_ONLY.has(key))
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([key, child]) => [key, sortKeys(child)]),
      );
    }
    return value;
  };
  return JSON.stringify(sortKeys(item));
}

function statusOf(incoming: Exercise | Program, local: (Exercise | Program) | undefined): ImportStatus {
  if (!local) {
    return 'new';
  }
  if (local.deletedAt !== undefined) {
    return 'deleted';
  }
  if (canonicalContent(incoming) === canonicalContent(local)) {
    return 'same';
  }
  return incoming.updatedAt > local.updatedAt ? 'update' : 'older';
}

function planItem<T extends Exercise | Program>(kind: ImportKind, incoming: T, local: T | undefined): PlanItem<T> {
  const status = statusOf(incoming, local);
  return { key: `${kind}:${incoming.id}`, kind, incoming, status, choices: CHOICES[status] };
}

/** Compare a share file with the local library, item by item. */
export function planImport(contents: ShareContents, local: LocalLibrary): ImportPlan {
  return {
    exercises: contents.exercises.map((exercise) => planItem('exercise', exercise, local.exercises.get(exercise.id))),
    programs: contents.programs.map((program) => planItem('program', program, local.programs.get(program.id))),
  };
}

export type ImportChoices = Readonly<Record<string, ImportAction>>;

const WRITES: ReadonlySet<ImportAction> = new Set(['add', 'replace', 'keep-both', 'restore']);

/**
 * The action of each item: the user's choice when allowed, otherwise the default. An exercise a
 * written program needs is written too when it is missing or deleted locally, so programs never
 * point to nothing.
 */
export function resolveActions(plan: ImportPlan, choices: ImportChoices): Map<string, ImportAction> {
  const actions = new Map<string, ImportAction>();
  for (const item of [...plan.exercises, ...plan.programs]) {
    const chosen = choices[item.key];
    actions.set(item.key, chosen !== undefined && item.choices.includes(chosen) ? chosen : (item.choices[0] ?? 'skip'));
  }
  const needed = new Set(
    plan.programs
      .filter((item) => WRITES.has(actions.get(item.key) ?? 'skip'))
      .flatMap((item) => item.incoming.steps.map((step) => step.exerciseId)),
  );
  for (const item of plan.exercises) {
    if (needed.has(item.incoming.id) && actions.get(item.key) === 'skip') {
      if (item.status === 'new') {
        actions.set(item.key, 'add');
      } else if (item.status === 'deleted') {
        actions.set(item.key, 'restore');
      }
    }
  }
  return actions;
}

/** Exercises a program in the plan needs: their action may be forced (shown in the preview). */
export function requiredExerciseKeys(plan: ImportPlan, actions: ReadonlyMap<string, ImportAction>): Set<string> {
  const required = new Set<string>();
  for (const program of plan.programs) {
    if (WRITES.has(actions.get(program.key) ?? 'skip')) {
      for (const step of program.incoming.steps) {
        required.add(`exercise:${step.exerciseId}`);
      }
    }
  }
  return required;
}

export interface ApplyContext {
  now: number;
  newId: () => string;
  local: LocalLibrary;
}

export interface ImportWrites {
  exercises: ExerciseRow[];
  programs: ProgramRow[];
  counts: Record<'added' | 'updated' | 'restored' | 'copied' | 'skipped', number>;
}

/** `Leg burner (2)`, `(3)`… the first free name, kept within the name limit. */
export function copyName(name: string, taken: ReadonlySet<string>): string {
  for (let number = 2; ; number++) {
    const suffix = ` (${number})`;
    const candidate = `${name.slice(0, TEXT_LIMITS.name - suffix.length).trimEnd()}${suffix}`;
    if (!taken.has(candidate.toLocaleLowerCase())) {
      return candidate;
    }
  }
}

type Row<T> = T & { origin: Origin; userModified: boolean; importedAt?: number };

function written<T extends Exercise | Program>(
  item: PlanItem<T>,
  action: ImportAction,
  local: Row<T> | undefined,
  context: ApplyContext,
  takenNames: Set<string>,
): Row<T> | undefined {
  const { now } = context;
  switch (action) {
    case 'add':
      return { ...item.incoming, origin: 'imported', userModified: false, importedAt: now };
    case 'replace':
    case 'restore': {
      const { deletedAt: _deletedAt, ...incoming } = item.incoming;
      const builtin = local?.origin === 'builtin';
      return {
        ...(incoming as T),
        // A restore must win over the local deletion in later merges.
        updatedAt: action === 'restore' ? Math.max(now, incoming.updatedAt) : incoming.updatedAt,
        origin: local?.origin ?? 'imported',
        userModified: builtin,
        importedAt: now,
      } as unknown as Row<T>;
    }
    case 'keep-both': {
      const name = copyName(item.incoming.name, takenNames);
      takenNames.add(name.toLocaleLowerCase());
      const { deletedAt: _deletedAt, translations: _translations, ...incoming } = item.incoming;
      return {
        ...(incoming as T),
        id: context.newId(),
        name,
        createdAt: now,
        updatedAt: now,
        origin: 'imported',
        userModified: false,
        importedAt: now,
      } as unknown as Row<T>;
    }
    default:
      return undefined;
  }
}

/** The rows to write for a plan and the user's choices (pure; the background writes them). */
export function applyImportPlan(plan: ImportPlan, choices: ImportChoices, context: ApplyContext): ImportWrites {
  const actions = resolveActions(plan, choices);
  const counts: ImportWrites['counts'] = { added: 0, updated: 0, restored: 0, copied: 0, skipped: 0 };
  const count = (action: ImportAction) => {
    const key = (
      { add: 'added', replace: 'updated', restore: 'restored', 'keep-both': 'copied', skip: 'skipped' } as const
    )[action];
    counts[key]++;
  };

  const exerciseNames = new Set([...context.local.exercises.values()].map((row) => row.name.toLocaleLowerCase()));
  const repointed = new Map<string, string>();
  const exercises: ExerciseRow[] = [];
  for (const item of plan.exercises) {
    const action = actions.get(item.key) ?? 'skip';
    const row = written(item, action, context.local.exercises.get(item.incoming.id), context, exerciseNames);
    count(action);
    if (row) {
      exercises.push(row);
      if (row.id !== item.incoming.id) {
        repointed.set(item.incoming.id, row.id);
      }
    }
  }

  const programNames = new Set([...context.local.programs.values()].map((row) => row.name.toLocaleLowerCase()));
  const programs: ProgramRow[] = [];
  for (const item of plan.programs) {
    const action = actions.get(item.key) ?? 'skip';
    const row = written(item, action, context.local.programs.get(item.incoming.id), context, programNames);
    count(action);
    if (row) {
      programs.push({
        ...row,
        steps: row.steps.map((step) => ({ ...step, exerciseId: repointed.get(step.exerciseId) ?? step.exerciseId })),
      });
    }
  }
  return { exercises, programs, counts };
}
