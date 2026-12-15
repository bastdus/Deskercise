import { useTranslation } from 'react-i18next';
import { Logo } from '@/ui/components/Logo';
import { Card, CardDescription, CardHeader } from '@/ui/components/ui/card';

export function SessionPage() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 p-6">
      <Logo />
      <Card>
        <CardHeader>
          <h1 className="font-semibold text-xl leading-tight">{t('session.title')}</h1>
          <CardDescription>{t('session.placeholder')}</CardDescription>
        </CardHeader>
      </Card>
    </main>
  );
}
