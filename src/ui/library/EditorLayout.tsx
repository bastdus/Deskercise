import { ArrowLeft } from 'lucide-react';
import type * as React from 'react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/ui/components/ui/button';
import { routeHash } from '@/ui/router';
import { discardDraft } from './use-draft';

/** The list an editor returns to. */
export type EditorKind = 'programs' | 'exercises';

const BACK_LABELS = { programs: 'library.backToPrograms', exercises: 'library.backToExercises' } as const;

/** The frame shared by the exercise and program editors: back link, title, form, actions. */
export function EditorLayout({
  kind,
  title,
  notice,
  restored = false,
  error,
  pending,
  onSubmit,
  children,
}: {
  kind: EditorKind;
  title: string;
  notice?: React.ReactNode;
  /** The form comes from a draft left when the popup closed (D65). */
  restored?: boolean;
  error?: string;
  pending: boolean;
  onSubmit: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="flex flex-col gap-2">
        <a
          href={routeHash({ screen: kind })}
          className="inline-flex items-center gap-1 text-muted-foreground text-sm hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {t(BACK_LABELS[kind])}
        </a>
        <h1 className="font-semibold text-2xl tracking-tight">{title}</h1>
        {notice ? <p className="text-muted-foreground text-sm">{notice}</p> : null}
        {restored ? (
          <p role="status" className="rounded-md bg-secondary px-3 py-2 text-secondary-foreground text-sm">
            {t('library.draftRestored')}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-5 rounded-xl border bg-card p-5 shadow-sm">{children}</div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {t('library.save')}
        </Button>
        <Button asChild variant="ghost">
          <a href={routeHash({ screen: kind })}>{t('library.cancel')}</a>
        </Button>
      </div>
    </form>
  );
}

/** Shown when an editor's item does not exist (deleted elsewhere, or a stale link). */
export function MissingItem({ kind, route }: { kind: EditorKind; route: string }) {
  const { t } = useTranslation();
  // A draft of an item that is gone would bring the popup back here every time.
  useEffect(() => discardDraft(route), [route]);
  return (
    <div className="flex flex-col items-start gap-3">
      <p>{t('library.missing')}</p>
      <Button asChild variant="outline">
        <a href={routeHash({ screen: kind })}>{t(BACK_LABELS[kind])}</a>
      </Button>
    </div>
  );
}
