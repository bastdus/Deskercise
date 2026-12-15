import { useTranslation } from 'react-i18next';
import { levelOf, titleFor } from '@/core/gamification/levels';
import { LEVEL_RULES, LEVEL_TITLES } from './data';

/** Level, title and the XP bar toward the next level. */
export function LevelProgress({ totalXp }: { totalXp: number }) {
  const { t, i18n } = useTranslation();
  const { level, stars, levelStart, nextLevelAt } = levelOf(totalXp, LEVEL_RULES);
  const share = nextLevelAt === undefined ? 1 : (totalXp - levelStart) / (nextLevelAt - levelStart);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex items-baseline justify-between gap-2 text-sm">
        <span className="min-w-0 truncate">
          <span className="font-semibold">{t('gamification.level', { level })}</span>
          {stars > 0 && (
            <>
              <span aria-hidden> {'★'.repeat(Math.min(stars, 5))}</span>
              <span className="sr-only">{t('gamification.stars', { count: stars })}</span>
            </>
          )}
          <span className="text-muted-foreground"> · {titleFor(level, LEVEL_TITLES, i18n.language)}</span>
        </span>
        <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
          {nextLevelAt === undefined
            ? t('gamification.totalXp', { xp: totalXp.toLocaleString(i18n.language) })
            : t('gamification.toNext', {
                xp: (nextLevelAt - totalXp).toLocaleString(i18n.language),
                level: level + 1,
              })}
        </span>
      </p>
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-amber-500 motion-safe:transition-[width] motion-safe:duration-700"
          style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }}
        />
      </div>
    </div>
  );
}
