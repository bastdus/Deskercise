import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts, withLocalizedTexts } from '@/core/i18n/content';
import { exerciseSeconds, programSeconds } from '@/core/library/duration';
import type { Program } from '@/core/schemas/library';
import type { ProgramRow } from '@/core/schemas/rows';
import { ACCENTS, type Accent, MAX_PROGRAM_STEPS, REST_SECONDS, TEXT_LIMITS } from '@/core/schemas/vocabulary';
import { Button } from '@/ui/components/ui/button';
import { Field, Input, Select, Textarea } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { cn } from '@/ui/lib/cn';
import { navigate, routeHash } from '@/ui/router';
import { EditorLayout, MissingItem } from './EditorLayout';
import { ACCENT_CLASSES, formatLength, formatMeasure } from './format';
import { useDraft } from './use-draft';
import { type LibraryData, useLibrary } from './use-library';

type Step = Program['steps'][number] & { key: number };

interface ProgramForm {
  name: string;
  description: string;
  accent: Accent;
  restSeconds: number;
  steps: Step[];
}

let nextKey = 0;
const keyed = (steps: Program['steps']): Step[] => steps.map((step) => ({ ...step, key: ++nextKey }));

function formOf(program: Program, locale: string): ProgramForm {
  const texts = localizeTexts(program, locale);
  return {
    name: texts.name,
    description: texts.description ?? '',
    accent: program.accent,
    restSeconds: program.restSeconds,
    steps: keyed(program.steps),
  };
}

export function ProgramEditorScreen({ id, copyOf }: { id: string; copyOf?: string }) {
  const { t } = useTranslation();
  const data = useLibrary();
  if (!data) {
    return <p className="text-muted-foreground text-sm">{t('library.loading')}</p>;
  }
  const byId = new Map(data.programs.map((program) => [program.id, program]));
  const existing = id === 'new' ? undefined : byId.get(id);
  const source = copyOf ? byId.get(copyOf) : undefined;
  const route = routeHash({ screen: 'program', id, copyOf });
  if ((id !== 'new' && !existing) || (copyOf && !source)) {
    return <MissingItem kind="programs" route={route} />;
  }
  return <ProgramEditor key={route} route={route} data={data} existing={existing} source={source} />;
}

