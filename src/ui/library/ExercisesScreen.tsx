import { ArrowLeft, ChevronDown, EyeOff, type LucideIcon, PersonStanding, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { compareNames, type ExerciseFilters, filterExercises, NO_FILTERS } from '@/core/library/filter';
import type { ExerciseRow } from '@/core/schemas/rows';
import { BODY_ZONES } from '@/core/schemas/vocabulary';
import { Button } from '@/ui/components/ui/button';
import { Input, Select } from '@/ui/components/ui/field';
import { useShareFile } from '@/ui/exchange/use-share-file';
import { useCommand } from '@/ui/hooks/use-command';
import { navigate, routeHash } from '@/ui/router';
import { ExerciseDetails } from './ExerciseDetails';
import { LibraryRow } from './LibraryRow';
import { useLibrary } from './use-library';
import { useToggleSet } from './use-toggle-set';

/** A filter as a small select with an icon; with nothing chosen it shows its own name. */
function IconSelect({
  icon: Icon,
  label,
  value,
  options,
  onChange,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  options: [value: string, label: string][];
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <Icon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
      />
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-1.5 size-3 -translate-y-1/2 text-muted-foreground"
      />
      <Select
        aria-label={label}
        title={label}
        className="h-9 appearance-none truncate pr-[18px] pl-6 text-xs"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="all">{label}</option>
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </Select>
    </div>
  );
}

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
  const { share, notice } = useShareFile();
  const [open, toggle] = useToggleSet();
  const [filters, setFilters] = useState<ExerciseFilters>(NO_FILTERS);
  const update = (patch: Partial<ExerciseFilters>) => setFilters((current) => ({ ...current, ...patch }));

  const shown = useMemo(
    () =>
      filterExercises(exercises, filters, i18n.language).sort((a, b) =>
        compareNames(localizeTexts(a, i18n.language).name, localizeTexts(b, i18n.language).name, i18n.language),
      ),
    [exercises, filters, i18n.language],
  );

  return (
    <section aria-labelledby="exercises-title" className="flex flex-col gap-4">
      <a
        href={routeHash({ screen: 'programs' })}
        className="inline-flex items-center gap-1 text-muted-foreground text-sm hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {t('library.backToPrograms')}
      </a>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 id="exercises-title" className="font-semibold text-2xl tracking-tight">
            {t('library.exercises.title')}
          </h1>
        </div>
        <Button onClick={() => navigate({ screen: 'exercise', id: 'new' })}>
          <Plus aria-hidden="true" />
          {t('library.exercises.new')}
        </Button>
      </div>

      <search className="flex flex-col gap-2 rounded-xl border bg-card p-2">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            className="h-9 pl-8"
            aria-label={t('library.filters.search')}
            value={filters.query}
            placeholder={t('library.filters.searchPlaceholder')}
            onChange={(event) => update({ query: event.target.value })}
          />
        </div>
        <div className="flex gap-2">
          <IconSelect
            icon={PersonStanding}
            label={t('library.filters.zone')}
            value={filters.zone}
            onChange={(value) => update({ zone: value as ExerciseFilters['zone'] })}
            options={BODY_ZONES.map((zone) => [zone, t(`library.zones.${zone}`)])}
          />
          <Button
            variant={filters.discreetOnly ? 'secondary' : 'outline'}
            className="h-9 shrink-0"
            aria-pressed={filters.discreetOnly}
            title={t('library.filters.discreetOnly')}
            onClick={() => update({ discreetOnly: !filters.discreetOnly })}
          >
            <EyeOff aria-hidden="true" />
            {t('library.filters.discreet')}
          </Button>
        </div>
      </search>

      <p aria-live="polite" className="text-muted-foreground text-sm">
        {t('library.exercises.count', { count: shown.length })}
      </p>
      {notice}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {shown.map((exercise) => (
          <LibraryRow
            key={exercise.id}
            id={exercise.id}
            name={localizeTexts(exercise, i18n.language).name}
            open={open.has(exercise.id)}
            onToggle={() => toggle(exercise.id)}
            actions={{
              edit: { screen: 'exercise', id: exercise.id },
              duplicate: { screen: 'exercise', id: 'new', copyOf: exercise.id },
              onShare: () => share({ exercise }),
              onDelete: () => void run('exercise.delete', { id: exercise.id }),
              deleting: pending,
            }}
          >
            <ExerciseDetails exercise={exercise} />
          </LibraryRow>
        ))}
      </ul>
    </section>
  );
}
