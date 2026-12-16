import { ChevronDown, CircleCheck, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { compareNames } from '@/core/library/filter';
import { readSettings } from '@/db/read/settings';
import { openSessionPage } from '@/platform/runtime';
import { Button } from '@/ui/components/ui/button';
import { useCommand } from '@/ui/hooks/use-command';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { cn } from '@/ui/lib/cn';
import { ACCENT_CLASSES } from '@/ui/library/format';
import { ProgramDetails } from '@/ui/library/ProgramDetails';
import { useLibrary } from '@/ui/library/use-library';
import { useToggleSet } from '@/ui/library/use-toggle-set';
import { closeIfPopup } from '@/ui/surface';
import { ProfileSummary } from './ProfileSummary';
import { ReminderControls } from './ReminderControls';

/**
 * Home: today at a glance, the next reminder, and the program reminders use (D31), with a
 * button to start it now. The programs are a radio group; each one's arrow unfolds it.
 */
export function HomeScreen() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const data = useLibrary();
  const openIn = useDbQuery(['settings'], async (store) => (await readSettings(store))?.reminders.openIn, []);
  const { run, error } = useCommand();
  const [open, toggle] = useToggleSet();
  // The card moves at once; the database read that follows the write confirms it.
  const [chosen, setChosen] = useState<string>();
  const activeIds = data?.activeIds;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new selection from the database replaces the guess.
  useEffect(() => setChosen(undefined), [activeIds]);

  const selected = chosen ?? data?.activeIds[0];
  const programs = [...(data?.programs ?? [])].sort((a, b) =>
    compareNames(localizeTexts(a, locale).name, localizeTexts(b, locale).name, locale),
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
      <ProfileSummary />
      <ReminderControls />
      {data ? (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 font-semibold">{t('home.title')}</legend>
          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          ) : null}
          {programs.map((program) => {
            const isSelected = program.id === selected;
            const detailsId = `program-${program.id}-details`;
            const isOpen = open.has(program.id);
            const name = localizeTexts(program, locale).name;
            return (
              <div
                key={program.id}
                className={cn(
                  'flex overflow-hidden rounded-xl border bg-card shadow-sm',
                  isSelected && 'border-primary ring-1 ring-primary',
                )}
              >
                <span aria-hidden="true" className={cn('w-1.5 shrink-0', ACCENT_CLASSES[program.accent])} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-center gap-1 pr-1">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-3 py-3 hover:bg-accent/40 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50">
                      <input
                        type="radio"
                        name="current-program"
                        className="sr-only"
                        checked={isSelected}
                        onChange={() => void select(program.id)}
                      />
                      <span className="min-w-0 truncate font-medium" title={name}>
                        {name}
                      </span>
                      {isSelected ? <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-primary" /> : null}
                    </label>
                    {isSelected ? (
                      <Button
                        size="icon"
                        className="shrink-0"
                        aria-label={t('home.start', { name })}
                        title={t('home.start', { name })}
                        onClick={() => void openSessionPage(undefined, openIn ?? 'window').then(closeIfPopup)}
                      >
                        <Play aria-hidden="true" />
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-expanded={isOpen}
                      aria-controls={detailsId}
                      aria-label={t('library.detailsNamed', { name })}
                      title={t('library.detailsNamed', { name })}
                      onClick={() => toggle(program.id)}
                    >
                      <ChevronDown
                        aria-hidden="true"
                        className={cn('size-4 text-muted-foreground transition-transform', isOpen && 'rotate-180')}
                      />
                    </Button>
                  </div>
                  {isOpen ? (
                    <div className="px-3 pb-3">
                      <ProgramDetails id={detailsId} program={program} data={data} />
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </fieldset>
      ) : null}
    </div>
  );
}
