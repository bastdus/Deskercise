import type * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, type ButtonProps } from '@/ui/components/ui/button';

/**
 * A button that asks for a second click before acting (no browser dialog). Escape or "Cancel"
 * backs out; the confirm button takes focus so keyboard users land on it.
 */
export function ConfirmButton({
  children,
  confirmLabel,
  onConfirm,
  ...props
}: Omit<ButtonProps, 'onClick'> & { confirmLabel: string; onConfirm: () => void }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);

  useEffect(() => {
    if (asking) {
      confirmRef.current?.focus();
    } else if (wasAsking.current) {
      triggerRef.current?.focus();
    }
    wasAsking.current = asking;
  }, [asking]);

  if (!asking) {
    return (
      <Button ref={triggerRef} {...props} onClick={() => setAsking(true)}>
        {children}
      </Button>
    );
  }
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      setAsking(false);
    }
  };
  return (
    <span className="inline-flex items-center gap-1">
      <Button
        ref={confirmRef}
        size={props.size}
        variant="destructive"
        disabled={props.disabled}
        onKeyDown={onKeyDown}
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </Button>
      <Button size={props.size} variant="ghost" onKeyDown={onKeyDown} onClick={() => setAsking(false)}>
        {t('library.cancel')}
      </Button>
    </span>
  );
}
