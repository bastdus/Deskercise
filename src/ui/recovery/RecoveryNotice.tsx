import { Info } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RecoveryNotice as Notice } from '@/db/meta';
import { sendCommand } from '@/messaging/client';
import { Button } from '@/ui/components/ui/button';
import { useDbQuery } from '@/ui/hooks/use-db-query';

const META = ['meta'] as const;

/** Explains, once, that data was restored from the saved copy after a loss. */
export function RecoveryNotice({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const [hidden, setHidden] = useState(false);
  const notice = useDbQuery(
    META,
    async (store) => (await store.get<{ key: string; value: Notice }>('meta', 'recoveryNotice'))?.value,
    [],
  );
  if (!notice || hidden) {
    return null;
  }
  return (
    <section
      aria-labelledby="recovery-notice-title"
      className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-accent/40 p-4 text-sm"
    >
      <h2 id="recovery-notice-title" className="flex items-center gap-2 font-semibold">
        <Info aria-hidden="true" className="size-4 text-primary" />
        {t('notice.title')}
      </h2>
      {compact ? null : <p>{notice.kind === 'evicted' ? t('notice.evicted') : t('notice.partialLoss')}</p>}
      <div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setHidden(true);
            sendCommand('recovery.dismissNotice', {}).catch((error: unknown) =>
              console.error('Deskercise: could not dismiss the notice', error),
            );
          }}
        >
          {t('notice.dismiss')}
        </Button>
      </div>
    </section>
  );
}
