import { Flame } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { levelOf } from '@/core/gamification/levels';
import type { Session } from '@/core/schemas/history';
import type { BreakReward } from '@/messaging/contract';
import { Confetti } from '@/ui/gamification/Confetti';
import { LEVEL_RULES } from '@/ui/gamification/data';
import { GoalRing } from '@/ui/gamification/GoalRing';
import { LevelProgress } from '@/ui/gamification/LevelProgress';
import { formatLength } from '@/ui/library/format';

/**
 * What the break earned: XP line by line, the level, today's goal and the streak. Confetti for a
 * goal reached or a new level (a still celebration with reduced motion).
 */
export function BreakSummary({ session, reward }: { session: Session; reward: BreakReward }) {
  const { t } = useTranslation();
  const xp = session.xp;
  const lines: { key: string; label: string; amount: number }[] = [];
  if (xp) {
    lines.push({ key: 'exercises', label: t('gamification.lines.exercises'), amount: xp.exercises });
    if (xp.completion > 0) {
      lines.push({ key: 'completion', label: t('gamification.lines.completion'), amount: xp.completion });
    }
    if (xp.paceFactor < 1) {
      const reduced = Math.round((xp.exercises + xp.completion) * xp.paceFactor) - (xp.exercises + xp.completion);
      lines.push({ key: 'pace', label: t('gamification.lines.pace'), amount: reduced });
    }
    if (xp.reflex > 0) {
      lines.push({ key: 'reflex', label: t('gamification.lines.reflex'), amount: xp.reflex });
    }
    if (xp.combo > 0) {
      lines.push({
        key: 'combo',
        label: t('gamification.lines.combo', { count: session.comboIndex ?? 0 }),
        amount: xp.combo,
      });
    }
  }
  for (const bonus of reward.bonuses) {
    lines.push({
      key: bonus.id,
      label: t(
        bonus.kind === 'goal'
          ? 'gamification.lines.goal'
          : bonus.kind === 'streak'
            ? 'gamification.lines.streak'
            : 'gamification.lines.perfect',
        { count: reward.streak },
      ),
      amount: bonus.amount,
    });
  }
  const earned = reward.xpAfter - reward.xpBefore;
  const levelBefore = levelOf(reward.xpBefore, LEVEL_RULES).level;
  const levelAfter = levelOf(reward.xpAfter, LEVEL_RULES).level;
  const levelUp = levelAfter > levelBefore;
  const goalReached = reward.bonuses.some((bonus) => bonus.kind === 'goal');

  return (
    <div className="flex flex-col gap-4">
      {(levelUp || goalReached) && <Confetti />}
      {earned > 0 && (
        <p className="font-semibold text-3xl text-amber-600 tabular-nums dark:text-amber-400">
          {t('gamification.earned', { xp: earned })}
        </p>
      )}
      {lines.length > 0 && (
        <dl className="flex flex-col gap-1 text-sm">
          {lines.map((line) => (
            <div key={line.key} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{line.label}</dt>
              <dd className="tabular-nums">{line.amount >= 0 ? `+${line.amount}` : `−${-line.amount}`}</dd>
            </div>
          ))}
        </dl>
      )}
      {xp && xp.total === 0 && session.counted && (
        <p className="text-muted-foreground text-sm">{t('gamification.capReached')}</p>
      )}
      {levelUp && (
        <p role="status" className="rounded-md bg-amber-500/15 p-3 font-medium text-sm">
          {t('gamification.levelUp', { level: levelAfter })}
        </p>
      )}
      <LevelProgress totalXp={reward.xpAfter} />
      <div className="flex items-center gap-4">
        <GoalRing counted={reward.countedToday} goal={reward.goal} size={56} />
        <div className="flex flex-col gap-0.5 text-sm">
          <p>
            {goalReached
              ? t('gamification.goalReached')
              : t('popup.progress', { done: reward.countedToday, goal: reward.goal })}
          </p>
          {reward.streak > 0 && (
            <p className="flex items-center gap-1 text-muted-foreground">
              <Flame aria-hidden className="size-4 text-orange-500" />
              {t('gamification.streak', { count: reward.streak })}
            </p>
          )}
        </div>
      </div>
      <p className="text-muted-foreground text-sm">
        {t('session.summary', {
          done: session.stepsDone,
          total: session.stepsTotal,
          time: formatLength(t, session.activeSeconds),
        })}
      </p>
    </div>
  );
}
