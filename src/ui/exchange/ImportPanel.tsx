import { FileUp } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type ImportAction,
  type ImportPlan,
  type PlanItem,
  planImport,
  requiredExerciseKeys,
  resolveActions,
} from '@/core/exchange/import-plan';
import { SHARE_MAX_BYTES } from '@/core/exchange/limits';
import { type ParseResult, parseShareText } from '@/core/exchange/parse';
import { localizeTexts } from '@/core/i18n/content';
import { Button, buttonVariants } from '@/ui/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';
import { Field, Select, Textarea } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { cn } from '@/ui/lib/cn';
import type { LibraryData } from '@/ui/library/use-library';
import { isPopup, openInTab } from '@/ui/surface';
import { issueMessage } from './issues';

type Counts = Record<'added' | 'updated' | 'restored' | 'copied' | 'skipped', number>;

const tooLarge: ParseResult = {
  ok: false,
  issues: [{ key: 'import.tooLarge', params: { maxKb: SHARE_MAX_BYTES / 1024 } }],
};

export function ImportPanel({ data }: { data: LibraryData }) {
  const { t } = useTranslation();
  const ids = { file: useId(), paste: useId() };
  const [text, setText] = useState<string>();
  const [rejected, setRejected] = useState<ParseResult>();
  const [pasted, setPasted] = useState('');
  const [dragging, setDragging] = useState(false);
  const [done, setDone] = useState<Counts>();

  const parsed = useMemo(() => rejected ?? (text === undefined ? undefined : parseShareText(text)), [text, rejected]);

  const load = (value: string) => {
    setRejected(undefined);
    setDone(undefined);
    setText(value);
  };
  const readFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    // Checked before reading: a huge file is never loaded into memory.
    if (file.size > SHARE_MAX_BYTES) {
      setText(undefined);
      setDone(undefined);
      setRejected(tooLarge);
      return;
    }
    load(await file.text());
  };

  return (
    <Card
      aria-labelledby="import-title"
      className={cn(dragging && 'ring-[3px] ring-ring/50')}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void readFile(event.dataTransfer.files[0]);
      }}
    >
      <CardHeader>
        <CardTitle id="import-title">{t('share.import.title')}</CardTitle>
        <CardDescription>{t('share.import.description')}</CardDescription>
      </CardHeader>
      <CardContent className="gap-4">
        {isPopup() ? (
          // A file picker would close the popup (D63): the file is chosen in a tab.
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-4 text-center">
            <FileUp aria-hidden="true" className="size-6 text-muted-foreground" />
            <Button variant="outline" onClick={() => void openInTab({ screen: 'share' })}>
              {t('share.import.file')}
            </Button>
            <p className="text-muted-foreground text-xs">{t('common.fileInTab')}</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center">
            <FileUp aria-hidden="true" className="size-6 text-muted-foreground" />
            {/* The native picker button would speak the system's language: it stays hidden, and
              its label (in the interface language) is the visible button. */}
            <input
              id={ids.file}
              type="file"
              accept=".json,application/json"
              className="peer sr-only"
              onChange={(event) => {
                void readFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <label
              htmlFor={ids.file}
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'cursor-pointer peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50',
              )}
            >
              {t('share.import.file')}
            </label>
            <p className="text-muted-foreground text-xs">{t('share.import.drop')}</p>
          </div>
        )}
        <Field id={ids.paste} label={t('share.import.paste')}>
          <Textarea
            id={ids.paste}
            className="min-h-20 font-mono text-xs"
            value={pasted}
            spellCheck={false}
            onChange={(event) => setPasted(event.target.value)}
          />
        </Field>
        <div>
          <Button variant="outline" disabled={pasted.trim() === ''} onClick={() => load(pasted)}>
            {t('share.import.check')}
          </Button>
        </div>

        {done ? (
          <p role="status" className="rounded-md bg-secondary px-3 py-2 text-secondary-foreground text-sm">
            {t('share.import.done', done)}
          </p>
        ) : null}

        {parsed && !done ? (
          parsed.ok ? (
            <Preview
              key={text}
              text={text ?? ''}
              result={parsed}
              data={data}
              onDone={(counts) => {
                setDone(counts);
                setText(undefined);
                setPasted('');
              }}
            />
          ) : (
            <div role="alert" className="flex flex-col gap-2 rounded-md border border-destructive/40 p-3">
              <p className="font-medium text-destructive text-sm">{t('share.import.invalid')}</p>
              <ul className="list-disc pl-5 text-sm">
                {parsed.issues.map((issue, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: issues have no identity and never reorder.
                  <li key={index}>{issueMessage(t, issue)}</li>
                ))}
              </ul>
            </div>
          )
        ) : null}
      </CardContent>
    </Card>
  );
}

