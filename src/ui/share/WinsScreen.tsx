import { useTranslation } from 'react-i18next';
import { localDateOf } from '@/core/time/local-date';
import { readTodayWins } from '@/db/read/wins';
import { LEVEL_RULES, STREAK_RULES } from '@/ui/gamification/data';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { ShareComposer } from './ShareComposer';

/** "Today's wins": the share card composer, in the popup (D63) or the session window. */
export function WinsScreen() {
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
    <div className="flex flex-col gap-6">
      <h1 className="font-semibold text-2xl tracking-tight">{t('shareCard.pageTitle')}</h1>
      {view ? <ShareComposer view={view} /> : <p className="text-muted-foreground text-sm">{t('library.loading')}</p>}
    </div>
  );
}
