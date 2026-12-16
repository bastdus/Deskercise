import { HeartPulse } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { requestPersistence } from '@/platform/persist';
import { openOptionsPage } from '@/platform/runtime';
import { AutoBackupSettings } from '@/ui/backup/AutoBackupSettings';
import { Logo } from '@/ui/components/Logo';
import { PreferencesForm } from '@/ui/components/PreferencesForm';
import { Button } from '@/ui/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';
import { ProgramSelect } from '@/ui/home/ProgramSelect';
import { ScheduleForm } from '@/ui/schedule/ScheduleForm';

export function OnboardingPage() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-6 py-10">
      <Logo className="text-xl" />
      <section className="flex flex-col gap-2">
        <h1 className="font-semibold text-3xl tracking-tight">{t('onboarding.title')}</h1>
        <p className="text-lg text-muted-foreground">{t('onboarding.intro')}</p>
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
      <Card>
        <CardHeader>
          <CardTitle>{t('onboarding.workdayTitle')}</CardTitle>
          <CardDescription>{t('onboarding.workdayDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <ScheduleForm compact />
          <ProgramSelect />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('onboarding.backupTitle')}</CardTitle>
          <CardDescription>{t('onboarding.backupDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          <AutoBackupSettings />
        </CardContent>
      </Card>
      <Card role="note" className="border-primary/30 bg-accent/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HeartPulse aria-hidden="true" className="text-primary" />
            {t('onboarding.safetyTitle')}
          </CardTitle>
          <CardDescription className="text-foreground">{t('onboarding.safety')}</CardDescription>
        </CardHeader>
      </Card>
      <div className="flex justify-end">
        <Button
          size="lg"
          onClick={() => {
            // Ask the browser to keep our data under storage pressure (docs/STORAGE.md §7.1).
            void requestPersistence().finally(() => openOptionsPage());
          }}
        >
          {t('onboarding.continue')}
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">{t('common.privacy')}</p>
    </main>
  );
}
