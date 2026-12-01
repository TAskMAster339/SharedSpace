import React, { useState } from 'react';
import {
  Download,
  GripVertical,
  Link2Off,
  ListChecks,
  Move,
  MoreHorizontal,
  RotateCcw,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from './Button';
import { ContextMenu } from './ContextMenu';
import { FavoriteActionIcon } from './FavoriteActionIcon';
import { cn } from '../../utils/cn';

export const explorerActionIcons = {
  move: Move,
  download: Download,
  favorite: Star,
  unfavorite: Star,
  trash: Trash2,
  restore: RotateCcw,
  unlink: Link2Off,
};

export type ExplorerActionKind = keyof typeof explorerActionIcons;
export type ExplorerAction = {
  kind: ExplorerActionKind;
  label: string;
  run: () => void;
  disabled?: boolean;
  danger?: boolean;
};
export type MenuPoint = { x: number; y: number };

export function ExplorerActions({
  count,
  total,
  busy,
  onSelectAll,
  onClear,
  actions,
  menu,
  closeMenu,
  onGroupDrag,
}: {
  count: number;
  total: number;
  busy?: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  actions: ExplorerAction[];
  menu?: MenuPoint;
  closeMenu: () => void;
  onGroupDrag?: React.PointerEventHandler<HTMLButtonElement>;
}) {
  const [mobileMenu, setMobileMenu] = useState<MenuPoint>();
  const position = menu ?? mobileMenu;
  const allSelected = total > 0 && count === total;

  function dismiss() {
    setMobileMenu(undefined);
    closeMenu();
  }

  return (
    <>
      {total > 0 && (
        <div
          data-explorer-toolbar
          data-explorer-toolbar-active={count > 0 || undefined}
          className={cn(
            'grid',
            count > 0 &&
              'sticky top-[4.75rem] z-30 rounded-theme border border-theme bg-theme-secondary p-1 shadow-theme-card md:p-2',
          )}
        >
          <div
            className="col-start-1 row-start-1 flex items-center"
            aria-hidden={count > 0}
            style={{ visibility: count > 0 ? 'hidden' : 'visible' }}
          >
            <Button
              variant="secondary"
              size="sm"
              className="min-h-11"
              disabled={busy || count > 0}
              onClick={onSelectAll}
            >
              Выбрать всё
            </Button>
          </div>
          <div
            role="group"
            aria-label="Действия с выделенным"
            aria-hidden={count === 0}
            className="col-start-1 row-start-1 flex items-center gap-1 transition-opacity md:flex-wrap duration-200 motion-reduce:transition-none"
            style={{ opacity: count > 0 ? 1 : 0, visibility: count > 0 ? 'visible' : 'hidden' }}
          >
            {onGroupDrag && count > 1 && (
              <Button
                variant="ghost"
                size="sm"
                className="hidden min-h-11 cursor-grab items-center active:cursor-grabbing md:inline-flex"
                aria-label="Переместить выделенную группу"
                title="Перетащить выделенную группу или открыть выбор папки"
                disabled={busy}
                onPointerDown={onGroupDrag}
                onClick={actions.find((action) => action.kind === 'move')?.run}
              >
                <GripVertical size={18} aria-hidden="true" />
              </Button>
            )}
            <span
              className="mr-auto whitespace-nowrap pl-3 pr-1 text-sm tabular-nums text-theme-primary md:mr-0 md:px-2"
              aria-live="polite"
            >
              Выбрано: {count}
            </span>
            <Button
              variant="secondary"
              size="sm"
              className="min-h-11 max-md:min-w-11 max-md:px-0"
              aria-label="Выбрать всё"
              title="Выбрать всё"
              disabled={busy || allSelected}
              onClick={onSelectAll}
            >
              <ListChecks size={20} className="mx-auto md:hidden" aria-hidden="true" />
              <span className="hidden md:inline">Выбрать всё</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="min-h-11 max-md:min-w-11 max-md:px-0"
              aria-label="Снять выделение"
              title="Снять выделение"
              disabled={busy}
              onClick={() => {
                dismiss();
                onClear();
              }}
            >
              <X size={20} className="mx-auto md:hidden" aria-hidden="true" />
              <span className="hidden md:inline">Снять выделение</span>
            </Button>
            {actions.map((action) => {
              const Icon = explorerActionIcons[action.kind];
              const favorite = action.kind === 'favorite' || action.kind === 'unfavorite';
              return (
                <Button
                  key={action.kind}
                  className="hidden min-h-10 items-center gap-2 md:inline-flex"
                  size="sm"
                  variant={action.danger ? 'danger' : 'secondary'}
                  title={action.label}
                  disabled={busy || action.disabled}
                  onClick={action.run}
                >
                  {favorite ? (
                    <FavoriteActionIcon isFavorite={action.kind === 'unfavorite'} size={16} />
                  ) : (
                    <Icon aria-hidden="true" size={16} />
                  )}
                  {action.label}
                </Button>
              );
            })}
            {actions.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                className="min-h-11 min-w-11 px-0 md:hidden"
                aria-label="Действия с выделенным"
                aria-haspopup="menu"
                aria-expanded={!!mobileMenu}
                disabled={busy}
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  setMobileMenu({ x: rect.left, y: rect.bottom });
                }}
              >
                <MoreHorizontal size={20} className="mx-auto" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      )}
      <ContextMenu isOpen={count > 0 && !!position} position={position ?? null} onClose={dismiss}>
        {actions.map((action) => {
          const Icon = explorerActionIcons[action.kind];
          const favorite = action.kind === 'favorite' || action.kind === 'unfavorite';
          return (
            <button
              key={action.kind}
              type="button"
              role="menuitem"
              title={action.label}
              disabled={busy || action.disabled}
              className={cn(
                'group flex w-full items-center gap-3 px-4 py-3.5 text-left text-base transition-colors hover:bg-theme-hover disabled:opacity-50 sm:px-3 sm:py-2 sm:text-sm',
                'text-theme-secondary focus-visible:bg-theme-hover',
              )}
              onClick={() => {
                dismiss();
                action.run();
              }}
            >
              {favorite ? (
                <FavoriteActionIcon isFavorite={action.kind === 'unfavorite'} />
              ) : (
                <Icon
                  size={18}
                  aria-hidden="true"
                  className={cn(
                    'transition-colors',
                    action.danger || action.kind === 'unlink'
                      ? 'group-hover:text-red-500 group-focus-visible:text-red-500'
                      : 'group-hover:text-brand group-focus-visible:text-brand',
                  )}
                />
              )}
              {action.label}
            </button>
          );
        })}
      </ContextMenu>
    </>
  );
}