function Preview({
  text,
  result,
  data,
  onDone,
}: {
  text: string;
  result: Extract<ParseResult, { ok: true }>;
  data: LibraryData;
  onDone: (counts: Counts) => void;
}) {
  const { t } = useTranslation();
  const { run, pending, error } = useCommand();
  const [choices, setChoices] = useState<Record<string, ImportAction>>({});
  const plan: ImportPlan = useMemo(
    () =>
      planImport(result.contents, {
        exercises: data.exercisesById,
        programs: new Map(data.allPrograms.map((program) => [program.id, program])),
      }),
    [result.contents, data],
  );
  const actions = resolveActions(plan, choices);
  const required = requiredExerciseKeys(plan, actions);
  const writes = [...actions.values()].filter((action) => action !== 'skip').length;
  const { authorNickname } = result.contents;

  const submit = async () => {
    const response = await run('exchange.import', { text, choices });
    if (response) {
      onDone(response.counts);
    }
  };

  return (
    <section aria-labelledby="preview-title" className="flex flex-col gap-4 border-t pt-4">
      <div className="flex flex-col gap-1">
        <h3 id="preview-title" className="font-medium">
          {t('share.import.previewTitle')}
        </h3>
        {authorNickname ? (
          <p className="text-muted-foreground text-sm">{t('share.import.from', { nickname: authorNickname })}</p>
        ) : null}
      </div>
      {result.unknownFields.length > 0 ? (
        <details className="rounded-md bg-muted px-3 py-2 text-sm">
          <summary className="cursor-pointer">
            {t('share.import.unknownFields', { count: result.unknownFields.length })}
          </summary>
          <ul className="mt-2 list-disc pl-5 font-mono text-xs">
            {result.unknownFields.map((field) => (
              <li key={field}>{field}</li>
            ))}
          </ul>
        </details>
      ) : null}
      <PlanList
        title={t('library.programs.title')}
        items={plan.programs}
        actions={actions}
        required={required}
        onChoose={(key, action) => setChoices((current) => ({ ...current, [key]: action }))}
      />
      <PlanList
        title={t('library.exercises.title')}
        items={plan.exercises}
        actions={actions}
        required={required}
        onChoose={(key, action) => setChoices((current) => ({ ...current, [key]: action }))}
      />
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <div className="flex items-center gap-3">
        <Button disabled={pending || writes === 0} onClick={() => void submit()}>
          {t('share.import.confirm', { count: writes })}
        </Button>
        {writes === 0 ? <p className="text-muted-foreground text-sm">{t('share.import.nothingToDo')}</p> : null}
      </div>
    </section>
  );
}

function PlanList({
  title,
  items,
  actions,
  required,
  onChoose,
}: {
  title: string;
  items: PlanItem[];
  actions: ReadonlyMap<string, ImportAction>;
  required: ReadonlySet<string>;
  onChoose: (key: string, action: ImportAction) => void;
}) {
  const { t, i18n } = useTranslation();
  const baseId = useId();
  if (items.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-medium text-sm">{title}</h4>
      <ul className="flex flex-col divide-y rounded-lg border">
        {items.map((item, index) => {
          const name = localizeTexts(item.incoming, i18n.language).name;
          // Missing or deleted exercises a program needs are always written: no choice to offer.
          const forced = required.has(item.key) && (item.status === 'new' || item.status === 'deleted');
          const selectId = `${baseId}-${index}`;
          return (
            <li key={item.key} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
              <div className="flex min-w-0 flex-col">
                <span className="text-sm">{name}</span>
                <span className="text-muted-foreground text-xs">
                  {t(`share.status.${item.status}`)}
                  {forced ? ` · ${t('share.import.required')}` : null}
                </span>
              </div>
              {item.choices.length > 1 && !forced ? (
                <div className="w-52">
                  <label htmlFor={selectId} className="sr-only">
                    {t('share.import.actionFor', { name })}
                  </label>
                  <Select
                    id={selectId}
                    value={actions.get(item.key)}
                    onChange={(event) => onChoose(item.key, event.target.value as ImportAction)}
                  >
                    {item.choices.map((choice) => (
                      <option key={choice} value={choice}>
                        {t(`share.actions.${choice}`)}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : (
                <span className="text-muted-foreground text-sm">
                  {t(`share.actions.${actions.get(item.key) ?? 'skip'}`)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
