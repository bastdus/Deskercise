import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts, withLocalizedTexts } from '@/core/i18n/content';
import type { Exercise } from '@/core/schemas/library';
import type { Measure } from '@/core/schemas/primitives';
import type { ExerciseRow } from '@/core/schemas/rows';
import {
  BODY_ZONES,
  type BodyZone,
  DIFFICULTIES,
  type Difficulty,
  EQUIPMENT,
  type Equipment,
  MAX_SECONDARY_ZONES,
  MAX_TAGS,
  MEASURE_LIMITS,
  POSITIONS,
  type Position,
  TEXT_LIMITS,
} from '@/core/schemas/vocabulary';
import { Checkbox, Field, Input, Select, Textarea } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { navigate, routeHash } from '@/ui/router';
import { EditorLayout, MissingItem } from './EditorLayout';
import { parseTags } from './format';
import { useDraft } from './use-draft';
import { type LibraryData, useLibrary } from './use-library';

interface ExerciseForm {
  name: string;
  instructions: string;
  safetyNote: string;
  measureKind: Measure['kind'];
  seconds: number;
  reps: number;
  secondsPerRep: number;
  perSide: boolean;
  difficulty: Difficulty;
  bodyZone: BodyZone;
  secondaryZones: BodyZone[];
  position: Position;
  discreet: boolean;
  equipment: Equipment[];
  tags: string;
}

const EMPTY: ExerciseForm = {
  name: '',
  instructions: '',
  safetyNote: '',
  measureKind: 'duration',
  seconds: 30,
  reps: 10,
  secondsPerRep: 3,
  perSide: false,
  difficulty: 1,
  bodyZone: 'neck',
  secondaryZones: [],
  position: 'seated',
  discreet: true,
  equipment: [],
  tags: '',
};

function formOf(exercise: Exercise, locale: string): ExerciseForm {
  const texts = localizeTexts(exercise, locale);
  return {
    name: texts.name,
    instructions: texts.instructions,
    safetyNote: texts.safetyNote ?? '',
    measureKind: exercise.measure.kind,
    seconds: exercise.measure.kind === 'duration' ? exercise.measure.seconds : EMPTY.seconds,
    reps: exercise.measure.kind === 'reps' ? exercise.measure.reps : EMPTY.reps,
    secondsPerRep: exercise.measure.kind === 'reps' ? exercise.measure.secondsPerRep : EMPTY.secondsPerRep,
    perSide: exercise.perSide,
    difficulty: exercise.difficulty,
    bodyZone: exercise.bodyZone,
    secondaryZones: exercise.secondaryZones,
    position: exercise.position,
    discreet: exercise.discreet,
    equipment: exercise.equipment,
    tags: exercise.tags.join(', '),
  };
}

/** The draft to save. Edited texts go to the displayed language (docs/DECISIONS.md D28). */
function draftOf(form: ExerciseForm, existing: ExerciseRow | undefined, locale: string) {
  const texts = { name: form.name.trim(), instructions: form.instructions.trim(), safetyNote: form.safetyNote.trim() };
  const measure: Measure =
    form.measureKind === 'duration'
      ? { kind: 'duration', seconds: form.seconds }
      : { kind: 'reps', reps: form.reps, secondsPerRep: form.secondsPerRep };
  // A new exercise or a copy starts in the language it is written in, without translations.
  const located: Pick<ExerciseRow, 'name' | 'instructions' | 'safetyNote' | 'translations'> = existing
    ? withLocalizedTexts(existing, locale, texts)
    : texts;
  return {
    name: located.name,
    instructions: located.instructions,
    ...(located.safetyNote ? { safetyNote: located.safetyNote } : {}),
    ...(located.translations ? { translations: located.translations } : {}),
    measure,
    perSide: form.perSide,
    difficulty: form.difficulty,
    bodyZone: form.bodyZone,
    secondaryZones: form.secondaryZones.filter((zone) => zone !== form.bodyZone),
    discreet: form.discreet,
    position: form.position,
    equipment: form.equipment,
    tags: parseTags(form.tags, MAX_TAGS),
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
      <Field id={field('safety')} label={t('library.fields.safetyNote')}>
        <Input
          id={field('safety')}
          maxLength={TEXT_LIMITS.safetyNote}
          value={form.safetyNote}
          onChange={(event) => set({ safetyNote: event.target.value })}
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
        <Checkbox
          className="sm:col-span-3"
          label={t('library.fields.perSide')}
          checked={form.perSide}
          onChange={(event) => set({ perSide: event.target.checked })}
        />
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field id={field('zone')} label={t('library.fields.bodyZone')}>
          <Select
            id={field('zone')}
            value={form.bodyZone}
            onChange={(event) => set({ bodyZone: event.target.value as BodyZone })}
          >
            {BODY_ZONES.map((zone) => (
              <option key={zone} value={zone}>
                {t(`library.zones.${zone}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={field('position')} label={t('library.fields.position')}>
          <Select
            id={field('position')}
            value={form.position}
            onChange={(event) => set({ position: event.target.value as Position })}
          >
            {POSITIONS.map((position) => (
              <option key={position} value={position}>
                {t(`library.positions.${position}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={field('difficulty')} label={t('library.fields.difficulty')}>
          <Select
            id={field('difficulty')}
            value={form.difficulty}
            onChange={(event) => set({ difficulty: Number(event.target.value) as Difficulty })}
          >
            {DIFFICULTIES.map((difficulty) => (
              <option key={difficulty} value={difficulty}>
                {t(`library.difficulties.${difficulty}`)}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium text-sm">
          {t('library.fields.secondaryZones', { max: MAX_SECONDARY_ZONES })}
        </legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {BODY_ZONES.filter((zone) => zone !== form.bodyZone).map((zone) => {
            const checked = form.secondaryZones.includes(zone);
            return (
              <Checkbox
                key={zone}
                label={t(`library.zones.${zone}`)}
                checked={checked}
                disabled={
                  !checked && form.secondaryZones.filter((item) => item !== form.bodyZone).length >= MAX_SECONDARY_ZONES
                }
                onChange={(event) => set({ secondaryZones: toggle(form.secondaryZones, zone, event.target.checked) })}
              />
            );
          })}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium text-sm">{t('library.fields.equipment')}</legend>
        <div className="flex flex-wrap gap-4">
          {EQUIPMENT.map((item) => (
            <Checkbox
              key={item}
              label={t(`library.equipment.${item}`)}
              checked={form.equipment.includes(item)}
              onChange={(event) => set({ equipment: toggle(form.equipment, item, event.target.checked) })}
            />
          ))}
        </div>
      </fieldset>

      <Checkbox
        label={t('library.fields.discreetLong')}
        checked={form.discreet}
        onChange={(event) => set({ discreet: event.target.checked })}
      />

      <Field id={field('tags')} label={t('library.fields.tags')} hint={t('library.fields.tagsHint', { max: MAX_TAGS })}>
        <Input
          id={field('tags')}
          value={form.tags}
          aria-describedby={`${field('tags')}-hint`}
          onChange={(event) => set({ tags: event.target.value })}
        />
      </Field>
    </EditorLayout>
  );
}
