import { useTranslation } from 'react-i18next';
import { cn } from '@/ui/lib/cn';

/**
 * The Deskercise mark: a sprout in a pot, drawn in code (the same shapes as
 * assets/icon.svg). Decorative, so it is hidden from screen readers.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={cn('size-8 shrink-0', className)}>
      <rect width="64" height="64" rx="16" className="fill-primary" />
      <path d="M32 44V27" className="stroke-primary-foreground" strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d="M32 33C23 33 16.5 27.5 16 18c9 0 15.5 5.5 16 15Z" className="fill-primary-foreground" opacity="0.85" />
      <path d="M32 28c.5-9.5 7-15 16-15-.5 9.5-7 15-16 15Z" className="fill-primary-foreground" />
      <path d="M19 41h26l-3.5 13a3 3 0 0 1-2.9 2.2H25.4a3 3 0 0 1-2.9-2.2L19 41Z" className="fill-primary-foreground" />
    </svg>
  );
}

/** The mark followed by the product name. */
export function Logo({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <span className={cn('inline-flex items-center gap-2 font-semibold text-lg tracking-tight', className)}>
      <LogoMark />
      {t('common.appName')}
    </span>
  );
}