function ProgramEditor({
  route,
  data,
  existing,
  source,
}: {
  route: string;
  data: LibraryData;
  existing?: ProgramRow;
  source?: ProgramRow;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const { run, pending, error } = useCommand();
  const {
    value: form,
    setValue: setForm,
    restored,
  } = useDraft<ProgramForm>(route, () => {
    if (existing) {
      return formOf(existing, locale);
    }
    if (source) {
      const copy = formOf(source, locale);
      return { ...copy, name: t('library.copyName', { name: copy.name }).slice(0, TEXT_LIMITS.name) };
    }
    return { name: '', description: '', accent: 'green', restSeconds: 5, steps: [] };
  });
  const set = (patch: Partial<ProgramForm>) => setForm((current) => ({ ...current, ...patch }));
  const id = useId();
  const field = (name: string) => `${id}-${name}`;
  const nameOf = (exerciseId: string) => {
    const exercise = data.exercisesById.get(exerciseId);
    return exercise ? localizeTexts(exercise, locale).name : '';
  };

  const choices = useMemo(
    () =>
      data.exercises
        .filter((exercise) => exercise.deletedAt === undefined)
        .map((exercise) => ({ id: exercise.id, name: localizeTexts(exercise, locale).name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data.exercises, locale],
  );
  const [toAdd, setToAdd] = useState('');
  const full = form.steps.length >= MAX_PROGRAM_STEPS;

  const move = (index: number, offset: -1 | 1, action: string) => {
    const steps = [...form.steps];
    const [step] = steps.splice(index, 1);
    if (!step) {
      return;
    }
    steps.splice(index + offset, 0, step);
    set({ steps });
    // Keep the keyboard on the moved step; fall back to the other arrow at the ends.
    requestAnimationFrame(() => {
      const row = document.querySelector(`[data-step-key="${step.key}"]`);
      const target = row?.querySelector<HTMLButtonElement>(`[data-action="${action}"]:not(:disabled)`);
      (target ?? row?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();
    });
  };

  const save = async () => {
    const texts = { name: form.name.trim(), description: form.description.trim() };
    const located: Pick<ProgramRow, 'name' | 'description' | 'translations'> = existing
      ? withLocalizedTexts(existing, locale, texts)
      : texts;
    const draft = {
      name: located.name,
      ...(located.description ? { description: located.description } : {}),
      ...(located.translations ? { translations: located.translations } : {}),
      steps: form.steps.map(({ key: _key, ...step }) => step),
      restSeconds: form.restSeconds,
      accent: form.accent,
      tags: existing?.tags ?? source?.tags ?? [],
    };
    const result = await run('program.save', existing ? { id: existing.id, program: draft } : { program: draft });
    if (result) {
      navigate({ screen: 'programs' });
    }
  };

  const title = existing
    ? t('library.programEditor.editTitle')
    : source
      ? t('library.programEditor.copyTitle')
      : t('library.programEditor.newTitle');
  const missingSteps = form.steps.some((step) => {
    const exercise = data.exercisesById.get(step.exerciseId);
    return !exercise || exercise.deletedAt !== undefined;
  });

  return (
    <EditorLayout
      kind="programs"
      title={title}
      notice={existing?.origin === 'builtin' ? t('library.builtinNotice') : undefined}
      restored={restored}
      error={error}
      pending={pending}
      onSubmit={() => void save()}
    >
      <Field id={field('name')} label={t('library.fields.name')}>
        <Input
          id={field('name')}
          required
          maxLength={TEXT_LIMITS.name}
          value={form.name}
          onChange={(event) => set({ name: event.target.value })}
        />
      </Field>
      <Field id={field('description')} label={t('library.fields.description')}>
        <Textarea
          id={field('description')}
          className="min-h-16"
          maxLength={TEXT_LIMITS.description}
          value={form.description}
          onChange={(event) => set({ description: event.target.value })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={field('rest')} label={t('library.fields.restSeconds')}>
          <Input
            id={field('rest')}
            type="number"
            required
            min={REST_SECONDS.min}
            max={REST_SECONDS.max}
            value={form.restSeconds}
            onChange={(event) => set({ restSeconds: event.target.valueAsNumber })}
          />
        </Field>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 font-medium text-sm">{t('library.fields.accent')}</legend>
          <div className="flex flex-wrap gap-2">
            {ACCENTS.map((accent) => (
              <label key={accent} className="cursor-pointer">
                <input
                  type="radio"
                  name={field('accent')}
                  value={accent}
                  checked={form.accent === accent}
                  onChange={() => set({ accent })}
                  className="peer sr-only"
                />
                <span
                  className={cn(
                    'block size-7 rounded-full ring-offset-2 ring-offset-card peer-checked:ring-2 peer-checked:ring-foreground peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50',
                    ACCENT_CLASSES[accent],
                  )}
                />
                <span className="sr-only">{t(`library.accents.${accent}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <section aria-labelledby={field('steps')} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id={field('steps')} className="font-medium text-sm">
            {t('library.fields.steps', { count: form.steps.length, max: MAX_PROGRAM_STEPS })}
          </h2>
          <p aria-live="polite" className="text-muted-foreground text-xs">
            {t('library.programEditor.length', {
              length: formatLength(t, programSeconds(form, data.exercisesById)),
            })}
          </p>
        </div>
        {form.steps.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('library.programEditor.noSteps')}</p>
        ) : (
          <ol className="flex flex-col divide-y rounded-lg border">
            {form.steps.map((step, index) => {
              const exercise = data.exercisesById.get(step.exerciseId);
              const gone = !exercise || exercise.deletedAt !== undefined;
              const name = nameOf(step.exerciseId) || t('library.programEditor.unknownExercise');
              return (
                <li key={step.key} data-step-key={step.key} className="flex items-center gap-3 px-3 py-2">
                  <span className="w-6 text-right text-muted-foreground text-xs tabular-nums">{index + 1}</span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className={cn('truncate text-sm', gone && 'text-destructive')}>
                      {name}
                      {gone ? ` (${t('library.programEditor.deleted')})` : null}
                    </span>
                    {exercise ? (
                      <span className="text-muted-foreground text-xs">
                        {formatMeasure(t, step.measure ?? exercise.measure, exercise.perSide)}
                        {step.measure ? ` · ${t('library.programEditor.custom')}` : null}
                        {(step.measure ?? exercise.measure).kind === 'reps' || exercise.perSide
                          ? ` · ${formatLength(t, exerciseSeconds(exercise, step.measure))}`
                          : null}
                      </span>
                    ) : null}
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    data-action="up"
                    disabled={index === 0}
                    aria-label={t('library.programEditor.moveUp', { name, position: index + 1 })}
                    onClick={() => move(index, -1, 'up')}
                  >
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    data-action="down"
                    disabled={index === form.steps.length - 1}
                    aria-label={t('library.programEditor.moveDown', { name, position: index + 1 })}
                    onClick={() => move(index, 1, 'down')}
                  >
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={t('library.programEditor.remove', { name, position: index + 1 })}
                    onClick={() => set({ steps: form.steps.filter((item) => item.key !== step.key) })}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ol>
        )}
        {missingSteps ? <p className="text-destructive text-sm">{t('library.programEditor.missingSteps')}</p> : null}
        <div className="flex flex-wrap items-end gap-2">
          <Field id={field('add')} label={t('library.programEditor.addLabel')} className="min-w-56 flex-1">
            <Select id={field('add')} value={toAdd} disabled={full} onChange={(event) => setToAdd(event.target.value)}>
              <option value="">{t('library.programEditor.choose')}</option>
              {choices.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button
            variant="outline"
            disabled={!toAdd || full}
            onClick={() => {
              set({ steps: [...form.steps, ...keyed([{ exerciseId: toAdd }])] });
              setToAdd('');
            }}
          >
            <Plus aria-hidden="true" />
            {t('library.programEditor.add')}
          </Button>
        </div>
      </section>
    </EditorLayout>
  );
}
