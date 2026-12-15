import { useTranslation } from 'react-i18next';
import { ExerciseList } from './ExerciseList';
import { ProgramList } from './ProgramList';
import { useLibrary } from './use-library';

export function LibraryScreen() {
  const { t } = useTranslation();
  const data = useLibrary();
  if (!data) {
    return <p className="text-muted-foreground text-sm">{t('library.loading')}</p>;
  }
  return (
    <div className="flex flex-col gap-10">
      <ProgramList data={data} />
      <ExerciseList data={data} />
    </div>
  );
}
