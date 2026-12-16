import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { shareFile } from './share-file';

/** "Share" in a row's menu: saves the file, then says where it went (or that it failed). */
export function useShareFile() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<{ ok: boolean; text: string }>();
  const share = (item: Parameters<typeof shareFile>[0]) => {
    setStatus(undefined);
    shareFile(item).then(
      (fileName) => setStatus({ ok: true, text: t('share.export.downloaded', { fileName }) }),
      () => setStatus({ ok: false, text: t('share.export.failed') }),
    );
  };
  const notice = status ? (
    <p
      role={status.ok ? 'status' : 'alert'}
      className={
        status.ok ? 'rounded-md bg-secondary px-3 py-2 text-secondary-foreground text-sm' : 'text-destructive text-sm'
      }
    >
      {status.text}
    </p>
  ) : null;
  return { share, notice };
}
