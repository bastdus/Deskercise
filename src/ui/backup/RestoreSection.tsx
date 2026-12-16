import { FileUp, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BackupPreview } from '@/core/backup/batches';
import type { ReadStore } from '@/db/read/store';
import type { JobRow } from '@/db/schema';
import { CommandRejectedError, sendCommand } from '@/messaging/client';
import { Button, buttonVariants } from '@/ui/components/ui/button';
import { Checkbox } from '@/ui/components/ui/field';
import { issueMessage } from '@/ui/exchange/issues';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { cn } from '@/ui/lib/cn';
import { downloadBlob } from '@/ui/lib/download';
import { isPopup, openInTab } from '@/ui/surface';
import { buildBackupFile } from './backup-file';
import { BackupReader } from './backup-reader';

type Mode = 'merge' | 'replace';

type State =
  | { step: 'idle' }
  | { step: 'reading' }
  | { step: 'rejected'; messages: string[] }
  | { step: 'preview'; preview: BackupPreview; confirming: boolean; understood: boolean }
  | { step: 'safety' }
  | { step: 'importing'; mode: Mode; done: number; total: number }
  | { step: 'finished'; tone: 'ok' | 'error'; text: string };

/** True when the latest import was a replacement that did not finish. */
export async function interruptedReplace(store: ReadStore): Promise<boolean> {
  const jobs = await store.getAll<JobRow>('jobs');
  const latest = jobs.filter((job) => job.kind === 'import').sort((a, b) => b.startedAt - a.startedAt)[0];
  const mode = (latest?.cursor as { mode?: Mode } | undefined)?.mode;
  return mode === 'replace' && latest?.state !== 'done';
}

/**
 * Restore a backup file (docs/JSON_FORMAT.md §5): a worker reads and checks it, the user sees
 * what it holds, then batches go to the background one by one. Merging keeps everything here
 * and can be stopped; replacing downloads a safety backup first, asks twice, and once it has
 * emptied the data it can only be finished (importing the same file again), not cancelled.
 */
