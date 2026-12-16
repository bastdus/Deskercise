import { HeartPulse } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { requestPersistence } from '@/platform/persist';
import { AutoBackupSettings } from '@/ui/backup/AutoBackupSettings';
import { Logo } from '@/ui/components/Logo';
import { PreferencesForm } from '@/ui/components/PreferencesForm';
import { Button } from '@/ui/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';
import { ProgramSelect } from '@/ui/home/ProgramSelect';
import { useCommand } from '@/ui/hooks/use-command';
import { ScheduleForm } from '@/ui/schedule/ScheduleForm';
import { openInTab } from '@/ui/surface';

/**
 * The welcome, shown by the popup after a fresh install until it is finished (D68): the
 * health note, language and theme, the workday, the program and automatic backups. Someone
 * moving to a new computer can restore a backup instead, in a tab.
 */
export function OnboardingScreen() {
  const { t } = useTranslation();
  const { run, pending, error } = useCommand();
  const finish = async () => {
    // Ask the browser to keep our data under storage pressure (docs/STORAGE.md §7.1).
    await requestPersistence().catch(() => undefined);
    await run('onboarding.finish', {});
  };
  return (
    <div className="flex flex-col gap-5">
      <Logo />
      <section className="flex flex-col gap-2">
        <h1 className="font-semibold text-2xl tracking-tight">{t('onboarding.title')}</h1>
        <p className="text-muted-foreground">{t('onboarding.intro')}</p>
      </section>
      <Card role="note" className="border-primary/30 bg-accent/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HeartPulse aria-hidden="true" className="text-primary" />
            {t('onboarding.safetyTitle')}
          </CardTitle>
          <CardDescription className="text-foreground">{t('onboarding.safety')}</CardDescription>
        </CardHeader>
      </Card>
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
      <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground text-sm">
        {t('onboarding.restore')}
        <Button
          variant="link"
          className="h-auto p-0"
          onClick={() => void openInTab({ screen: 'settings', section: 'backup' })}
        >
          {t('backup.restore.title')}
        </Button>
      </p>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <Button size="lg" disabled={pending} onClick={() => void finish()}>
        {t('onboarding.continue')}
      </Button>
    </div>
  );
}
