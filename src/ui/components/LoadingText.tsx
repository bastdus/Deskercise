import { useTranslation } from 'react-i18next';

/** Shown while a screen or its data loads. */
export function LoadingText() {
  const { t } = useTranslation();
  return <p className="text-muted-foreground text-sm">{t('library.loading')}</p>;
}
