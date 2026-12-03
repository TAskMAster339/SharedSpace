import React, { useRef, useState } from 'react';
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
import { useExplorerToolbarPosition } from '../../hooks/useExplorerToolbarPosition';
import { useExplorerDesktop } from '../../hooks/useExplorerDesktop';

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
  hideInactive = false,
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
  hideInactive?: boolean;
}) {
  const [mobileMenu, setMobileMenu] = useState<MenuPoint>();
  const position = menu ?? mobileMenu;
  const allSelected = total > 0 && count === total;
  const showDrag = !!onGroupDrag && count > 1;
  const moveAction = actions.find((action) => action.kind === 'move');
  const desktop = useExplorerDesktop();
  const active = count >= (desktop ? 2 : 1) && total > 0;
  const toolbar = useRef<HTMLDivElement>(null);
  const moreTrigger = useRef<HTMLButtonElement>(null);
  const positionOnScreen = useExplorerToolbarPosition(toolbar, active);

  function dismiss() {
    setMobileMenu(undefined);
    closeMenu();
  }

  if (hideInactive && !active) return null;

  return (
    <>
      {!hideInactive && total > 0 && (
        <div className="min-h-11">
          <Button
            variant="secondary"
            size="sm"
            className="min-h-11 border border-theme bg-theme-secondary hover:border-brand"
            style={{ visibility: active ? 'hidden' : 'visible' }}
            disabled={busy || allSelected || active}
            onClick={onSelectAll}
          >
            Выбрать всё
          </Button>
        </div>
      )}
      {active && (
        <div className="contents">
          <div
            ref={toolbar}
            role={active ? 'toolbar' : undefined}
            aria-label={active ? 'Выделенные элементы' : undefined}
            data-explorer-toolbar
            data-explorer-toolbar-active={active || undefined}
            className={cn(
              active
                ? 'fixed z-40 grid rounded-theme border-2 border-brand bg-theme-secondary p-1 shadow-theme-dropdown md:p-2'
                : 'grid',
            )}
            style={
              active
                ? {
                    left: positionOnScreen?.left ?? 16,
                    width: positionOnScreen?.width ?? 'calc(100% - 32px)',
                    bottom: `calc(${positionOnScreen?.bottom ?? 16}px + env(safe-area-inset-bottom))`,
                  }
                : undefined
            }
          >
            <div
              role="group"
              aria-label="Действия с выделенным"
              aria-hidden={!active}
              className="col-start-1 row-start-1 flex min-w-0 items-center gap-1"
              style={{ opacity: active ? 1 : 0, visibility: active ? 'visible' : 'hidden' }}
            >
              {showDrag && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden min-h-11 shrink-0 cursor-grab items-center active:cursor-grabbing md:inline-flex"
                  aria-hidden={!showDrag || !active}
                  aria-label="Переместить выделенную группу"
                  title="Перетащить выделенную группу или открыть выбор папки"
                  disabled={busy || !showDrag || !active}
                  onPointerDown={onGroupDrag}
                  onClick={moveAction?.run}
                >
                  <GripVertical size={18} aria-hidden="true" />
                </Button>
              )}
              <span
                className="mr-auto grid whitespace-nowrap px-2 text-sm tabular-nums text-theme-primary"
                aria-live="polite"
              >
                <span aria-hidden="true" className="invisible col-start-1 row-start-1">
                  Выбрано: {'0'.repeat(String(total).length)}
                </span>
                <span className="col-start-1 row-start-1">Выбрано: {count}</span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                className="min-h-11 min-w-11 shrink-0 px-0"
                aria-label="Выбрать всё"
                title="Выбрать всё"
                disabled={busy || allSelected}
                onClick={onSelectAll}
              >
                <ListChecks size={20} className="mx-auto" aria-hidden="true" />
                <span className="sr-only">Выбрать всё</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="min-h-11 min-w-11 shrink-0 px-0"
                aria-label="Снять выделение"
                title="Снять выделение"
                disabled={busy}
                onClick={() => {
                  dismiss();
                  onClear();
                }}
              >
                <X size={20} className="mx-auto" aria-hidden="true" />
                <span className="sr-only">Снять выделение</span>
              </Button>
              {actions
                .filter((action) =>
                  ['download', 'favorite', 'unfavorite', 'restore'].includes(action.kind),
                )
                .map((action) => {
                  const Icon = explorerActionIcons[action.kind];
                  const favorite = action.kind === 'favorite' || action.kind === 'unfavorite';
                  return (
                    <Button
                      key={action.kind}
                      className="hidden min-h-11 min-w-11 shrink-0 items-center justify-center px-0 md:inline-flex"
                      size="sm"
                      variant={action.danger ? 'danger' : 'secondary'}
                      title={action.label}
                      aria-label={action.label}
                      disabled={busy || action.disabled}
                      onClick={action.run}
                    >
                      {favorite ? (
                        <FavoriteActionIcon isFavorite={action.kind === 'unfavorite'} size={18} />
                      ) : (
                        <Icon aria-hidden="true" size={18} />
                      )}
                    </Button>
                  );
                })}
              {actions.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-11 min-w-11 shrink-0 px-0"
                  title="Ещё действия"
                  aria-label="Действия с выделенным"
                  aria-haspopup="menu"
                  aria-expanded={!!mobileMenu}
                  disabled={busy}
                  onClick={(event) => {
                    moreTrigger.current = event.currentTarget;
                    const rect = event.currentTarget.getBoundingClientRect();
                    setMobileMenu({ x: rect.left, y: rect.bottom });
                  }}
                >
                  <MoreHorizontal size={20} className="mx-auto" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      <ContextMenu
        isOpen={active && !!position}
        position={position ?? null}
        onClose={dismiss}
        trigger={mobileMenu ? moreTrigger.current : null}
      >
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
