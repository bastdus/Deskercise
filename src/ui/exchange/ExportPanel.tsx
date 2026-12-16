import { Clipboard, Download } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ExportError, exportExercises, exportPrograms, type ShareExport } from '@/core/exchange/export';
import { localizeTexts } from '@/core/i18n/content';
import { filterExercises, NO_FILTERS } from '@/core/library/filter';
import { TEXT_LIMITS } from '@/core/schemas/vocabulary';
import { appVersion } from '@/platform/runtime';
import { Button } from '@/ui/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';
import { Checkbox, Field, Input } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { downloadText } from '@/ui/lib/download';
import type { LibraryData } from '@/ui/library/use-library';

type Kind = 'programs' | 'exercises';

export function ExportPanel({
  data,
  nickname: savedNickname,
  showNickname,
  preselect,
}: {
  data: LibraryData;
  nickname: string;
  showNickname: boolean;
  preselect?: { kind: Kind; id: string };
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const ids = { search: useId(), nickname: useId() };
  const { run } = useCommand();
  const [kind, setKind] = useState<Kind>(preselect?.kind ?? 'programs');
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(preselect ? [preselect.id] : []));
  const [query, setQuery] = useState('');
  const [withNickname, setWithNickname] = useState(showNickname && savedNickname !== '');
  const [nickname, setNickname] = useState(savedNickname);
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string }>();

  const items = useMemo(() => {
    const list =
      kind === 'programs' ? data.programs : filterExercises(data.exercises, { ...NO_FILTERS, query }, locale);
    return list
      .map((item) => ({ id: item.id, name: localizeTexts(item, locale).name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [kind, data, query, locale]);

  const switchKind = (next: Kind) => {
    setKind(next);
    setSelected(new Set());
    setStatus(undefined);
  };
  const toggle = (id: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });

  const build = (): ShareExport | undefined => {
    const options = {
      appVersion: appVersion(),
      now: Date.now(),
      nickname: withNickname && nickname.trim() ? nickname.trim() : undefined,
    };
    try {
      return kind === 'programs'
        ? exportPrograms(
            data.programs.filter((program) => selected.has(program.id)),
            data.exercisesById,
            options,
          )
        : exportExercises(
            data.exercises.filter((exercise) => selected.has(exercise.id)),
            options,
          );
    } catch (error) {
      setStatus({ tone: 'error', text: t(error instanceof ExportError ? 'share.export.failed' : 'errors.internal') });
      return undefined;
    }
  };

  // The nickname choice is remembered for next time (it never leaves the device by itself).
  const remember = () => {
    const trimmed = nickname.trim();
    if (withNickname !== showNickname || (trimmed !== '' && trimmed !== savedNickname)) {
      void run('settings.update', {
        share: { showNickname: withNickname && trimmed !== '', ...(trimmed ? { nickname: trimmed } : {}) },
      });
    }
  };

  const download = async () => {
    const file = build();
    if (!file) {
      return;
    }
    try {
      await downloadText(file.fileName, file.text);
      remember();
      setStatus({ tone: 'ok', text: t('share.export.downloaded', { fileName: file.fileName }) });
    } catch {
      setStatus({ tone: 'error', text: t('errors.internal') });
    }
  };
  const copy = async () => {
    const file = build();
    if (!file) {
      return;
    }
    try {
      await navigator.clipboard.writeText(file.text);
      remember();
      setStatus({ tone: 'ok', text: t('share.export.copied') });
    } catch {
      setStatus({ tone: 'error', text: t('share.export.copyFailed') });
    }
  };

  return (
    <Card aria-labelledby="export-title">
      <CardHeader>
        <CardTitle id="export-title">{t('share.export.title')}</CardTitle>
        <CardDescription>{t('share.export.description')}</CardDescription>
      </CardHeader>
      <CardContent className="gap-4">
        <fieldset className="flex flex-wrap gap-4">
          <legend className="sr-only">{t('share.export.what')}</legend>
          {(['programs', 'exercises'] as const).map((option) => (
            <label key={option} className="inline-flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="radio"
                name="export-kind"
                className="size-4 accent-primary"
                checked={kind === option}
                onChange={() => switchKind(option)}
              />
              {t(option === 'programs' ? 'library.programs.title' : 'library.exercises.title')}
            </label>
          ))}
        </fieldset>
        {kind === 'exercises' ? (
          <Field id={ids.search} label={t('library.filters.search')}>
            <Input
              id={ids.search}
              type="search"
              value={query}
              placeholder={t('library.filters.searchPlaceholder')}
              onChange={(event) => setQuery(event.target.value)}
            />
          </Field>
        ) : null}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-medium text-sm">{t('share.export.selected', { count: selected.size })}</legend>
          <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto rounded-lg border p-3">
            {items.map((item) => (
              <li key={item.id}>
                <Checkbox
                  label={item.name}
                  checked={selected.has(item.id)}
                  onChange={(event) => toggle(item.id, event.target.checked)}
                />
              </li>
            ))}
          </ul>
        </fieldset>
        <div className="flex flex-col gap-2">
          <Checkbox
            label={t('share.export.includeNickname')}
            checked={withNickname}
            onChange={(event) => setWithNickname(event.target.checked)}
          />
          {withNickname ? (
            <Field id={ids.nickname} label={t('share.export.nickname')} className="max-w-xs">
              <Input
                id={ids.nickname}
                maxLength={TEXT_LIMITS.nickname}
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
              />
            </Field>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={selected.size === 0} onClick={() => void download()}>
            <Download aria-hidden="true" />
            {t('share.export.download')}
          </Button>
          <Button variant="outline" disabled={selected.size === 0} onClick={() => void copy()}>
            <Clipboard aria-hidden="true" />
            {t('share.export.copy')}
          </Button>
        </div>
        <p
          aria-live="polite"
          className={status?.tone === 'error' ? 'text-destructive text-sm' : 'text-muted-foreground text-sm'}
        >
          {status?.text}
        </p>
        <p className="text-muted-foreground text-xs">{t('share.export.privacy')}</p>
      </CardContent>
    </Card>
  );
}
