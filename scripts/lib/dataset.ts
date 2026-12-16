/**
 * Synthetic history for performance tests (docs/STORAGE.md §10): deterministic for a seed, built
 * with the real core functions (XP, summaries, bonuses, full weeks), so it is what the extension
 * itself would have written. Pure: runs in Node (`pnpm gen:dataset`) and in the browser (perf).
 */
import { buildDailySummary } from '../../src/core/aggregates/daily-summary';
import { rollupCutoff } from '../../src/core/aggregates/rollup';
import { applyBonus, applySummaryChange } from '../../src/core/aggregates/totals';
import { fullWeekId, isFullWeek, weekDates } from '../../src/core/gamification/week';
import { type DoneStep, dayBonuses, exerciseXp, sessionReward } from '../../src/core/gamification/xp';
import { EMPTY_TOTALS, type Totals } from '../../src/core/schemas/aggregates';
import type { ExerciseLog, Session, XpEvent } from '../../src/core/schemas/history';
import type { Exercise, Program } from '../../src/core/schemas/library';
import type { GamificationRules } from '../../src/core/schemas/rules';
import type { DailySummary } from '../../src/core/schemas/summary';
import { isCounted } from '../../src/core/session/lifecycle';
import { planSession } from '../../src/core/session/plan';
import { addDays, type LocalDate } from '../../src/core/time/local-date';
import { instantAt, isoWeekday } from '../../src/core/time/zoned';

export const PROFILES = {
  /** 16 reminders on 6 days a week, ~300 workdays a year (STORAGE §1). */
  power: {
    reminders: 16,
    workdays: [1, 2, 3, 4, 5, 6],
    vacationDays: 12,
    completed: 0.82,
    partial: 0.06,
    skipped: 0.06,
    manual: 0.05,
  },
  regular: {
    reminders: 8,
    workdays: [1, 2, 3, 4, 5],
    vacationDays: 25,
    completed: 0.7,
    partial: 0.08,
    skipped: 0.12,
    manual: 0.03,
  },
  light: {
    reminders: 4,
    workdays: [1, 2, 3, 4, 5],
    vacationDays: 25,
    completed: 0.5,
    partial: 0.1,
    skipped: 0.2,
    manual: 0.02,
  },
} as const;
export type ProfileName = keyof typeof PROFILES;

export interface DatasetOptions {
  profile: ProfileName;
  years: number;
  devices: number;
  seed: number;
  /** The day the history ends (excluded: "today" of the dataset). */
  today: LocalDate;
  /** Months of detail kept, as after rollups; `'all'` keeps every session and log (pre-rollup). */
  detailMonths: number | 'all';
  /** Device ids to use (generated from the seed when missing). */
  deviceIds?: readonly string[];
  timeZone?: string;
  exercises: readonly Exercise[];
  programs: readonly Program[];
  rules: GamificationRules;
}

/** One day of every device. Rolled-up days carry summaries and bonuses only. */
export interface DayBatch {
  date: LocalDate;
  sessions: Session[];
  exerciseLogs: ExerciseLog[];
  dailySummaries: DailySummary[];
  xpEvents: XpEvent[];
}

export interface DatasetEnd {
  deviceIds: string[];
  totals: Totals;
  /** Weeks that earned the full-week bonus. */
  fullWeeks: number;
  workdays: number[];
  counts: Record<'sessions' | 'exerciseLogs' | 'dailySummaries' | 'xpEvents', number>;
}

