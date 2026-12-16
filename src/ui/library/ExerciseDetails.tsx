import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import type { ExerciseRow } from '@/core/schemas/rows';
import { formatMeasure, originLabel } from './format';

/** What an unfolded exercise shows: its zones, its measure and every step. */
export function ExerciseDetails({ exercise }: { exercise: ExerciseRow }) {
  const { t, i18n } = useTranslation();
  const texts = localizeTexts(exercise, i18n.language);
  const steps = texts.instructions
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="text-muted-foreground text-xs">
        {[
          ...exercise.zones.map((zone) => t(`library.zones.${zone}`)),
          formatMeasure(t, exercise.measure),
          exercise.discreet ? t('library.fields.discreet') : undefined,
          originLabel(t, exercise.origin),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <ol className="flex list-decimal flex-col gap-0.5 pl-5">
        {steps.map((step, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two steps may read the same; the position is their identity.
          <li key={index}>{step}</li>
        ))}
      </ol>
    </div>
  );
}
