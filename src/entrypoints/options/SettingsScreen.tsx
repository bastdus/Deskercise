import { useTranslation } from 'react-i18next';
import { PreferencesForm } from '@/ui/components/PreferencesForm';
import { StorageCard } from '@/ui/components/StorageCard';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';

export function SettingsScreen() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-6">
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
    </div>
  );
}
