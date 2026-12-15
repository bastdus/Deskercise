import { useTranslation } from 'react-i18next';
import { Logo } from '@/ui/components/Logo';
import { PreferencesForm } from '@/ui/components/PreferencesForm';
import { StorageCard } from '@/ui/components/StorageCard';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';
import { RecoveryNotice } from '@/ui/recovery/RecoveryNotice';

export function OptionsPage() {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Logo />
          <p className="hidden text-muted-foreground text-sm sm:block">{t('common.tagline')}</p>
        </div>
      </header>
      <main className="mx-auto flex max-w-4xl flex-col gap-6 px-6 py-8">
        <RecoveryNotice />
        <section className="flex flex-col gap-2">
          <h1 className="font-semibold text-2xl tracking-tight">{t('options.welcome')}</h1>
          <p className="text-muted-foreground">{t('options.intro')}</p>
          <p className="text-muted-foreground text-sm">{t('options.underConstruction')}</p>
        </section>
        <Card>
          <CardHeader>
            <CardTitle>{t('preferences.title')}</CardTitle>
            <CardDescription>{t('preferences.description')}</CardDescription>
          </CardHeader>
          <CardContent>
            <PreferencesForm />
          </CardContent>
        </Card>
        <StorageCard />
        <p className="text-muted-foreground text-xs">{t('common.privacy')}</p>
      </main>
    </div>
  );
}
