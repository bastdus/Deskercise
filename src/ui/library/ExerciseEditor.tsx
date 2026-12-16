import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts, withLocalizedTexts } from '@/core/i18n/content';
import type { Exercise } from '@/core/schemas/library';
import type { Measure } from '@/core/schemas/primitives';
import type { ExerciseRow } from '@/core/schemas/rows';
import { BODY_ZONES, type BodyZone, MAX_ZONES, MEASURE_LIMITS, TEXT_LIMITS } from '@/core/schemas/vocabulary';
import { Checkbox, Field, Input, Select, Textarea } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { navigate, routeHash } from '@/ui/router';
import { EditorLayout, MissingItem } from './EditorLayout';
import { useDraft } from './use-draft';
import { type LibraryData, useLibrary } from './use-library';

interface ExerciseForm {
  name: string;
  instructions: string;
  measureKind: Measure['kind'];
  seconds: number;
  reps: number;
  secondsPerRep: number;
  zones: BodyZone[];
  discreet: boolean;
}

const EMPTY: ExerciseForm = {
  name: '',
  instructions: '',
  measureKind: 'duration',
  seconds: 30,
  reps: 10,
  secondsPerRep: 3,
  zones: ['neck'],
  discreet: true,
};

function formOf(exercise: Exercise, locale: string): ExerciseForm {
  const texts = localizeTexts(exercise, locale);
  return {
    name: texts.name,
    instructions: texts.instructions,
    measureKind: exercise.measure.kind,
    seconds: exercise.measure.kind === 'duration' ? exercise.measure.seconds : EMPTY.seconds,
    reps: exercise.measure.kind === 'reps' ? exercise.measure.reps : EMPTY.reps,
    secondsPerRep: exercise.measure.kind === 'reps' ? exercise.measure.secondsPerRep : EMPTY.secondsPerRep,
    zones: exercise.zones,
    discreet: exercise.discreet,
  };
}

/** The draft to save. Edited texts go to the displayed language (docs/DECISIONS.md D28). */
function draftOf(form: ExerciseForm, existing: ExerciseRow | undefined, locale: string) {
  const texts = { name: form.name.trim(), instructions: form.instructions.trim() };
  const measure: Measure =
    form.measureKind === 'duration'
      ? { kind: 'duration', seconds: form.seconds }
      : { kind: 'reps', reps: form.reps, secondsPerRep: form.secondsPerRep };
  // A new exercise or a copy starts in the language it is written in, without translations.
  const located: Pick<ExerciseRow, 'name' | 'instructions' | 'translations'> = existing
    ? withLocalizedTexts(existing, locale, texts)
    : texts;
  return {
    name: located.name,
    instructions: located.instructions,
    ...(located.translations ? { translations: located.translations } : {}),
    measure,
    zones: form.zones,
    discreet: form.discreet,
  };
}

function toggle<T>(values: readonly T[], value: T, on: boolean): T[] {
  return on ? [...values.filter((item) => item !== value), value] : values.filter((item) => item !== value);
}

export function ExerciseEditorScreen({ id, copyOf }: { id: string; copyOf?: string }) {
  const { t } = useTranslation();
  const data = useLibrary();
  if (!data) {
    return <p className="text-muted-foreground text-sm">{t('library.loading')}</p>;
  }
  const route = routeHash({ screen: 'exercise', id, copyOf });
  const existing = id === 'new' ? undefined : data.exercisesById.get(id);
  const source = copyOf ? data.exercisesById.get(copyOf) : undefined;
  if ((id !== 'new' && (!existing || existing.deletedAt !== undefined)) || (copyOf && !source)) {
    return <MissingItem kind="exercises" route={route} />;
  }
  return <ExerciseEditor key={route} route={route} data={data} existing={existing} source={source} />;
}

