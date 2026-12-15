import { Copy, Pencil, Plus, Share2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { programSeconds } from '@/core/library/duration';
import { ConfirmButton } from '@/ui/components/ConfirmButton';
import { Button } from '@/ui/components/ui/button';
import { Checkbox } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { cn } from '@/ui/lib/cn';
import { navigate, routeHash } from '@/ui/router';
import { ACCENT_CLASSES, formatLength } from './format';
import type { LibraryData } from './use-library';

export function ProgramList({ data }: { data: LibraryData }) {
  const { t, i18n } = useTranslation();
  const { run, pending, error } = useCommand();
  // The switch moves at once; the database read that follows the write confirms it.
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new rotation from the database replaces the guesses.
  useEffect(() => setOptimistic({}), [data.activeIds]);
  const setActive = async (id: string, active: boolean) => {
    setOptimistic((current) => ({ ...current, [id]: active }));
    if (!(await run('program.setActive', { id, active }))) {
      setOptimistic(({ [id]: _dropped, ...rest }) => rest);
    }
  };
  const programs = [...data.programs].sort((a, b) => {
    const active = Number(data.activeIds.includes(b.id)) - Number(data.activeIds.includes(a.id));
    return active || localizeTexts(a, i18n.language).name.localeCompare(localizeTexts(b, i18n.language).name);
  });

  return (
    <section aria-labelledby="programs-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="programs-title" className="font-semibold text-xl tracking-tight">
            {t('library.programs.title')}
          </h2>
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
          const active = optimistic[program.id] ?? data.activeIds.includes(program.id);
          return (
            <li key={program.id} className="flex overflow-hidden rounded-xl border bg-card shadow-sm">
              <span aria-hidden="true" className={cn('w-1.5 shrink-0', ACCENT_CLASSES[program.accent])} />
              <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
                <div className="flex flex-col gap-1">
                  <h3 className="font-medium leading-tight">{texts.name}</h3>
                  <p className="text-muted-foreground text-xs">
                    {t('library.programs.summary', {
                      count: program.steps.length,
                      length: formatLength(t, programSeconds(program, data.exercisesById)),
                    })}
                    {' · '}
                    {t(`library.origin.${program.origin}`)}
                  </p>
                  {texts.description ? <p className="text-muted-foreground text-sm">{texts.description}</p> : null}
                </div>
                <Checkbox
                  label={t('library.programs.active')}
                  checked={active}
                  disabled={pending}
                  onChange={(event) => void setActive(program.id, event.target.checked)}
                />
                <div className="flex flex-wrap gap-1">
                  <Button asChild size="sm" variant="outline">
                    <a
                      href={routeHash({ screen: 'program', id: program.id })}
                      aria-label={t('library.editNamed', { name: texts.name })}
                    >
                      <Pencil aria-hidden="true" />
                      {t('library.edit')}
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <a
                      href={routeHash({ screen: 'program', id: 'new', copyOf: program.id })}
                      aria-label={t('library.duplicateNamed', { name: texts.name })}
                    >
                      <Copy aria-hidden="true" />
                      {t('library.duplicate')}
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <a
                      href={routeHash({ screen: 'share', program: program.id })}
                      aria-label={t('library.shareNamed', { name: texts.name })}
                    >
                      <Share2 aria-hidden="true" />
                      {t('library.share')}
                    </a>
                  </Button>
                  <ConfirmButton
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    confirmLabel={t('library.confirmDelete')}
                    aria-label={t('library.deleteNamed', { name: texts.name })}
                    onConfirm={() => void run('program.delete', { id: program.id })}
                  >
                    <Trash2 aria-hidden="true" />
                    {t('library.delete')}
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
