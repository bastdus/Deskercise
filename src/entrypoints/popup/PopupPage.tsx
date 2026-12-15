import { Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { openOptionsPage } from '@/platform/runtime';
import { Logo } from '@/ui/components/Logo';
import { Button } from '@/ui/components/ui/button';
import { RecoveryNotice } from '@/ui/recovery/RecoveryNotice';

export function PopupPage() {
  const { t } = useTranslation();
  return (
    <main className="flex w-80 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Logo />
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('common.openApp')}
          title={t('common.openApp')}
          onClick={() => void openOptionsPage()}
        >
          <Settings aria-hidden="true" />
        </Button>
      </header>
      <RecoveryNotice compact />
      <section aria-labelledby="popup-today" className="flex flex-col gap-2">
        <h1 id="popup-today" className="font-semibold text-base">
          {t('popup.title')}
        </h1>
        <p className="text-muted-foreground text-sm">{t('popup.empty')}</p>
      </section>
      <Button onClick={() => void openOptionsPage()}>{t('common.openApp')}</Button>
      <p className="text-muted-foreground text-xs">{t('common.privacy')}</p>
    </main>
  );
}
