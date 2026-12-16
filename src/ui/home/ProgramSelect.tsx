import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeTexts } from '@/core/i18n/content';
import { compareNames } from '@/core/library/filter';
import { Field, Select } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { useLibrary } from '@/ui/library/use-library';

/** The program reminders use, as a simple list (onboarding). Home shows the same choice as cards. */
export function ProgramSelect() {
  const { t, i18n } = useTranslation();
  const id = useId();
  const data = useLibrary();
  const { run, error } = useCommand();
  if (!data) {
    return null;
  }
  const programs = data.programs
    .map((program) => ({ id: program.id, name: localizeTexts(program, i18n.language).name }))
    .sort((a, b) => compareNames(a.name, b.name));
  return (
    <Field id={id} label={t('home.title')} hint={error}>
      <Select
        id={id}
        value={data.activeIds[0] ?? ''}
        onChange={(event) => void run('program.select', { id: event.target.value })}
      >
        {programs.map((program) => (
          <option key={program.id} value={program.id}>
            {program.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}