function ExerciseEditor({
  route,
  existing,
  source,
}: {
  route: string;
  data: LibraryData;
  existing?: ExerciseRow;
  source?: ExerciseRow;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const { run, pending, error } = useCommand();
  const {
    value: form,
    setValue: setForm,
    restored,
  } = useDraft<ExerciseForm>(route, () => {
    if (existing) {
      return formOf(existing, locale);
    }
    if (source) {
      const copy = formOf(source, locale);
      return { ...copy, name: t('library.copyName', { name: copy.name }).slice(0, TEXT_LIMITS.name) };
    }
    return EMPTY;
  });
  const set = (patch: Partial<ExerciseForm>) => setForm((current) => ({ ...current, ...patch }));
  const id = useId();
  const field = (name: string) => `${id}-${name}`;

  const title = existing
    ? t('library.exerciseEditor.editTitle')
    : source
      ? t('library.exerciseEditor.copyTitle')
      : t('library.exerciseEditor.newTitle');
  const notice = existing?.origin === 'builtin' ? t('library.builtinNotice') : undefined;

  const save = async () => {
    const draft = draftOf(form, existing, locale);
    const result = await run('exercise.save', existing ? { id: existing.id, exercise: draft } : { exercise: draft });
    if (result) {
      navigate({ screen: 'exercises' });
    }
  };

  return (
    <EditorLayout
      kind="exercises"
      title={title}
      notice={notice}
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
      <Field
        id={field('instructions')}
        label={t('library.fields.instructions')}
        hint={t('library.fields.instructionsHint')}
      >
        <Textarea
          id={field('instructions')}
          required
          maxLength={TEXT_LIMITS.instructions}
          value={form.instructions}
          aria-describedby={`${field('instructions')}-hint`}
          onChange={(event) => set({ instructions: event.target.value })}
        />
      </Field>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 font-medium text-sm">{t('library.fields.measure')}</legend>
        <Field id={field('kind')} label={t('library.fields.measureKind')}>
          <Select
            id={field('kind')}
            value={form.measureKind}
            onChange={(event) => set({ measureKind: event.target.value as Measure['kind'] })}
          >
            <option value="duration">{t('library.measureKinds.duration')}</option>
            <option value="reps">{t('library.measureKinds.reps')}</option>
          </Select>
        </Field>
        {form.measureKind === 'duration' ? (
          <Field id={field('seconds')} label={t('library.fields.seconds')}>
            <Input
              id={field('seconds')}
              type="number"
              required
              min={MEASURE_LIMITS.seconds.min}
              max={MEASURE_LIMITS.seconds.max}
              value={form.seconds}
              onChange={(event) => set({ seconds: event.target.valueAsNumber })}
            />
          </Field>
        ) : (
          <>
            <Field id={field('reps')} label={t('library.fields.reps')}>
              <Input
                id={field('reps')}
                type="number"
                required
                min={MEASURE_LIMITS.reps.min}
                max={MEASURE_LIMITS.reps.max}
                value={form.reps}
                onChange={(event) => set({ reps: event.target.valueAsNumber })}
              />
            </Field>
            <Field id={field('perRep')} label={t('library.fields.secondsPerRep')}>
              <Input
                id={field('perRep')}
                type="number"
                required
                min={MEASURE_LIMITS.secondsPerRep.min}
                max={MEASURE_LIMITS.secondsPerRep.max}
                value={form.secondsPerRep}
                onChange={(event) => set({ secondsPerRep: event.target.valueAsNumber })}
              />
            </Field>
          </>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium text-sm">{t('library.fields.zones')}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {BODY_ZONES.map((zone) => {
            const checked = form.zones.includes(zone);
            return (
              <Checkbox
                key={zone}
                label={t(`library.zones.${zone}`)}
                checked={checked}
                // At least one zone, at most MAX_ZONES.
                disabled={checked ? form.zones.length <= 1 : form.zones.length >= MAX_ZONES}
                onChange={(event) => set({ zones: toggle(form.zones, zone, event.target.checked) })}
              />
            );
          })}
        </div>
      </fieldset>

      <Checkbox
        label={t('library.fields.discreetLong')}
        checked={form.discreet}
        onChange={(event) => set({ discreet: event.target.checked })}
      />
    </EditorLayout>
  );
}
