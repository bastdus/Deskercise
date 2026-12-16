import { ChevronDown, Copy, EllipsisVertical, Pencil, Share2, Trash2 } from 'lucide-react';
import type * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/ui/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/ui/components/ui/dropdown-menu';
import { cn } from '@/ui/lib/cn';
import { navigate, type Route } from '@/ui/router';

/** Where a row's menu leads, and how it deletes. */
export interface RowActions {
  edit: Route;
  duplicate: Route;
  /** Saves a share file at once. */
  onShare: () => void;
  onDelete: () => void;
  deleting: boolean;
}

/** Edit, duplicate, share, delete (asked twice, inside the menu). */
function RowMenu({ name, actions }: { name: string; actions: RowActions }) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  return (
    <DropdownMenu onOpenChange={(open) => (open ? undefined : setConfirming(false))}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('library.actionsNamed', { name })}
          title={t('library.actions')}
        >
          <EllipsisVertical aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => navigate(actions.edit)}>
          <Pencil aria-hidden="true" />
          {t('library.edit')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate(actions.duplicate)}>
          <Copy aria-hidden="true" />
          {t('library.duplicate')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={actions.onShare}>
          <Share2 aria-hidden="true" />
          {t('library.share')}
        </DropdownMenuItem>
        <DropdownMenuItem
          destructive
          disabled={actions.deleting}
          onSelect={(event) => {
            if (!confirming) {
              // Keep the menu open: the same item now asks to confirm.
              event.preventDefault();
              setConfirming(true);
              return;
            }
            actions.onDelete();
          }}
        >
          <Trash2 aria-hidden="true" />
          {confirming ? t('library.confirmDelete') : t('library.delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * One program or exercise in a list (D70): the name on one line, unfolding on click to its
 * details, with every action in a menu so the name keeps the room.
 */
export function LibraryRow({
  id,
  name,
  accentClass,
  badge,
  open,
  onToggle,
  actions,
  children,
}: {
  id: string;
  name: string;
  accentClass?: string;
  badge?: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  actions: RowActions;
  children: React.ReactNode;
}) {
  const detailsId = `row-${id}-details`;
  return (
    <li className="flex overflow-hidden rounded-xl border bg-card shadow-sm">
      {accentClass ? <span aria-hidden="true" className={cn('w-1.5 shrink-0', accentClass)} /> : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-1 p-1">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={onToggle}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <h2 className="min-w-0 truncate font-medium" title={name}>
              {name}
            </h2>
            {badge}
            <ChevronDown
              aria-hidden="true"
              className={cn('ml-auto size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
            />
          </button>
          <RowMenu name={name} actions={actions} />
        </div>
        {open ? (
          <div id={detailsId} className="px-3 pb-3">
            {children}
          </div>
        ) : null}
      </div>
    </li>
  );
}
