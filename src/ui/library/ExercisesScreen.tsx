import { Copy, Pencil, Plus, Share2, Trash2 } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { type ExerciseFilters, filterExercises, NO_FILTERS } from '@/core/library/filter';
import type { ExerciseRow } from '@/core/schemas/rows';
import { BODY_ZONES, DIFFICULTIES, POSITIONS } from '@/core/schemas/vocabulary';
import { ConfirmButton } from '@/ui/components/ConfirmButton';
import { Button } from '@/ui/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { navigate, routeHash } from '@/ui/router';
import { formatMeasure, originLabel } from './format';
import { useLibrary } from './use-library';

/** Create, edit, duplicate, share and delete exercises, with search and filters. */
export function ExercisesScreen() {
  const { t } = useTranslation();
  const data = useLibrary();
  if (!data) {
    return <p className="text-muted-foreground text-sm">{t('library.loading')}</p>;
  }
  return <ExerciseList exercises={data.exercises} />;
}

function ExerciseList({ exercises }: { exercises: ExerciseRow[] }) {
  const { t, i18n } = useTranslation();
  const { run, pending, error } = useCommand();
  const [filters, setFilters] = useState<ExerciseFilters>(NO_FILTERS);
  const ids = { search: useId(), zone: useId(), position: useId(), difficulty: useId() };
  const update = (patch: Partial<ExerciseFilters>) => setFilters((current) => ({ ...current, ...patch }));

  const shown = useMemo(
    () =>
      filterExercises(exercises, filters, i18n.language).sort((a, b) =>
        localizeTexts(a, i18n.language).name.localeCompare(localizeTexts(b, i18n.language).name),
      ),
    [exercises, filters, i18n.language],
  );

  return (
    <section aria-labelledby="exercises-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 id="exercises-title" className="font-semibold text-2xl tracking-tight">
            {t('library.exercises.title')}
          </h1>
          <p className="text-muted-foreground text-sm">{t('library.exercises.description')}</p>
        </div>
        <Button onClick={() => navigate({ screen: 'exercise', id: 'new' })}>
          <Plus aria-hidden="true" />
          {t('library.exercises.new')}
        </Button>
      </div>

      <search className="grid grid-cols-3 gap-3 rounded-xl border bg-card p-3 sm:p-4 lg:grid-cols-4">
        <Field id={ids.search} label={t('library.filters.search')} className="col-span-3 lg:col-span-4">
          <Input
            id={ids.search}
            type="search"
            value={filters.query}
            placeholder={t('library.filters.searchPlaceholder')}
            onChange={(event) => update({ query: event.target.value })}
          />
        </Field>
        <Field id={ids.zone} label={t('library.fields.bodyZone')}>
          <Select
            id={ids.zone}
            value={filters.zone}
            onChange={(event) => update({ zone: event.target.value as ExerciseFilters['zone'] })}
          >
            <option value="all">{t('library.filters.all')}</option>
            {BODY_ZONES.map((zone) => (
              <option key={zone} value={zone}>
                {t(`library.zones.${zone}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={ids.position} label={t('library.fields.position')}>
          <Select
            id={ids.position}
            value={filters.position}
            onChange={(event) => update({ position: event.target.value as ExerciseFilters['position'] })}
          >
            <option value="all">{t('library.filters.all')}</option>
            {POSITIONS.filter((position) => position !== 'either').map((position) => (
              <option key={position} value={position}>
                {t(`library.positions.${position}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={ids.difficulty} label={t('library.fields.difficulty')}>
          <Select
            id={ids.difficulty}
            value={String(filters.difficulty)}
            onChange={(event) => {
              const value = event.target.value;
              update({ difficulty: value === 'all' ? 'all' : (Number(value) as 1 | 2 | 3) });
            }}
          >
            <option value="all">{t('library.filters.all')}</option>
            {DIFFICULTIES.map((difficulty) => (
              <option key={difficulty} value={difficulty}>
                {t(`library.difficulties.${difficulty}`)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="col-span-3 flex items-end lg:col-span-1 lg:pb-2">
          <Checkbox
            label={t('library.filters.discreetOnly')}
            checked={filters.discreetOnly}
            onChange={(event) => update({ discreetOnly: event.target.checked })}
          />
        </div>
      </search>

      <p aria-live="polite" className="text-muted-foreground text-sm">
        {t('library.exercises.count', { count: shown.length })}
      </p>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y rounded-xl border bg-card">
        {shown.map((exercise) => {
          const name = localizeTexts(exercise, i18n.language).name;
          return (
            <li key={exercise.id} className="flex items-center gap-3 px-4 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate font-medium" title={name}>
                  {name}
                </span>
                <span className="truncate text-muted-foreground text-xs">
                  {[
                    t(`library.zones.${exercise.bodyZone}`),
                    formatMeasure(t, exercise.measure, exercise.perSide),
                    t(`library.difficulties.${exercise.difficulty}`),
                    t(`library.positions.${exercise.position}`),
                    exercise.discreet ? t('library.fields.discreet') : undefined,
                    originLabel(t, exercise.origin),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button asChild size="sm" variant="outline">
                  <a
                    href={routeHash({ screen: 'exercise', id: exercise.id })}
                    aria-label={t('library.editNamed', { name })}
                    title={t('library.edit')}
                  >
                    <Pencil aria-hidden="true" />
                    <span className="max-md:sr-only">{t('library.edit')}</span>
                  </a>
                </Button>
                <Button asChild size="sm" variant="ghost">
                  <a
                    href={routeHash({ screen: 'exercise', id: 'new', copyOf: exercise.id })}
                    aria-label={t('library.duplicateNamed', { name })}
                    title={t('library.duplicate')}
                  >
                    <Copy aria-hidden="true" />
                    <span className="max-md:sr-only">{t('library.duplicate')}</span>
                  </a>
                </Button>
                <Button asChild size="sm" variant="ghost">
                  <a
                    href={routeHash({ screen: 'share', exercise: exercise.id })}
                    aria-label={t('library.shareNamed', { name })}
                    title={t('library.share')}
                  >
                    <Share2 aria-hidden="true" />
                    <span className="max-md:sr-only">{t('library.share')}</span>
                  </a>
                </Button>
                <ConfirmButton
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  confirmLabel={t('library.confirmDelete')}
                  aria-label={t('library.deleteNamed', { name })}
                  title={t('library.delete')}
                  onConfirm={() => void run('exercise.delete', { id: exercise.id })}
                >
                  <Trash2 aria-hidden="true" />
                  <span className="max-md:sr-only">{t('library.delete')}</span>
                </ConfirmButton>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
