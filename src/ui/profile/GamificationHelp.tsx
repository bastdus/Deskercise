import { CalendarCheck, CircleHelp, Flame, Star, Target, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BONUS_RULES, FULL_WEEK_RULES, XP_RULES } from '@/ui/gamification/data';

/** How the goal, the week streak, full weeks, XP and levels work, in a few lines, folded by default. */
export function GamificationHelp() {
  const { t } = useTranslation();
  const items = [
    { icon: Target, className: 'text-primary', text: t('profile.help.goal') },
    { icon: Flame, className: 'text-orange-500', text: t('profile.help.streak') },
    {
      icon: CalendarCheck,
      className: 'text-sky-500',
      text: t('profile.help.fullWeek', { min: FULL_WEEK_RULES.minWorkdays, xp: FULL_WEEK_RULES.xp }),
    },
    {
      icon: Star,
      className: 'text-amber-500',
      text: t('profile.help.xp', {
        perMinute: XP_RULES.perMinute,
        minutes: BONUS_RULES.quickReflex.withinSeconds / 60,
      }),
    },
    { icon: TrendingUp, className: 'text-violet-500', text: t('profile.help.level') },
  ];
  return (
    <details className="group rounded-xl border bg-card shadow-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2.5 font-medium text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <CircleHelp aria-hidden="true" className="size-4 text-muted-foreground" />
        {t('profile.help.title')}
      </summary>
      <ul className="flex flex-col gap-2 px-3 pb-3 text-sm">
        {items.map(({ icon: Icon, className, text }) => (
          <li key={text} className="flex items-start gap-2">
            <Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${className}`} />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