export function RestoreSection() {
  const { t, i18n } = useTranslation();
  const fileId = useId();
  const reader = useRef<BackupReader>(undefined);
  const stopRequested = useRef(false);
  const [state, setState] = useState<State>({ step: 'idle' });
  const [dragging, setDragging] = useState(false);
  const interrupted = useDbQuery(['jobs'], interruptedReplace, []);
  const number = (value: number) => new Intl.NumberFormat(i18n.language).format(value);
  const date = (instant: number) => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long' }).format(instant);

  useEffect(() => () => reader.current?.close(), []);

  const busy = state.step === 'reading' || state.step === 'safety' || state.step === 'importing';

  const closeReader = () => {
    reader.current?.close();
    reader.current = undefined;
  };

  const open = async (file: File | undefined) => {
    if (!file || busy) {
      return;
    }
    closeReader();
    reader.current = new BackupReader();
    setState({ step: 'reading' });
    try {
      const outcome = await reader.current.read(file);
      setState(
        outcome.ok
          ? { step: 'preview', preview: outcome.preview, confirming: false, understood: false }
          : { step: 'rejected', messages: outcome.issues.map((issue) => issueMessage(t, issue)) },
      );
    } catch (error) {
      console.error('Deskercise: backup reading failed', error);
      setState({ step: 'rejected', messages: [t('share.issues.messages.import.notJson')] });
    }
  };

  /** Download a full backup of the current data before anything is emptied. */
  const saveSafetyBackup = async (): Promise<boolean> => {
    setState({ step: 'safety' });
    try {
      const safety = await buildBackupFile({ kind: 'full', since: null, compress: true, safety: true });
      await downloadBlob(safety.fileName, safety.file);
      return true;
    } catch (error) {
      console.error('Deskercise: safety backup failed', error);
      setState({ step: 'finished', tone: 'error', text: t('backup.replace.safetyFailed') });
      closeReader();
      return false;
    }
  };

  const restore = async (preview: BackupPreview, mode: Mode) => {
    const current = reader.current;
    if (!current || (mode === 'replace' && !(await saveSafetyBackup()))) {
      return;
    }
    stopRequested.current = false;
    setState({ step: 'importing', mode, done: 0, total: preview.total });
    let jobId: string | undefined;
    try {
      ({ jobId } = await sendCommand('import.begin', {
        source: preview.source,
        kind: preview.kind,
        mode,
        total: preview.total,
      }));
      for (let batch = await current.next(); batch; batch = await current.next()) {
        if (mode === 'merge' && stopRequested.current) {
          await sendCommand('import.cancel', { jobId });
          setState({ step: 'finished', tone: 'ok', text: t('backup.restore.stopped') });
          return;
        }
        const { done, total } = await sendCommand('import.batch', { jobId, ...batch });
        setState({ step: 'importing', mode, done, total });
      }
      const result = await sendCommand('import.commit', { jobId });
      setState({
        step: 'finished',
        tone: 'ok',
        text:
          mode === 'replace'
            ? t('backup.replace.done')
            : t('backup.restore.merged', { added: number(result.added), updated: number(result.updated) }),
      });
    } catch (error) {
      console.error('Deskercise: backup import failed', error);
      if (jobId) {
        // What arrived stays; closing the job folds the streak again.
        await sendCommand('import.cancel', { jobId }).catch(() => undefined);
      }
      const key = error instanceof CommandRejectedError ? error.error.messageKey : undefined;
      setState({
        step: 'finished',
        tone: 'error',
        text:
          key === 'errors.safeMode'
            ? t(key)
            : mode === 'replace' && jobId
              ? t('backup.replace.interrupted')
              : t('backup.restore.failed'),
      });
    } finally {
      current.close();
      if (reader.current === current) {
        reader.current = undefined;
      }
    }
  };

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
      <h3 className="font-medium text-sm">{t('backup.restore.title')}</h3>
      <p className="text-muted-foreground text-sm">{t('backup.restore.description')}</p>
      {interrupted && !busy ? (
        <p className="flex items-start gap-2 text-destructive text-sm">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t('backup.replace.interrupted')}
        </p>
      ) : null}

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
          {state.confirming ? (
            <div className="flex flex-col items-start gap-2 rounded-md border border-destructive/40 p-3">
              <p>{t('backup.replace.warning')}</p>
              <Checkbox
                label={t('backup.replace.understand')}
                checked={state.understood}
                onChange={(event) => setState({ ...state, understood: event.target.checked })}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={!state.understood}
                  onClick={() => void restore(state.preview, 'replace')}
                >
                  {t('backup.replace.confirm')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setState({ ...state, confirming: false, understood: false })}
                >
                  {t('backup.restore.cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-muted-foreground">{t('backup.restore.mergeHint')}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => void restore(state.preview, 'merge')}>
                  {t('backup.restore.merge')}
                </Button>
                {/* Only a full backup can stand for everything; changes alone would empty the rest. */}
                {state.preview.kind === 'full' ? (
                  <Button size="sm" variant="outline" onClick={() => setState({ ...state, confirming: true })}>
                    {t('backup.replace.button')}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    closeReader();
                    setState({ step: 'idle' });
                  }}
                >
                  {t('backup.restore.cancel')}
                </Button>
              </div>
            </>
          )}
        </div>
      ) : state.step === 'importing' ? (
        <div className="flex flex-col items-start gap-2 text-sm">
          <label htmlFor={`${fileId}-progress`}>
            {state.mode === 'replace' ? t('backup.replace.replacing') : t('backup.restore.merging')}
          </label>
          <progress
            id={`${fileId}-progress`}
            className="h-2 w-full accent-primary"
            max={Math.max(state.total, 1)}
            value={state.done}
          />
          {state.mode === 'merge' ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                stopRequested.current = true;
              }}
            >
              {t('backup.restore.stop')}
            </Button>
          ) : (
            <p className="text-muted-foreground">{t('backup.replace.noStop')}</p>
          )}
        </div>
      ) : isPopup() ? (
        // A file picker would close the popup (D63): the file is chosen in a tab.
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void openInTab({ screen: 'settings', section: 'backup' })}
          >
            <FileUp aria-hidden="true" className="size-4" />
            {t('backup.restore.choose')}
          </Button>
          <span className="text-muted-foreground text-xs">{t('common.fileInTab')}</span>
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
        {state.step === 'safety' ? <p className="text-muted-foreground">{t('backup.replace.safety')}</p> : null}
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
