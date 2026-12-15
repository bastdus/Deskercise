import { useTranslation } from 'react-i18next';
import { readSettings } from '@/db/read/settings';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { useLibrary } from '@/ui/library/use-library';
import { ExportPanel } from './ExportPanel';
import { ImportPanel } from './ImportPanel';

/** Import and export share files. Loaded on demand: it carries the schemas (Zod). */
export function ShareScreen({ program, exercise }: { program?: string; exercise?: string }) {
  const { t } = useTranslation();
  const data = useLibrary();
  const share = useDbQuery(['settings'], async (store) => (await readSettings(store))?.share, []);
  if (!data || !share) {
    return <p className="text-muted-foreground text-sm">{t('library.loading')}</p>;
  }
  const preselect = program
    ? { kind: 'programs' as const, id: program }
    : exercise
      ? { kind: 'exercises' as const, id: exercise }
      : undefined;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-semibold text-2xl tracking-tight">{t('share.title')}</h1>
        <p className="text-muted-foreground">{t('share.intro')}</p>
      </div>
      <ImportPanel data={data} />
      <ExportPanel
        key={`${program ?? ''}:${exercise ?? ''}`}
        data={data}
        nickname={share.nickname ?? ''}
        showNickname={share.showNickname}
        preselect={preselect}
      />
    </div>
  );
}
