import { HeartPulse } from 'lucide-react';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { programSeconds } from '@/core/library/duration';
import type { Session } from '@/core/schemas/history';
import type { ExerciseRow, ProgramRow } from '@/core/schemas/rows';
import type { SessionPlan } from '@/core/session/plan';
import { readLibrary } from '@/db/read/library';
import { readSettings } from '@/db/read/settings';
import { sendCommand } from '@/messaging/client';
import type { BreakReward } from '@/messaging/contract';
import { closeOwnPage, openExtensionPage } from '@/platform/runtime';
import { Logo } from '@/ui/components/Logo';
import { Button } from '@/ui/components/ui/button';
import { useCommand } from '@/ui/hooks/use-command';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { formatLength, formatMeasure } from '@/ui/library/format';
import { BreakSummary } from './BreakSummary';
import { type RunnerAction, type RunnerState, runnerReducer, runnerReport, startRunner } from './runner';

const TABLES = ['sessions', 'programs', 'exercises', 'settings'] as const;
const OPEN: ReadonlySet<Session['status']> = new Set(['pending', 'in-progress']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The session of a reminder (`?session=<id>`), or none for a break started by hand. */
function sessionIdFromUrl(): string | undefined {
  const id = new URLSearchParams(window.location.search).get('session') ?? undefined;
  return id && UUID.test(id) ? id : undefined;
}

type Stage =
  { kind: 'intro' } | { kind: 'running'; sessionId: string } | { kind: 'ended'; session: Session; reward: BreakReward };

type Action = RunnerAction | { type: 'init'; plan: SessionPlan; now: number };
const reducer = (state: RunnerState | null, action: Action): RunnerState | null =>
  action.type === 'init' ? startRunner(action.plan, action.now) : state && runnerReducer(state, action);

/**
 * The guided break: an introduction (start, snooze or skip a reminder), the exercises with a
 * timer, rests in between, and a short summary. Keyboard: Space pauses, Enter marks the current
 * part done, S skips, Esc stops.
 */
export function SessionScreen() {
  const { t, i18n } = useTranslation();
  const [sessionId] = useState(sessionIdFromUrl);
  const data = useDbQuery(
    TABLES,
    async (store) => {
      const [library, settings, session] = await Promise.all([
        readLibrary(store),
        readSettings(store),
        sessionId ? store.get<Session>('sessions', sessionId) : Promise.resolve(undefined),
      ]);
      return { library, settings, session };
    },
    [sessionId],
  );
  const { run, pending, error } = useCommand();
  const [stage, setStage] = useState<Stage>({ kind: 'intro' });
  const [runner, dispatch] = useReducer(reducer, null);

  const start = async () => {
    const started = await run('session.start', sessionId ? { id: sessionId } : {});
    if (started) {
      dispatch({ type: 'init', plan: started.plan, now: performance.now() });
      setStage({ kind: 'running', sessionId: started.session.id });
    }
  };

  const answer = async (cmd: 'session.snooze' | 'session.skip') => {
    if (sessionId && (await run(cmd, { id: sessionId }))) {
      await closeOwnPage();
    }
  };

  // One ending per break: a second answer would carry no reward and hide the first one.
  const ending = useRef(false);
  const finish = useCallback(
    async (cmd: 'session.complete' | 'session.abandon', state: RunnerState, id: string) => {
      if (ending.current) {
        return;
      }
      ending.current = true;
      const ended = await run(cmd, { id, ...runnerReport(state) });
      if (!ended) {
        ending.current = false;
      }
      if (ended) {
        setStage({ kind: 'ended', session: ended.session, reward: ended.reward });
      }
    },
    [run],
  );

  // Every exercise and rest reached: the break is complete.
  const finished = runner?.phase === 'finished';
  useEffect(() => {
    if (finished && runner && stage.kind === 'running') {
      void finish('session.complete', runner, stage.sessionId);
    }
  }, [finished, runner, stage, finish]);

  // Closing the window mid-break keeps what was done (best effort: the page may be gone first).
  const latest = useRef({ runner, stage });
  latest.current = { runner, stage };
  useEffect(() => {
    const onHide = () => {
      const { runner: state, stage: current } = latest.current;
      if (current.kind === 'running' && state && state.phase !== 'finished') {
        void sendCommand('session.abandon', { id: current.sessionId, ...runnerReport(state) }).catch(() => undefined);
      }
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

  if (!data) {
    return <Frame>{null}</Frame>;
  }
  const locale = i18n.language;
  const exercises = new Map<string, ExerciseRow>(data.library.exercises.map((exercise) => [exercise.id, exercise]));
  const programs = new Map<string, ProgramRow>(data.library.allPrograms.map((program) => [program.id, program]));

  if (stage.kind === 'ended') {
    const { session, reward } = stage;
    const stopped = session.status === 'abandoned';
    return (
      <Frame>
        <FocusedHeading>{t(stopped ? 'session.stoppedTitle' : 'session.doneTitle')}</FocusedHeading>
        <BreakSummary session={session} reward={reward} />
        <p role="status" className="sr-only">
          {t(stopped ? 'session.stoppedTitle' : 'session.doneTitle')}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void closeOwnPage()}>{t('session.close')}</Button>
          {session.counted && (
            <Button variant="outline" onClick={() => void openExtensionPage('/share.html').then(closeOwnPage)}>
              {t('shareCard.open')}
            </Button>
          )}
        </div>
      </Frame>
    );
  }

  if (stage.kind === 'running' && runner) {
    return (
      <Running
        runner={runner}
        dispatch={dispatch}
        exercises={exercises}
        programName={localizeTexts(programs.get(runner.plan.programId) ?? { name: '' }, locale).name}
        onStop={() => void finish('session.abandon', runner, stage.sessionId)}
        error={error}
      />
    );
  }

  // Introduction.
  const session = data.session;
  if (sessionId && (!session || !OPEN.has(session.status))) {
    return (
      <Frame>
        <h1 className="font-semibold text-2xl">{t('session.title')}</h1>
        <p className="text-muted-foreground">{t(session ? 'session.answered' : 'errors.sessionNotFound')}</p>
        <Button className="self-start" onClick={() => void closeOwnPage()}>
          {t('session.close')}
        </Button>
      </Frame>
    );
  }
  const programId = session?.programId ?? data.settings?.programs.activeIds[0];
  const program = programId ? programs.get(programId) : undefined;
  const available = program?.steps.filter((step) => exercises.get(step.exerciseId)?.deletedAt === undefined) ?? [];
  const seconds = program ? programSeconds({ ...program, steps: available }, exercises) : 0;
  const snoozeMinutes = data.settings?.reminders.snoozeMinutes ?? 10;

  return (
    <Frame>
      <div className="flex flex-col gap-1">
        <h1 className="font-semibold text-2xl">{t('session.title')}</h1>
        {program && (
          <p className="text-muted-foreground">
            {localizeTexts(program, locale).name} ·{' '}
            {t('session.introSummary', { count: available.length, length: formatLength(t, seconds) })}
          </p>
        )}
      </div>
      <SafetyNote />
      <div className="flex flex-wrap gap-2">
        <Button autoFocus disabled={pending || !program} onClick={() => void start()}>
          {t('session.start')}
        </Button>
        {session?.status === 'pending' && (
          <>
            <Button variant="outline" disabled={pending} onClick={() => void answer('session.snooze')}>
              {t('session.snooze', { minutes: snoozeMinutes })}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => void answer('session.skip')}>
              {t('session.skipBreak')}
            </Button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 p-6">
      <Logo />
      {children}
    </main>
  );
}

/**
 * The summary's title takes the focus, so screen readers read it; the Close button does not, so
 * one Enter too many after the last exercise does not close the page.
 */
function FocusedHeading({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <h1 ref={ref} tabIndex={-1} className="font-semibold text-2xl outline-none">
      {children}
    </h1>
  );
}

function SafetyNote() {
  const { t } = useTranslation();
  return (
    <p className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
      <HeartPulse aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>{t('session.safety')}</span>
    </p>
  );
}

const clock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

interface RunningProps {
  runner: RunnerState;
  dispatch: (action: RunnerAction) => void;
  exercises: ReadonlyMap<string, ExerciseRow>;
  programName: string;
  onStop: () => void;
  error: string | undefined;
}

function Running({ runner, dispatch, exercises, programName, onStop, error }: RunningProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const { plan, phase, index, side, remaining, paused } = runner;
  const total = plan.steps.length;
  const step = plan.steps[index];
  const nextStep = plan.steps[index + 1];
  const textsOf = (id: string | undefined) => {
    const exercise = id ? exercises.get(id) : undefined;
    return exercise ? localizeTexts(exercise, locale) : { name: '', instructions: '', safetyNote: undefined };
  };
  const texts = textsOf(step?.exerciseId);
  const isRest = phase === 'rest';

  // The clock: timestamps, not counting intervals, so a throttled page stays right.
  useEffect(() => {
    if (phase === 'finished') {
      return undefined;
    }
    const timer = window.setInterval(() => dispatch({ type: 'tick', now: performance.now() }), 250);
    return () => window.clearInterval(timer);
  }, [phase, dispatch]);

  const act = useCallback(
    (type: 'togglePause' | 'done' | 'skip') => dispatch({ type, now: performance.now() }),
    [dispatch],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
        return;
      }
      const key = event.key.toLowerCase();
      const command = { ' ': 'togglePause', enter: 'done', s: 'skip' } as const;
      if (key in command) {
        event.preventDefault();
        act(command[key as keyof typeof command]);
      } else if (key === 'escape') {
        event.preventDefault();
        onStop();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [act, onStop]);

  // Said once per exercise, side or rest, not every second.
  const announcement = isRest
    ? t('session.announceRest', { name: textsOf(nextStep?.exerciseId).name })
    : step
      ? `${texts.name}. ${side === 1 ? t('session.secondSide') : formatMeasure(t, step.measure, step.perSide)}`
      : '';

  const done = runner.results.length;
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-5 p-6">
      <div className="flex items-center justify-between gap-3 text-muted-foreground text-sm">
        <span className="truncate">{programName}</span>
        <span className="shrink-0">{t('session.progress', { current: Math.min(index + 1, total), total })}</span>
      </div>
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary motion-safe:transition-[width]"
          style={{ width: `${(done / Math.max(1, total)) * 100}%` }}
        />
      </div>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {isRest ? (
        <section className="flex flex-col gap-2">
          <h1 className="font-semibold text-2xl">{t('session.rest')}</h1>
          <p className="text-muted-foreground">{t('session.next', { name: textsOf(nextStep?.exerciseId).name })}</p>
        </section>
      ) : (
        <section className="flex flex-col gap-2">
          <h1 className="font-semibold text-2xl leading-tight">{texts.name}</h1>
          {step?.perSide && (
            <p className="font-medium text-primary text-sm">
              {t(side === 0 ? 'session.firstSide' : 'session.secondSide')}
            </p>
          )}
          <p className="whitespace-pre-line text-sm">{texts.instructions}</p>
          {texts.safetyNote && <p className="text-muted-foreground text-sm">{texts.safetyNote}</p>}
        </section>
      )}

      <div className="flex flex-col items-center gap-1 py-2">
        <p className="font-semibold text-5xl tabular-nums" role="timer" aria-live="off">
          {remaining !== undefined ? clock(remaining) : step ? formatMeasure(t, step.measure) : ''}
        </p>
        {paused && <p className="font-medium text-sm">{t('session.paused')}</p>}
      </div>

      {plan.discreetOnly && <p className="text-muted-foreground text-sm">{t('session.discreetOnly')}</p>}

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => act(isRest ? 'skip' : 'done')}>{t(isRest ? 'session.skipRest' : 'session.done')}</Button>
        <Button variant="outline" onClick={() => act('togglePause')}>
          {t(paused ? 'session.resume' : 'session.pause')}
        </Button>
        {!isRest && (
          <Button variant="outline" onClick={() => act('skip')}>
            {t('session.skipExercise')}
          </Button>
        )}
        <Button variant="ghost" onClick={onStop}>
          {t('session.stop')}
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">{t('session.shortcuts')}</p>
      <p className="text-muted-foreground text-xs">{t('session.stopIfItHurts')}</p>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </main>
  );
}
