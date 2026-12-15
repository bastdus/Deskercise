import { useTranslation } from 'react-i18next';
import { cn } from '@/ui/lib/cn';

/** Today's counted breaks against the goal, as a ring with the count inside. */
export function GoalRing({
  counted,
  goal,
  size = 64,
  className,
}: {
  counted: number;
  goal: number;
  size?: number;
  className?: string;
}) {
  const { t } = useTranslation();
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const share = goal > 0 ? Math.min(1, counted / goal) : 0;
  const reached = goal > 0 && counted >= goal;
  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 64 64"
        className="size-full -rotate-90"
        role="img"
        aria-label={t('gamification.ringLabel', { count: counted, goal })}
      >
        <circle cx="32" cy="32" r={radius} className="fill-none stroke-muted" strokeWidth="7" />
        <circle
          cx="32"
          cy="32"
          r={radius}
          className={cn(
            'fill-none motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700',
            reached ? 'stroke-primary' : 'stroke-primary/80',
          )}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - share)}
        />
      </svg>
      <span
        aria-hidden
        className="absolute inset-0 flex items-center justify-center font-semibold text-sm tabular-nums"
      >
        {reached ? '✓' : `${counted}/${goal}`}
      </span>
    </div>
  );
}
