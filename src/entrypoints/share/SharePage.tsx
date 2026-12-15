import { useTranslation } from 'react-i18next';
import { localDateOf } from '@/core/time/local-date';
import { readTodayWins } from '@/db/read/wins';
import { Logo } from '@/ui/components/Logo';
import { LEVEL_RULES, STREAK_RULES } from '@/ui/gamification/data';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { ShareComposer } from '@/ui/share/ShareComposer';

export function SharePage() {
  const { t } = useTranslation();
  const today = localDateOf(Date.now(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  // Read once: the card should not change under the user's eyes while they compose.
  const view = useDbQuery(
    [],
    (store) =>
      readTodayWins(store, today, {
        retroDays: STREAK_RULES.retroTimeOffDays,
        minCountedBreaks: STREAK_RULES.minCountedBreaks,
        levels: LEVEL_RULES,
      }),
    [today],
  );
  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 p-6">
      <Logo />
      <h1 className="font-semibold text-2xl">{t('shareCard.pageTitle')}</h1>
      {view && <ShareComposer view={view} />}
    </main>
  );
}
