import { HardDrive } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { requestPersistence, type StorageStatus, storageStatus } from '@/platform/persist';
import { Button } from '@/ui/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';

/** Whether the browser keeps our data under storage pressure, and how much space it uses. */
export function StorageCard() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<StorageStatus>();

  const refresh = useCallback(() => {
    void storageStatus().then(setStatus);
  }, []);
  useEffect(refresh, [refresh]);

  const size =
    status?.usageBytes === undefined
      ? undefined
      : new Intl.NumberFormat(i18n.language, {
          style: 'unit',
          unit: 'megabyte',
          maximumFractionDigits: 1,
        }).format(status.usageBytes / 1_048_576);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HardDrive aria-hidden="true" className="size-4 text-primary" />
          {t('storage.title')}
        </CardTitle>
        <CardDescription>
          {status?.persisted ? t('storage.persisted') : t('storage.notPersisted')}
          {size === undefined ? null : ` ${t('storage.usage', { size })}`}
        </CardDescription>
      </CardHeader>
      {status && !status.persisted ? (
        <CardContent className="items-start">
          <Button variant="outline" size="sm" onClick={() => void requestPersistence().then(refresh)}>
            {t('storage.ask')}
          </Button>
        </CardContent>
      ) : null}
    </Card>
  );
}
