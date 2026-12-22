import type * as React from 'react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, type ButtonProps, buttonVariants } from '@/ui/components/ui/button';
import { cn } from '@/ui/lib/cn';
import type { Route } from '@/ui/router';
import { isPopup, openInTab } from '@/ui/surface';

/**
 * A "choose a file" button and its hint. A file picker would close the popup (D63), so there the
 * button opens `tabRoute` in a tab, where the file is chosen.
 */
export function FilePicker({
  accept,
  hint,
  tabRoute,
  size,
  disabled,
  onFile,
  children,
}: {
  accept: string;
  hint: string;
  tabRoute: Route;
  size?: ButtonProps['size'];
  disabled?: boolean;
  onFile: (file: File | undefined) => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const id = useId();
  if (isPopup()) {
    return (
      <>
        <Button size={size} variant="outline" disabled={disabled} onClick={() => void openInTab(tabRoute)}>
          {children}
        </Button>
        <span className="text-muted-foreground text-xs">{t('common.fileInTab')}</span>
      </>
    );
  }
  return (
    <>
      {/* The native picker button would speak the system's language: it stays hidden, and its label
          (in the interface language) is the visible button. */}
      <input
        id={id}
        type="file"
        accept={accept}
        className="peer sr-only"
        disabled={disabled}
        onChange={(event) => {
          onFile(event.target.files?.[0]);
          // Choosing the same file again must fire a change.
          event.target.value = '';
        }}
      />
      <label
        htmlFor={id}
        className={cn(
          buttonVariants({ variant: 'outline', size }),
          'cursor-pointer peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50',
        )}
      >
        {children}
      </label>
      <span className="text-muted-foreground text-xs">{hint}</span>
    </>
  );
}

/** Drop a file on an element: a shortcut for pointer users, `FilePicker` does the same from the keyboard. */
export function useFileDrop(onFile: (file: File | undefined) => void) {
  const [dragging, setDragging] = useState(false);
  return {
    dragging,
    dropTarget: {
      onDragOver: (event: React.DragEvent) => {
        event.preventDefault();
        setDragging(true);
      },
      onDragLeave: () => setDragging(false),
      onDrop: (event: React.DragEvent) => {
        event.preventDefault();
        setDragging(false);
        onFile(event.dataTransfer.files[0]);
      },
    },
  };
}
