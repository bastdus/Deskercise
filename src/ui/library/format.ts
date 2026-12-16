import type { TFunction } from 'i18next';
import type { Measure } from '@/core/schemas/primitives';
import type { Accent } from '@/core/schemas/vocabulary';

/** "45 s", "8 reps". */
export function formatMeasure(t: TFunction, measure: Measure): string {
  return measure.kind === 'duration'
    ? t('library.units.seconds', { count: measure.seconds })
    : t('library.units.reps', { count: measure.reps });
}

/** About how long something lasts: seconds under a minute, else whole minutes rounded up. */
export function formatLength(t: TFunction, seconds: number): string {
  return seconds < 60
    ? t('library.units.seconds', { count: seconds })
    : t('library.units.minutes', { count: Math.ceil(seconds / 60) });
}

/** Program accents as static classes, so Tailwind sees them. */
export const ACCENT_CLASSES: Record<Accent, string> = {
  green: 'bg-emerald-500',
  blue: 'bg-sky-500',
  violet: 'bg-violet-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  slate: 'bg-slate-500',
};

/** Where an item comes from, shown for the user's own and imported items (built-ins are the norm). */
export function originLabel(t: TFunction, origin: 'builtin' | 'user' | 'imported'): string | undefined {
  return origin === 'builtin' ? undefined : t(`library.origin.${origin}`);
}
