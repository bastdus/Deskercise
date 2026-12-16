import { ChevronDown, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { readSettings } from '@/db/read/settings';
import { openSessionPage } from '@/platform/runtime';
import { Button } from '@/ui/components/ui/button';
import { useCommand } from '@/ui/hooks/use-command';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { cn } from '@/ui/lib/cn';
import { ACCENT_CLASSES } from '@/ui/library/format';
import { ProgramDetails } from '@/ui/library/ProgramDetails';
import { useLibrary } from '@/ui/library/use-library';
import { closeIfPopup } from '@/ui/surface';
import { ReminderControls } from './ReminderControls';

/**
 * Home: start the program now, the next reminder, and the program reminders use (D31). The
 * programs are a radio group: choosing one unfolds its description and exercises.
 */
export function HomeScreen() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const data = useLibrary();
  const openIn = useDbQuery(['settings'], async (store) => (await readSettings(store))?.reminders.openIn, []);
  const { run, error } = useCommand();
  // The card moves at once; the database read that follows the write confirms it.
  const [chosen, setChosen] = useState<string>();
  const activeIds = data?.activeIds;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new selection from the database replaces the guess.
  useEffect(() => setChosen(undefined), [activeIds]);

  const selected = chosen ?? data?.activeIds[0];
  const current = data?.programs.find((program) => program.id === selected);
  const programs = [...(data?.programs ?? [])].sort((a, b) =>
    localizeTexts(a, locale).name.localeCompare(localizeTexts(b, locale).name),
  );
  const select = async (id: string) => {
    setChosen(id);
    if (!(await run('program.select', { id }))) {
      setChosen(undefined);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <h1 className="sr-only">{t('nav.home')}</h1>
      <Button
        size="lg"
        className="h-12 text-base"
        disabled={!current}
        onClick={() => void openSessionPage(undefined, openIn ?? 'window').then(closeIfPopup)}
      >
        <Play aria-hidden="true" className="size-5" />
        <span className="truncate">
          {current ? t('home.start', { name: localizeTexts(current, locale).name }) : t('popup.breakNow')}
        </span>
      </Button>
      <ReminderControls />
      {data ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold">{t('home.title')}</legend>
          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          ) : null}
          {programs.map((program) => {
            const isSelected = program.id === selected;
            const detailsId = `program-${program.id}-details`;
            return (
              <label
                key={program.id}
                className={cn(
                  'flex cursor-pointer overflow-hidden rounded-xl border bg-card shadow-sm transition-colors hover:bg-accent/40',
                  'has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50',
                  isSelected && 'border-primary ring-1 ring-primary',
                )}
              >
                <input
                  type="radio"
                  name="current-program"
                  className="sr-only"
                  checked={isSelected}
                  aria-describedby={isSelected ? detailsId : undefined}
                  onChange={() => void select(program.id)}
                />
                <span aria-hidden="true" className={cn('w-1.5 shrink-0', ACCENT_CLASSES[program.accent])} />
                <span className="flex min-w-0 flex-1 flex-col gap-2 px-4 py-3">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{localizeTexts(program, locale).name}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        'size-4 shrink-0 text-muted-foreground transition-transform',
                        isSelected && 'rotate-180',
                      )}
                    />
                  </span>
                  {isSelected ? <ProgramDetails id={detailsId} program={program} data={data} /> : null}
                </span>
              </label>
            );
          })}
        </fieldset>
      ) : null}
    </div>
  );
}
