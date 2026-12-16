import { ClipboardCopy, Download, LifeBuoy, RotateCcw } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { browserLabel, formatDiagnostics } from '@/core/durability/diagnostics';
import { sendCommand } from '@/messaging/client';
import { storageStatus } from '@/platform/persist';
import { appVersion } from '@/platform/runtime';
import { Logo } from '@/ui/components/Logo';
import { Button } from '@/ui/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';
import type { PageHealth } from '@/ui/health';
import { downloadText } from '@/ui/lib/download';
import { isPopup } from '@/ui/surface';
import { rescueDatabase } from './rescue';

type Feedback = { tone: 'info' | 'error'; text: string } | undefined;

/**
 * Shown instead of a page when the database cannot be used (docs/STORAGE.md §7.4). Never a
 * blank app: the user can save what is readable, repair, and report the problem.
 */
export function RecoveryScreen({ health }: { health: Extract<PageHealth, { ok: false }> }) {
  const { t } = useTranslation();
  const [feedback, setFeedback] = useState<Feedback>();
  const [confirming, setConfirming] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirmId = useId();
  const mirrorAvailable = health.status?.mirrorAvailable ?? false;

  const rescue = async () => {
    const now = new Date();
    try {
      const dump = await rescueDatabase(appVersion(), now);
      await downloadText(`deskercise-rescue-${now.toISOString().slice(0, 10)}.json`, `${JSON.stringify(dump)}\n`);
      setFeedback({ tone: 'info', text: t('recovery.rescue.done') });
    } catch {
      setFeedback({ tone: 'error', text: t('errors.internal') });
    }
  };

  const copyDiagnostics = async () => {
    const status = await storageStatus();
    const text = formatDiagnostics({
      appVersion: appVersion(),
      browser: browserLabel(navigator.userAgent),
      diagnosis: health.status?.diagnosis ?? 'unknown',
      safeMode: health.status?.safeMode ?? false,
      mirrorAvailable,
      pageError: health.pageError,
      persisted: status.persisted,
      usageBytes: status.usageBytes,
      quotaBytes: status.quotaBytes,
      at: new Date().toISOString(),
    });
    try {
      await navigator.clipboard.writeText(text);
      setFeedback({ tone: 'info', text: t('recovery.diagnostics.copied') });
    } catch {
      setFeedback({ tone: 'error', text: t('recovery.diagnostics.failed') });
    }
  };

  const reset = async () => {
    setBusy(true);
    try {
      await sendCommand('recovery.resetDatabase', { confirm: true });
      // Repaired: open Settings › Backups, where the rescue file or a backup can be imported. The
      // popup stays the popup (D63); other pages go to the app's page.
      const page = isPopup() ? '/popup.html' : '/options.html';
      const target = new URL(`${page}#/settings?section=backup`, window.location.href);
      if (target.pathname === window.location.pathname) {
        window.location.hash = target.hash;
        window.location.reload();
      } else {
        window.location.assign(target);
      }
    } catch {
      setBusy(false);
      setFeedback({ tone: 'error', text: t('recovery.reset.failed') });
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-6 py-10">
      <Logo />
      <section className="flex flex-col gap-2">
        <h1 className="flex items-center gap-2 font-semibold text-2xl tracking-tight">
          <LifeBuoy aria-hidden="true" className="text-primary" />
          {t('recovery.title')}
        </h1>
        <p className="text-muted-foreground">{t('recovery.intro')}</p>
        {health.status?.safeMode ? <p className="text-muted-foreground text-sm">{t('recovery.safeMode')}</p> : null}
        <div aria-live="polite" className="font-medium text-sm">
          {feedback ? (
            <p className={feedback.tone === 'error' ? 'text-destructive' : 'text-primary'}>{feedback.text}</p>
          ) : null}
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{t('recovery.rescue.title')}</CardTitle>
          <CardDescription>{t('recovery.rescue.description')}</CardDescription>
        </CardHeader>
        <CardContent className="items-start">
          <Button variant="outline" onClick={() => void rescue()}>
            <Download aria-hidden="true" />
            {t('recovery.rescue.button')}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{mirrorAvailable ? t('recovery.reset.restoreTitle') : t('recovery.reset.title')}</CardTitle>
          <CardDescription>
            {mirrorAvailable ? t('recovery.reset.restoreDescription') : t('recovery.reset.description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="items-start">
          {confirming ? (
            <div className="flex flex-col gap-3">
              <label htmlFor={confirmId} className="flex items-start gap-2 text-sm">
                <input
                  id={confirmId}
                  type="checkbox"
                  className="mt-0.5 size-4 accent-destructive"
                  checked={understood}
                  onChange={(event) => setUnderstood(event.target.checked)}
                />
                {t('recovery.reset.confirmLabel')}
              </label>
              <div className="flex flex-wrap gap-2">
                <Button variant="destructive" disabled={!understood || busy} onClick={() => void reset()}>
                  <RotateCcw aria-hidden="true" />
                  {mirrorAvailable ? t('recovery.reset.restoreConfirm') : t('recovery.reset.confirm')}
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setConfirming(false);
                    setUnderstood(false);
                  }}
                >
                  {t('recovery.reset.cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" onClick={() => setConfirming(true)}>
              <RotateCcw aria-hidden="true" />
              {mirrorAvailable ? t('recovery.reset.restoreButton') : t('recovery.reset.button')}
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('recovery.diagnostics.title')}</CardTitle>
          <CardDescription>{t('recovery.diagnostics.description')}</CardDescription>
        </CardHeader>
        <CardContent className="items-start">
          <Button variant="outline" onClick={() => void copyDiagnostics()}>
            <ClipboardCopy aria-hidden="true" />
            {t('recovery.diagnostics.button')}
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
