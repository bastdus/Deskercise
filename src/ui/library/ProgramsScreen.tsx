import { Check, ChevronDown, Copy, Pencil, Plus, Share2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { ConfirmButton } from '@/ui/components/ConfirmButton';
import { Button } from '@/ui/components/ui/button';
import { useCommand } from '@/ui/hooks/use-command';
import { cn } from '@/ui/lib/cn';
import { navigate, routeHash } from '@/ui/router';
import { ACCENT_CLASSES } from './format';
import { ProgramDetails } from './ProgramDetails';
import { useLibrary } from './use-library';

/** Create, edit, duplicate, share and delete programs. Choosing one for reminders is on Home. */
export function ProgramsScreen() {
  const { t, i18n } = useTranslation();
  const data = useLibrary();
  const { run, pending, error } = useCommand();
  // Unfolded programs: their description and every exercise.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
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
      <ul className="flex flex-col gap-2">
        {programs.map((program) => {
          const texts = localizeTexts(program, i18n.language);
          const current = data.activeIds.includes(program.id);
          const isOpen = open.has(program.id);
          const detailsId = `program-${program.id}-details`;
          return (
            <li key={program.id} className="flex overflow-hidden rounded-xl border bg-card shadow-sm">
              <span aria-hidden="true" className={cn('w-1.5 shrink-0', ACCENT_CLASSES[program.accent])} />
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center gap-1 py-1 pr-1 pl-1">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={detailsId}
                    onClick={() => toggle(program.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    <h2 className="truncate font-medium">{texts.name}</h2>
                    {current ? <Check aria-label={t('home.current')} className="size-4 shrink-0 text-primary" /> : null}
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        'ml-auto size-4 shrink-0 text-muted-foreground transition-transform',
                        isOpen && 'rotate-180',
                      )}
                    />
                  </button>
                  <div className="flex shrink-0 gap-0.5">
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
                {isOpen ? (
                  <div className="px-3 pb-3">
                    <ProgramDetails id={detailsId} program={program} data={data} />
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
