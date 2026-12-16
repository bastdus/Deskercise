import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { programSeconds } from '@/core/library/duration';
import type { ProgramRow } from '@/core/schemas/rows';
import { formatLength, formatMeasure, originLabel } from './format';
import type { LibraryData } from './use-library';

/** What an unfolded program shows: length, description and every exercise, in order. */
export function ProgramDetails({ program, data, id }: { program: ProgramRow; data: LibraryData; id?: string }) {
  const { t, i18n } = useTranslation();
  const texts = localizeTexts(program, i18n.language);
  return (
    <div id={id} className="flex flex-col gap-2 text-sm">
      <p className="text-muted-foreground text-xs">
        {[
          t('library.programs.summary', {
            count: program.steps.length,
            length: formatLength(t, programSeconds(program, data.exercisesById)),
          }),
          originLabel(t, program.origin),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {texts.description ? <p className="text-muted-foreground">{texts.description}</p> : null}
      <ol className="flex list-decimal flex-col gap-0.5 pl-5">
        {program.steps.map((step, index) => {
          const exercise = data.exercisesById.get(step.exerciseId);
          return exercise ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: an exercise can appear twice; the position is its identity.
            <li key={`${index}:${step.exerciseId}`}>
              {localizeTexts(exercise, i18n.language).name}
              <span className="text-muted-foreground">
                {' '}
                · {formatMeasure(t, step.measure ?? exercise.measure, exercise.perSide)}
              </span>
            </li>
          ) : null;
        })}
      </ol>
    </div>
  );
}
