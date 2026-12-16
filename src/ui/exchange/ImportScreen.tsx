import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLibrary } from '@/ui/library/use-library';
import { routeHash } from '@/ui/router';
import { ImportPanel } from './ImportPanel';

/** Import a share file. Loaded on demand: it carries the schemas (Zod). */
export function ImportScreen() {
  const { t } = useTranslation();
  const data = useLibrary();
  return (
    <div className="flex flex-col gap-4">
      <a
        href={routeHash({ screen: 'programs' })}
        className="inline-flex items-center gap-1 text-muted-foreground text-sm hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {t('library.backToPrograms')}
      </a>
      <h1 className="font-semibold text-2xl tracking-tight">{t('share.import.title')}</h1>
      {data ? <ImportPanel data={data} /> : <p className="text-muted-foreground text-sm">{t('library.loading')}</p>}
    </div>
  );
}