/** mulberry32: small, fast and good enough for synthetic data. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function uuid(next: () => number): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(next() * 16).toString(16));
  hex[12] = '4';
  hex[16] = ((Number.parseInt(hex[16] ?? '0', 16) & 0x3) | 0x8).toString(16);
  const text = hex.join('');
  return `${text.slice(0, 8)}-${text.slice(8, 12)}-${text.slice(12, 16)}-${text.slice(16, 20)}-${text.slice(20)}`;
}

const MINUTE = 60_000;

/** Every day of the history, oldest first; the generator's return value closes the dataset. */
export function* generateDataset(options: DatasetOptions): Generator<DayBatch, DatasetEnd> {
  const profile = PROFILES[options.profile];
  const next = seededRandom(options.seed);
  const tz = options.timeZone ?? 'Europe/Paris';
  const rules = options.rules;
  const deviceIds = [...(options.deviceIds ?? [])];
  while (deviceIds.length < options.devices) {
    deviceIds.push(uuid(next));
  }
  const devices = deviceIds.slice(0, options.devices);
  const exercises = new Map(options.exercises.map((exercise) => [exercise.id, exercise]));
  const programs = options.programs.filter((program) => program.steps.every((step) => exercises.has(step.exerciseId)));
  const start = addDays(options.today, -Math.round(options.years * 365.25));
  const cutoff = options.detailMonths === 'all' ? undefined : rollupCutoff(options.today, options.detailMonths);

  // Vacations: one or two weeks without breaks, a few times a year (the app does not record them).
  const offDays = new Set<LocalDate>();
  for (let year = 0; year < Math.ceil(options.years); year++) {
    let left = profile.vacationDays;
    while (left > 0) {
      const length = Math.min(left, next() < 0.5 ? 5 : 10);
      const from = addDays(start, year * 365 + Math.floor(next() * 340));
      for (let day = 0; day < length; day++) {
        offDays.add(addDays(from, day));
      }
      left -= length;
    }
  }
  const isWeekday = (date: LocalDate) => (profile.workdays as readonly number[]).includes(isoWeekday(date));
  const isWorkday = (date: LocalDate) => isWeekday(date) && !offDays.has(date);
  let fullWeeks = 0;

  let totals = EMPTY_TOTALS;
  const active = new Set<LocalDate>();
  const counts = { sessions: 0, exerciseLogs: 0, dailySummaries: 0, xpEvents: 0 };
  const goal = 6;

  for (let date = start; date < options.today; date = addDays(date, 1)) {
    const workday = isWorkday(date);
    // Some weekend or holiday breaks, now and then.
    const reminders = workday ? profile.reminders : next() < 0.1 ? 2 : 0;
    if (reminders === 0) {
      continue;
    }
    const detailed = cutoff === undefined || date >= cutoff;
    const batch: DayBatch = { date, sessions: [], exerciseLogs: [], dailySummaries: [], xpEvents: [] };
    let countedToday = 0;
    let interruptions = 0;

    for (const deviceId of devices) {
      const daySessions: Session[] = [];
      const dayLogs: ExerciseLog[] = [];
      const breaks = reminders + (next() < profile.manual * reminders ? 1 : 0);
      for (let index = 0; index < breaks; index++) {
        const manual = index >= reminders;
        const minute = Math.min(1380, 8 * 60 + 30 + index * 30 + Math.floor(next() * 10));
        const remindedAt = instantAt(date, minute, tz);
        const roll = next();
        const status: Session['status'] =
          roll < profile.completed
            ? 'completed'
            : roll < profile.completed + profile.partial
              ? 'partial'
              : roll < profile.completed + profile.partial + profile.skipped
                ? 'skipped'
                : 'missed';
        const program = programs[Math.floor(next() * programs.length)] ?? programs[0];
        if (!program) {
          throw new Error('No program to plan breaks from.');
        }
        const plan = planSession(program, exercises, { discreet: false });
        const id = uuid(next);
        const base: Session = {
          id,
          deviceId,
          programId: program.id,
          trigger: manual ? 'manual' : 'reminder',
          status: manual && (status === 'skipped' || status === 'missed') ? 'completed' : status,
          ...(manual ? {} : { remindedAt }),
          snoozeCount: 0,
          localDate: date,
          tz,
          stepsTotal: plan.steps.length,
          stepsDone: 0,
          activeSeconds: 0,
          counted: false,
          xp: null,
          createdAt: remindedAt,
          updatedAt: remindedAt,
        };
        if (base.status === 'skipped' || base.status === 'missed') {
          interruptions++;
          const ended = remindedAt + (base.status === 'missed' ? 30 * MINUTE : MINUTE);
          daySessions.push({ ...base, endedAt: ended, updatedAt: ended });
          continue;
        }
        const startedAt = remindedAt + Math.floor(next() * 4) * MINUTE;
        const stepsDone =
          base.status === 'completed'
            ? plan.steps.length
            : Math.max(1, Math.floor(plan.steps.length * (0.5 + next() * 0.4)));
        const doneSteps: DoneStep[] = [];
        let activeSeconds = 0;
        for (const step of plan.steps) {
          const done = step.index < stepsDone;
          const exercise = exercises.get(step.exerciseId);
          if (!exercise) {
            continue;
          }
          const doneStep: DoneStep = { measure: step.measure };
          if (done) {
            doneSteps.push(doneStep);
            activeSeconds += step.seconds;
          }
          dayLogs.push({
            id: `${id}:${step.index}`,
            sessionId: id,
            deviceId,
            localDate: date,
            exerciseId: step.exerciseId,
            index: step.index,
            status: done ? 'done' : 'skipped',
            measure: step.measure,
            activeSeconds: done ? step.seconds : 0,
            xp: done ? exerciseXp(doneStep, rules) : 0,
            zone: exercise.zones[0] ?? 'full-body',
            tags: [],
            discreet: exercise.discreet,
          });
        }
        const endedAt = startedAt + (activeSeconds + plan.restSeconds * plan.steps.length) * 1000;
        const ended: Session = {
          ...base,
          startedAt,
          endedAt,
          startMinute: minute,
          stepsDone,
          activeSeconds,
          counted: isCounted(stepsDone, plan.steps.length),
          updatedAt: endedAt,
        };
        const reward = sessionReward(ended, doneSteps, daySessions, rules);
        const rewarded: Session = {
          ...ended,
          xp: reward.xp,
          ...(ended.counted ? { comboIndex: reward.comboIndex } : {}),
        };
        daySessions.push(rewarded);
        if (rewarded.counted) {
          countedToday++;
        }
      }
      const summary = buildDailySummary({
        localDate: date,
        deviceId,
        sessions: daySessions,
        logs: dayLogs,
        goal,
        workday,
        previous: undefined,
        now: instantAt(date, 23 * 60, tz),
      });
      const stored: DailySummary = detailed ? summary : { ...summary, detail: 'rolled-up' };
      totals = applySummaryChange(totals, undefined, stored);
      batch.dailySummaries.push(stored);
      if (detailed) {
        batch.sessions.push(...daySessions);
        batch.exerciseLogs.push(...dayLogs);
      }
    }

    if (countedToday >= rules.streak.minCountedBreaks) {
      active.add(date);
    }
    const at = instantAt(date, 18 * 60, tz);
    for (const bonus of dayBonuses({ localDate: date, countedToday, goal, interruptions, granted: new Set() }, rules)) {
      const deviceId = devices[0] ?? '';
      batch.xpEvents.push({ id: bonus.id, kind: bonus.kind, amount: bonus.amount, localDate: date, deviceId, at });
      totals = applyBonus(totals, deviceId, bonus.amount);
    }
    const week = { isActive: (day: LocalDate) => active.has(day), isWorkday: isWeekday };
    // Granted on the week's last workday, as the app does when that day gets its break.
    const lastWorkday = !weekDates(date).some((day) => day > date && isWeekday(day));
    if (lastWorkday && isWeekday(date) && isFullWeek(date, week, rules.fullWeek.minWorkdays)) {
      const deviceId = devices[0] ?? '';
      const amount = rules.fullWeek.xp;
      batch.xpEvents.push({ id: fullWeekId(date), kind: 'week', amount, localDate: date, deviceId, at });
      totals = applyBonus(totals, deviceId, amount);
      fullWeeks += 1;
    }
    counts.sessions += batch.sessions.length;
    counts.exerciseLogs += batch.exerciseLogs.length;
    counts.dailySummaries += batch.dailySummaries.length;
    counts.xpEvents += batch.xpEvents.length;
    yield batch;
  }

  return { deviceIds: devices, totals, fullWeeks, workdays: [...profile.workdays], counts };
}

/** The whole dataset in memory (fine for the steady state; stream the batches for pre-rollup). */
export function collectDataset(options: DatasetOptions): { days: DayBatch[]; end: DatasetEnd } {
  const iterator = generateDataset(options);
  const days: DayBatch[] = [];
  for (;;) {
    const step = iterator.next();
    if (step.done) {
      return { days, end: step.value };
    }
    days.push(step.value);
  }
}
