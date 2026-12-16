import { FileUp } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BackupPreview } from '@/core/backup/batches';
import { CommandRejectedError, sendCommand } from '@/messaging/client';
import { Button, buttonVariants } from '@/ui/components/ui/button';
import { issueMessage } from '@/ui/exchange/issues';
import { cn } from '@/ui/lib/cn';
import { BackupReader } from './backup-reader';

type State =
  | { step: 'idle' }
  | { step: 'reading' }
  | { step: 'rejected'; messages: string[] }
  | { step: 'preview'; preview: BackupPreview }
  | { step: 'merging'; done: number; total: number }
  | { step: 'finished'; tone: 'ok' | 'error'; text: string };

/**
 * Merge a backup file into this browser's data (docs/JSON_FORMAT.md §5): a worker reads and
 * checks the file, the user sees what it holds, then batches go to the background one by one.
 * Stopping keeps what was merged; importing the same file again is harmless.
 */
export function RestoreSection() {
  const { t, i18n } = useTranslation();
  const fileId = useId();
  const reader = useRef<BackupReader>(undefined);
  const stopRequested = useRef(false);
  const [state, setState] = useState<State>({ step: 'idle' });
  const [dragging, setDragging] = useState(false);
  const number = (value: number) => new Intl.NumberFormat(i18n.language).format(value);

  useEffect(() => () => reader.current?.close(), []);

  const open = async (file: File | undefined) => {
    if (!file || state.step === 'merging' || state.step === 'reading') {
      return;
    }
    reader.current?.close();
    reader.current = new BackupReader();
    setState({ step: 'reading' });
    try {
      const outcome = await reader.current.read(file);
      setState(
        outcome.ok
          ? { step: 'preview', preview: outcome.preview }
          : { step: 'rejected', messages: outcome.issues.map((issue) => issueMessage(t, issue)) },
      );
    } catch (error) {
      console.error('Deskercise: backup reading failed', error);
      setState({ step: 'rejected', messages: [t('share.issues.messages.import.notJson')] });
    }
  };

  const merge = async (preview: BackupPreview) => {
    const current = reader.current;
    if (!current) {
      return;
    }
    stopRequested.current = false;
    setState({ step: 'merging', done: 0, total: preview.total });
    let jobId: string | undefined;
    try {
      ({ jobId } = await sendCommand('import.begin', {
        source: preview.source,
        kind: preview.kind,
        total: preview.total,
      }));
      for (let batch = await current.next(); batch; batch = await current.next()) {
        if (stopRequested.current) {
          await sendCommand('import.cancel', { jobId });
          setState({ step: 'finished', tone: 'ok', text: t('backup.restore.stopped') });
          return;
        }
        const { done, total } = await sendCommand('import.batch', { jobId, ...batch });
        setState({ step: 'merging', done, total });
      }
      const result = await sendCommand('import.commit', { jobId });
      setState({
        step: 'finished',
        tone: 'ok',
        text: t('backup.restore.merged', { added: number(result.added), updated: number(result.updated) }),
      });
    } catch (error) {
      console.error('Deskercise: backup import failed', error);
      if (jobId) {
        // What arrived stays merged; closing the job folds the streak again.
        await sendCommand('import.cancel', { jobId }).catch(() => undefined);
      }
      const key = error instanceof CommandRejectedError ? error.error.messageKey : undefined;
      setState({
        step: 'finished',
        tone: 'error',
        text: key === 'errors.safeMode' ? t(key) : t('backup.restore.failed'),
      });
    } finally {
      current.close();
      reader.current = undefined;
    }
  };

  const busy = state.step === 'reading' || state.step === 'merging';
  const date = (instant: number) => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long' }).format(instant);

  return (
    // Dropping a file is a shortcut for pointer users; the file button does the same from the keyboard.
    // biome-ignore lint/a11y/noStaticElementInteractions: drop target only, see above.
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: drop target only, see above.
    <div
      className={cn('flex flex-col gap-3 rounded-lg border border-dashed p-4', dragging && 'ring-[3px] ring-ring/50')}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void open(event.dataTransfer.files[0]);
      }}
    >
      <h3 id={`${fileId}-title`} className="font-medium text-sm">
        {t('backup.restore.title')}
      </h3>
      <p className="text-muted-foreground text-sm">{t('backup.restore.description')}</p>

      {state.step === 'preview' ? (
        <div className="flex flex-col gap-2 text-sm">
          <p className="font-medium">
            {state.preview.source === 'rescue'
              ? t('backup.restore.rescueFrom', { date: date(state.preview.exportedAt) })
              : state.preview.kind === 'incremental'
                ? t('backup.restore.changesFrom', { date: date(state.preview.exportedAt) })
                : t('backup.restore.fullFrom', { date: date(state.preview.exportedAt) })}
          </p>
          <p>
            {t('backup.restore.counts', {
              breaks: number(state.preview.breaks),
              days: number(state.preview.days),
              items: number(state.preview.libraryItems),
              badges: number(state.preview.badges),
            })}
          </p>
          {state.preview.skipped > 0 ? (
            <p className="text-muted-foreground">
              {t('backup.restore.skipped', { rows: number(state.preview.skipped) })}
            </p>
          ) : null}
          <p className="text-muted-foreground">{t('backup.restore.mergeHint')}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void merge(state.preview)}>
              {t('backup.restore.merge')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                reader.current?.close();
                reader.current = undefined;
                setState({ step: 'idle' });
              }}
            >
              {t('backup.restore.cancel')}
            </Button>
          </div>
        </div>
      ) : state.step === 'merging' ? (
        <div className="flex flex-col items-start gap-2 text-sm">
          <label htmlFor={`${fileId}-progress`}>{t('backup.restore.merging')}</label>
          <progress
            id={`${fileId}-progress`}
            className="h-2 w-full accent-primary"
            max={Math.max(state.total, 1)}
            value={state.done}
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              stopRequested.current = true;
            }}
          >
            {t('backup.restore.stop')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {/* The native picker button would speak the system's language: it stays hidden, and
              its label (in the interface language) is the visible button. */}
          <input
            id={fileId}
            type="file"
            accept=".gz,.json,application/gzip,application/json"
            className="peer sr-only"
            disabled={busy}
            onChange={(event) => {
              void open(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <label
            htmlFor={fileId}
            className={cn(
              buttonVariants({ variant: 'outline', size: 'sm' }),
              'cursor-pointer peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50',
            )}
          >
            <FileUp aria-hidden="true" className="size-4" />
            {t('backup.restore.choose')}
          </label>
          <span className="text-muted-foreground text-xs">{t('backup.restore.drop')}</span>
        </div>
      )}

      <div role="status" className="text-sm">
        {state.step === 'reading' ? <p className="text-muted-foreground">{t('backup.restore.reading')}</p> : null}
        {state.step === 'rejected' ? (
          <div className="text-destructive">
            <p>{t('backup.restore.rejected')}</p>
            <ul className="list-disc pl-5">
              {state.messages.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {state.step === 'finished' ? (
          <p className={state.tone === 'error' ? 'text-destructive' : undefined}>{state.text}</p>
        ) : null}
      </div>
    </div>
  );
}
