import { Check, Copy, Pencil, Plus, Share2, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { programSeconds } from '@/core/library/duration';
import { ConfirmButton } from '@/ui/components/ConfirmButton';
import { Button } from '@/ui/components/ui/button';
import { useCommand } from '@/ui/hooks/use-command';
import { cn } from '@/ui/lib/cn';
import { navigate, routeHash } from '@/ui/router';
import { ACCENT_CLASSES, formatLength, originLabel } from './format';
import { useLibrary } from './use-library';

/** Create, edit, duplicate, share and delete programs. Choosing one for reminders is on Home. */
export function ProgramsScreen() {
  const { t, i18n } = useTranslation();
  const data = useLibrary();
  const { run, pending, error } = useCommand();
  if (!data) {
    return <p className="text-muted-foreground text-sm">{t('library.loading')}</p>;
  }
  const programs = [...data.programs].sort((a, b) =>
    localizeTexts(a, i18n.language).name.localeCompare(localizeTexts(b, i18n.language).name),
  );

  return (
    <section aria-labelledby="programs-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 id="programs-title" className="font-semibold text-2xl tracking-tight">
            {t('library.programs.title')}
          </h1>
          <p className="text-muted-foreground text-sm">{t('library.programs.description')}</p>
        </div>
        <Button onClick={() => navigate({ screen: 'program', id: 'new' })}>
          <Plus aria-hidden="true" />
          {t('library.programs.new')}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2">
        {programs.map((program) => {
          const texts = localizeTexts(program, i18n.language);
          const current = data.activeIds.includes(program.id);
          return (
            <li key={program.id} className="flex overflow-hidden rounded-xl border bg-card shadow-sm">
              <span aria-hidden="true" className={cn('w-1.5 shrink-0', ACCENT_CLASSES[program.accent])} />
              <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-medium leading-tight">{texts.name}</h2>
                    {current ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-2 py-0.5 font-medium text-secondary-foreground text-xs">
                        <Check aria-hidden="true" className="size-3" />
                        {t('home.current')}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-muted-foreground text-xs">
                    {[
                      t('library.programs.summary', {
                        count: program.steps.length,
                        length: formatLength(t, programSeconds(program, data.exercisesById)),
                      }),
                      originLabel(t, program.origin),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {texts.description ? <p className="text-muted-foreground text-sm">{texts.description}</p> : null}
                </div>
                <div className="mt-auto flex gap-1">
                  <Button asChild size="sm" variant="outline">
                    <a
                      href={routeHash({ screen: 'program', id: program.id })}
                      aria-label={t('library.editNamed', { name: texts.name })}
                      title={t('library.edit')}
                    >
                      <Pencil aria-hidden="true" />
                      <span className="max-md:sr-only">{t('library.edit')}</span>
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <a
                      href={routeHash({ screen: 'program', id: 'new', copyOf: program.id })}
                      aria-label={t('library.duplicateNamed', { name: texts.name })}
                      title={t('library.duplicate')}
                    >
                      <Copy aria-hidden="true" />
                      <span className="max-md:sr-only">{t('library.duplicate')}</span>
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <a
                      href={routeHash({ screen: 'share', program: program.id })}
                      aria-label={t('library.shareNamed', { name: texts.name })}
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
                    aria-label={t('library.deleteNamed', { name: texts.name })}
                    title={t('library.delete')}
                    onConfirm={() => void run('program.delete', { id: program.id })}
                  >
                    <Trash2 aria-hidden="true" />
                    <span className="max-md:sr-only">{t('library.delete')}</span>
                  </ConfirmButton>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
