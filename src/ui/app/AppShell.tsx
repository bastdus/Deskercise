import { CircleUser, Dumbbell, House, ListChecks, type LucideIcon, Settings, Share2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BackupReminder } from '@/ui/backup/BackupReminder';
import { Logo } from '@/ui/components/Logo';
import { HomeScreen } from '@/ui/home/HomeScreen';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { cn } from '@/ui/lib/cn';
import { RecoveryNotice } from '@/ui/recovery/RecoveryNotice';
import { type Route, routeHash, useRoute } from '@/ui/router';

// Everything but Home loads on first visit, so the popup opens quickly (docs/ARCHITECTURE.md §8).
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
// Shown once, after a fresh install (D68).
const OnboardingScreen = lazy(() =>
  import('@/ui/onboarding/OnboardingScreen').then((m) => ({ default: m.OnboardingScreen })),
);
const ProfileScreen = lazy(() => import('@/ui/profile/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));
const WinsScreen = lazy(() => import('@/ui/share/WinsScreen').then((m) => ({ default: m.WinsScreen })));
const SettingsScreen = lazy(() => import('@/ui/settings/SettingsScreen').then((m) => ({ default: m.SettingsScreen })));

const TABS = [
  { route: { screen: 'home' }, key: 'nav.home', icon: House },
  { route: { screen: 'programs' }, key: 'nav.programs', icon: ListChecks },
  { route: { screen: 'exercises' }, key: 'nav.exercises', icon: Dumbbell },
  { route: { screen: 'share' }, key: 'nav.share', icon: Share2 },
  { route: { screen: 'profile' }, key: 'nav.profile', icon: CircleUser },
  { route: { screen: 'settings' }, key: 'nav.settings', icon: Settings },
] as const satisfies readonly { route: Route; key: string; icon: LucideIcon }[];

const PARENT_TABS: Partial<Record<Route['screen'], Route['screen']>> = {
  program: 'programs',
  exercise: 'exercises',
  wins: 'profile',
};

function tabOf(route: Route): Route['screen'] {
  return PARENT_TABS[route.screen] ?? route.screen;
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
      return <SettingsScreen section={route.section} />;
    case 'wins':
      return <WinsScreen />;
    case 'profile':
      return <ProfileScreen />;
    default:
      return <HomeScreen />;
  }
}

const TAB_LINK = cn(
  'outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
  'text-muted-foreground aria-[current=page]:text-secondary-foreground',
);

/**
 * The whole app: Home, Programs, Exercises, Share and Settings. The toolbar popup is its main
 * home (D63), with the tabs along the bottom; the options page shows the same screens in a tab,
 * with the tabs across the top.
 */
export function AppShell({ surface }: { surface: 'popup' | 'page' }) {
  const { t } = useTranslation();
  const route = useRoute();
  const current = tabOf(route);
  const scroller = useRef<HTMLElement>(null);
  // Undefined while it loads, so the popup never flashes Home before the welcome.
  const welcome = useDbQuery(
    ['meta'],
    async (store) => (await store.get<{ key: string; value: true }>('meta', 'onboardingPending')) !== undefined,
    [],
  );

  useEffect(() => {
    const tab = TABS.find((item) => item.route.screen === current);
    document.title = tab ? `${t(tab.key)} · ${t('common.appName')}` : t('common.appName');
  }, [current, t]);

  // Each new screen starts at the top. A layout effect, so that a screen's own effect can still
  // scroll to one of its sections afterwards.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on every route change.
  useLayoutEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [route]);

  const content = (
    <>
      <RecoveryNotice compact={surface === 'popup'} />
      <BackupReminder />
      <Suspense fallback={<p className="text-muted-foreground text-sm">{t('library.loading')}</p>}>
        <Screen route={route} />
      </Suspense>
    </>
  );

  // The welcome is the popup's only (D68): a tab always shows the app, so someone moving to a
  // new computer can restore a backup there first.
  if (surface === 'popup' && welcome !== false) {
    return (
      <div className="flex h-[600px] w-[400px] flex-col">
        <main ref={scroller} className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
          {welcome ? (
            <Suspense fallback={<p className="text-muted-foreground text-sm">{t('library.loading')}</p>}>
              <OnboardingScreen />
            </Suspense>
          ) : null}
        </main>
      </div>
    );
  }

  if (surface === 'popup') {
    return (
      <div className="flex h-[600px] w-[400px] flex-col">
        <main ref={scroller} className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
          {content}
        </main>
        <nav aria-label={t('nav.label')} className="border-t bg-card">
          <ul className="grid grid-cols-6">
            {TABS.map(({ key, route: target, icon: Icon }) => (
              <li key={key}>
                <a
                  href={routeHash(target)}
                  aria-current={current === target.screen ? 'page' : undefined}
                  className={cn(
                    TAB_LINK,
                    'flex h-14 flex-col items-center justify-center gap-0.5 font-medium text-[10px] leading-tight tracking-tight',
                    'aria-[current=page]:bg-secondary',
                  )}
                >
                  <Icon aria-hidden="true" className="size-5" />
                  <span className="max-w-full truncate">{t(key)}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <Logo />
          <nav aria-label={t('nav.label')}>
            <ul className="flex gap-1">
              {TABS.map(({ key, route: target }) => (
                <li key={key}>
                  <a
                    href={routeHash(target)}
                    aria-current={current === target.screen ? 'page' : undefined}
                    className={cn(
                      TAB_LINK,
                      'inline-flex h-9 items-center rounded-md px-3 font-medium text-sm',
                      'aria-[current=page]:bg-secondary',
                    )}
                  >
                    {t(key)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <main ref={scroller} className="mx-auto flex max-w-4xl flex-col gap-6 px-6 py-8">
        {content}
      </main>
    </div>
  );
}
