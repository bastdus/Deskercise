import { useTranslation } from 'react-i18next';
import { Button } from '@/ui/components/ui/button';
import { useCommand } from '@/ui/hooks/use-command';

/**
 * "Were you away?": recent workdays a freeze covered or that ended the streak can become days
 * off, which gives the freezes back and mends the streak (docs/GAMIFICATION.md §6.4).
 */
export function AwayCard({ dates }: { dates: readonly string[] }) {
  const { t, i18n } = useTranslation();
  const { run, pending, error } = useCommand();
  if (dates.length === 0) {
    return null;
  }
  const format = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const list = new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(
    dates.map((date) => format.format(new Date(`${date}T00:00:00Z`))),
  );
  return (
    <section className="flex flex-col gap-2 rounded-md border border-sky-500/40 bg-sky-500/10 p-3 text-sm">
      <p>{t('gamification.away', { count: dates.length, dates: list })}</p>
      <Button
        size="sm"
        variant="outline"
        className="self-start"
        disabled={pending}
        onClick={() => void run('streak.markAway', { dates: [...dates] })}
      >
        {t('gamification.markAway', { count: dates.length })}
      </Button>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
