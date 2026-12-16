import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BackupCard } from '@/ui/backup/BackupCard';
import { PreferencesForm } from '@/ui/components/PreferencesForm';
import { StorageCard } from '@/ui/components/StorageCard';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';
import { ScheduleForm } from '@/ui/schedule/ScheduleForm';
import { TimeOffCard } from '@/ui/schedule/TimeOffCard';

/** Settings; `section` scrolls to one card, for links such as "choose a backup file in a tab". */
export function SettingsScreen({ section }: { section?: 'backup' }) {
  const { t } = useTranslation();
  useEffect(() => {
    if (section) {
      document.getElementById(section)?.scrollIntoView({ block: 'start' });
    }
  }, [section]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-semibold text-2xl tracking-tight">{t('nav.settings')}</h1>
      <Card>
        <CardHeader>
          <CardTitle>{t('schedule.title')}</CardTitle>
          <CardDescription>{t('schedule.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <ScheduleForm />
        </CardContent>
      </Card>
      <TimeOffCard />
      <Card>
        <CardHeader>
          <CardTitle>{t('preferences.title')}</CardTitle>
          <CardDescription>{t('preferences.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <PreferencesForm />
        </CardContent>
      </Card>
      <BackupCard />
      <StorageCard />
    </div>
  );
}
