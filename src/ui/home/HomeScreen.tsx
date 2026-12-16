import { CircleCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { programSeconds } from '@/core/library/duration';
import { useCommand } from '@/ui/hooks/use-command';
import { cn } from '@/ui/lib/cn';
import { ACCENT_CLASSES, formatLength } from '@/ui/library/format';
import { useLibrary } from '@/ui/library/use-library';
import { routeHash } from '@/ui/router';
import { TodayPanel } from './TodayPanel';

const PREVIEWED_STEPS = 4;

/**
 * Home: today at a glance, then the programs as cards, and the one reminders use (D31). The cards are a radio group, so
 * arrow keys move the choice and screen readers announce "1 of 5, selected".
 */
export function HomeScreen() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const data = useLibrary();
  const { run, error } = useCommand();
  // The card moves at once; the database read that follows the write confirms it.
  const [chosen, setChosen] = useState<string>();
  const activeIds = data?.activeIds;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new selection from the database replaces the guess.
  useEffect(() => setChosen(undefined), [activeIds]);

  if (!data) {
    return (
      <div className="flex flex-col gap-6">
        <TodayPanel />
      </div>
    );
  }
  const selected = chosen ?? data.activeIds[0];
  const programs = [...data.programs].sort((a, b) =>
    localizeTexts(a, locale).name.localeCompare(localizeTexts(b, locale).name),
  );
  const select = async (id: string) => {
    setChosen(id);
    if (!(await run('program.select', { id }))) {
      setChosen(undefined);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <TodayPanel />
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold text-lg tracking-tight">{t('home.title')}</h2>
        <p className="text-muted-foreground text-sm">{t('home.description')}</p>
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="sr-only">{t('home.title')}</legend>
        {programs.map((program) => {
          const texts = localizeTexts(program, locale);
          const isSelected = program.id === selected;
          const steps = program.steps.map((step) => {
            const exercise = data.exercisesById.get(step.exerciseId);
            return exercise ? localizeTexts(exercise, locale).name : '';
          });
          const descriptionId = `program-${program.id}-details`;
          return (
            <label
              key={program.id}
              className={cn(
                'relative flex cursor-pointer overflow-hidden rounded-xl border bg-card shadow-sm transition-colors hover:bg-accent/40',
                'has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50',
                isSelected && 'border-primary ring-1 ring-primary',
              )}
            >
              <input
                type="radio"
                name="current-program"
                className="sr-only"
                checked={isSelected}
                aria-describedby={descriptionId}
                onChange={() => void select(program.id)}
              />
              <span aria-hidden="true" className={cn('w-1.5 shrink-0', ACCENT_CLASSES[program.accent])} />
              <span className="flex min-w-0 flex-1 flex-col gap-2 p-4">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium leading-tight">{texts.name}</span>
                  {isSelected ? (
                    <span className="inline-flex shrink-0 items-center gap-1 font-medium text-primary text-xs">
                      <CircleCheck aria-hidden="true" className="size-4" />
                      {t('home.current')}
                    </span>
                  ) : null}
                </span>
                <span id={descriptionId} className="flex flex-col gap-2">
                  <span className="text-muted-foreground text-xs">
                    {t('library.programs.summary', {
                      count: program.steps.length,
                      length: formatLength(t, programSeconds(program, data.exercisesById)),
                    })}
                  </span>
                  {texts.description ? (
                    <span className="text-muted-foreground text-sm">{texts.description}</span>
                  ) : null}
                  <span className="truncate text-muted-foreground text-xs">
                    {steps.slice(0, PREVIEWED_STEPS).filter(Boolean).join(' · ')}
                    {steps.length > PREVIEWED_STEPS
                      ? ` ${t('home.more', { count: steps.length - PREVIEWED_STEPS })}`
                      : null}
                  </span>
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <p className="text-muted-foreground text-sm">
        <a href={routeHash({ screen: 'programs' })} className="font-medium text-primary hover:underline">
          {t('home.manage')}
        </a>
      </p>
    </div>
  );
}
