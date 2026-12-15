import type { TFunction } from 'i18next';
import { titleFor } from '@/core/gamification/levels';
import { HASHTAG, PROJECT_LINK_LABEL, variantFor } from '@/core/share/intents';
import { CARD_STATS, type CardStat, type CardStrings } from '@/core/share/layout';
import type { TodayWins } from '@/core/share/moments';
import { LEVEL_TITLES } from '@/ui/gamification/data';

/** The date of a local day, written out in the page's language. */
export function longDate(date: string, language: string): string {
  return new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** Stats that have something to show today. */
export function availableStats(wins: TodayWins): CardStat[] {
  return CARD_STATS.filter((stat) => {
    switch (stat) {
      case 'minutes':
        return wins.activeMinutes > 0;
      case 'exercises':
        return wins.exercises > 0;
      case 'streak':
        return wins.streak > 0;
      case 'xp':
        return wins.xp > 0;
      case 'zone':
        return wins.topZone !== undefined;
      default:
        return true;
    }
  });
}

export function cardStrings(t: TFunction, language: string, wins: TodayWins, byline: string | undefined): CardStrings {
  const number = (value: number) => value.toLocaleString(language);
  return {
    appName: 'Deskercise',
    title: t('shareCard.title'),
    date: longDate(wins.date, language),
    byline: byline ? t('shareCard.byline', { nickname: byline }) : undefined,
    ringValue: `${number(wins.counted)}/${number(wins.goal)}`,
    ringCaption: t('shareCard.breaks', { count: wins.goal }),
    stats: {
      ...(wins.activeMinutes > 0 && {
        minutes: { value: number(wins.activeMinutes), label: t('shareCard.minutes', { count: wins.activeMinutes }) },
      }),
      ...(wins.exercises > 0 && {
        exercises: { value: number(wins.exercises), label: t('shareCard.exercises', { count: wins.exercises }) },
      }),
      ...(wins.streak > 0 && {
        streak: { value: number(wins.streak), label: t('shareCard.streakDays', { count: wins.streak }) },
      }),
      level: {
        value: number(wins.level),
        label: t('shareCard.levelLabel', { title: titleFor(wins.level, LEVEL_TITLES, language) }),
      },
      ...(wins.xp > 0 && { xp: { value: `+${number(wins.xp)}`, label: t('shareCard.xp') } }),
      ...(wins.topZone && {
        zone: { value: t(`library.zones.${wins.topZone}`), label: t('shareCard.topZone') },
      }),
    },
    footer: `${HASHTAG} · ${PROJECT_LINK_LABEL}`,
  };
}

const PHRASINGS = ['shareCard.textA', 'shareCard.textB', 'shareCard.textC'] as const;

/** The suggested post: one of several phrasings, stable for the day; `offset` asks for another. */
export function suggestedText(t: TFunction, wins: TodayWins, offset: number): string {
  if (wins.counted === 0) {
    return t('shareCard.textStart');
  }
  const key = PHRASINGS[variantFor(wins.date, PHRASINGS.length, offset)] ?? PHRASINGS[0];
  return t(key, { count: wins.counted, minutes: wins.activeMinutes, exercises: wins.exercises, streak: wins.streak });
}
