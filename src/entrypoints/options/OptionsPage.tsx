import { lazy, Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BackupReminder } from '@/ui/backup/BackupReminder';
import { Logo } from '@/ui/components/Logo';
import { HomeScreen } from '@/ui/home/HomeScreen';
import { cn } from '@/ui/lib/cn';
import { RecoveryNotice } from '@/ui/recovery/RecoveryNotice';
import { type Route, routeHash, useRoute } from '@/ui/router';

// Everything but Home loads on first visit, so the page opens quickly.
const ProgramsScreen = lazy(() => import('@/ui/library/ProgramsScreen').then((m) => ({ default: m.ProgramsScreen })));
const ExercisesScreen = lazy(() =>
  import('@/ui/library/ExercisesScreen').then((m) => ({ default: m.ExercisesScreen })),
);
const ExerciseEditorScreen = lazy(() =>
  import('@/ui/library/ExerciseEditor').then((m) => ({ default: m.ExerciseEditorScreen })),
);
const ProgramEditorScreen = lazy(() =>
  import('@/ui/library/ProgramEditor').then((m) => ({ default: m.ProgramEditorScreen })),
);
const ShareScreen = lazy(() => import('@/ui/exchange/ShareScreen').then((m) => ({ default: m.ShareScreen })));
const SettingsScreen = lazy(() => import('./SettingsScreen').then((m) => ({ default: m.SettingsScreen })));

const TABS = [
  { route: { screen: 'home' }, key: 'nav.home' },
  { route: { screen: 'programs' }, key: 'nav.programs' },
  { route: { screen: 'exercises' }, key: 'nav.exercises' },
  { route: { screen: 'share' }, key: 'nav.share' },
  { route: { screen: 'settings' }, key: 'nav.settings' },
] as const satisfies readonly { route: Route; key: string }[];

function tabOf(route: Route): Route['screen'] {
  return route.screen === 'program' ? 'programs' : route.screen === 'exercise' ? 'exercises' : route.screen;
}

function Screen({ route }: { route: Route }) {
  switch (route.screen) {
    case 'programs':
      return <ProgramsScreen />;
    case 'exercises':
      return <ExercisesScreen />;
    case 'program':
      return <ProgramEditorScreen id={route.id} copyOf={route.copyOf} />;
    case 'exercise':
      return <ExerciseEditorScreen id={route.id} copyOf={route.copyOf} />;
    case 'share':
      return <ShareScreen program={route.program} exercise={route.exercise} />;
    case 'settings':
      return <SettingsScreen />;
    default:
      return <HomeScreen />;
  }
}

export function OptionsPage() {
  const { t } = useTranslation();
  const route = useRoute();
  const current = tabOf(route);

  useEffect(() => {
    const tab = TABS.find((item) => item.route.screen === current);
    document.title = tab ? `${t(tab.key)} · ${t('common.appName')}` : t('common.appName');
  }, [current, t]);

  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <Logo />
          <nav aria-label={t('nav.label')}>
            <ul className="flex gap-1">
              {TABS.map((tab) => (
                <li key={tab.key}>
                  <a
                    href={routeHash(tab.route)}
                    aria-current={current === tab.route.screen ? 'page' : undefined}
                    className={cn(
                      'inline-flex h-9 items-center rounded-md px-3 font-medium text-muted-foreground text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
                      'aria-[current=page]:bg-secondary aria-[current=page]:text-secondary-foreground',
                    )}
                  >
                    {t(tab.key)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <main className="mx-auto flex max-w-4xl flex-col gap-6 px-6 py-8">
        <RecoveryNotice />
        <BackupReminder />
        <Suspense fallback={<p className="text-muted-foreground text-sm">{t('library.loading')}</p>}>
          <Screen route={route} />
        </Suspense>
        <p className="text-muted-foreground text-xs">{t('common.privacy')}</p>
      </main>
    </div>
  );
}
