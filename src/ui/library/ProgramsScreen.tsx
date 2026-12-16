import { Check, Dumbbell, FileUp, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { compareNames } from '@/core/library/filter';
import { Button } from '@/ui/components/ui/button';
import { useShareFile } from '@/ui/exchange/use-share-file';
import { useCommand } from '@/ui/hooks/use-command';
import { navigate } from '@/ui/router';
import { isPopup, openInTab } from '@/ui/surface';
import { ACCENT_CLASSES } from './format';
import { LibraryRow } from './LibraryRow';
import { ProgramDetails } from './ProgramDetails';
import { useLibrary } from './use-library';
import { useToggleSet } from './use-toggle-set';

/**
 * Create, edit, duplicate, share and delete programs; the exercises and the import are one tap
 * away. Choosing the program for reminders is on Home.
 */
export function ProgramsScreen() {
  const { t, i18n } = useTranslation();
  const data = useLibrary();
  const { run, pending, error } = useCommand();
  const { share, notice } = useShareFile();
  // Unfolded programs: their description and every exercise.
  const [open, toggle] = useToggleSet();
  if (!data) {
    return <p className="text-muted-foreground text-sm">{t('library.loading')}</p>;
  }
  const programs = [...data.programs].sort((a, b) =>
    compareNames(localizeTexts(a, i18n.language).name, localizeTexts(b, i18n.language).name, i18n.language),
  );

  return (
    <section aria-labelledby="programs-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 id="programs-title" className="font-semibold text-2xl tracking-tight">
            {t('library.programs.title')}
          </h1>
        </div>
        <Button onClick={() => navigate({ screen: 'program', id: 'new' })}>
          <Plus aria-hidden="true" />
          {t('library.programs.new')}
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => navigate({ screen: 'exercises' })}>
          <Dumbbell aria-hidden="true" />
          {t('nav.exercises')}
        </Button>
        {/* A file picker would close the popup (D63): the file is chosen in a tab. */}
        <Button
          variant="outline"
          onClick={() => (isPopup() ? void openInTab({ screen: 'import' }) : navigate({ screen: 'import' }))}
        >
          <FileUp aria-hidden="true" />
          {t('share.import.open')}
        </Button>
      </div>
      {notice}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {programs.map((program) => {
          const name = localizeTexts(program, i18n.language).name;
          return (
            <LibraryRow
              key={program.id}
              id={program.id}
              name={name}
              accentClass={ACCENT_CLASSES[program.accent]}
              badge={
                data.activeIds.includes(program.id) ? (
                  <Check aria-label={t('home.current')} className="size-4 shrink-0 text-primary" />
                ) : null
              }
              open={open.has(program.id)}
              onToggle={() => toggle(program.id)}
              actions={{
                edit: { screen: 'program', id: program.id },
                duplicate: { screen: 'program', id: 'new', copyOf: program.id },
                onShare: () => share({ program, exercisesById: data.exercisesById }),
                onDelete: () => void run('program.delete', { id: program.id }),
                deleting: pending,
              }}
            >
              <ProgramDetails program={program} data={data} />
            </LibraryRow>
          );
        })}
      </ul>
    </section>
  );
}
