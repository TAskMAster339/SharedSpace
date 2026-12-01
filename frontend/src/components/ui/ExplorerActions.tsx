import React, { useLayoutEffect, useRef, useState } from 'react';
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
  const showDrag = !!onGroupDrag && count > 1;
  const moveAction = actions.find((action) => action.kind === 'move');
  const desktop = useExplorerDesktop();
  const active = count >= (desktop ? 2 : 1) && total > 0;
  const toolbar = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState<{ left: number; width: number; height: number }>();

  useLayoutEffect(() => {
    const bar = toolbar.current;
    const placeholder = slot.current;
    if (!desktop || !active || !bar || !placeholder) {
      setPinned(undefined);
      return;
    }

    let frame = 0;
    function update() {
      const bounds = placeholder!.getBoundingClientRect();
      const top = Number.parseFloat(window.getComputedStyle(bar!).top);
      if (!(bounds.top <= top)) {
        setPinned(undefined);
        return;
      }

      const height = bar!.offsetHeight;
      setPinned((previous) =>
        previous?.left === bounds.left &&
        previous.width === bounds.width &&
        previous.height === height
          ? previous
          : { left: bounds.left, width: bounds.width, height },
      );
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }

    update();
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
    observer?.observe(placeholder);
    observer?.observe(bar);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [active, desktop]);

  function dismiss() {
    setMobileMenu(undefined);
    closeMenu();
  }

  return (
    <>
      {total > 0 && (
        <div
          ref={slot}
          className="contents md:block md:min-h-[var(--explorer-toolbar-height,0px)]"
          style={
            pinned
              ? ({
                  '--explorer-toolbar-height': `${pinned.height}px`,
                  '--explorer-toolbar-left': `${pinned.left}px`,
                  '--explorer-toolbar-width': `${pinned.width}px`,
                } as React.CSSProperties)
              : undefined
          }
        >
          <div
            ref={toolbar}
            data-explorer-toolbar
            data-explorer-toolbar-active={active || undefined}
            className={cn(
              'grid rounded-theme border p-1 md:p-2',
              active
                ? 'sticky top-[calc(var(--app-header-height)+0.75rem)] z-30 border-theme bg-theme-secondary shadow-theme-card'
                : 'border-transparent',
              active &&
                pinned &&
                'md:fixed md:left-[var(--explorer-toolbar-left)] md:w-[var(--explorer-toolbar-width)]',
            )}
          >
            <div
              className="col-start-1 row-start-1 flex items-center"
              aria-hidden={active}
              style={{ visibility: active ? 'hidden' : 'visible' }}
            >
              <Button
                variant="secondary"
                size="sm"
                className="min-h-11 self-stretch"
                disabled={busy || allSelected || active}
                onClick={onSelectAll}
              >
                Выбрать всё
              </Button>
            </div>
            <div
              role="group"
              aria-label="Действия с выделенным"
              aria-hidden={!active}
              className="col-start-1 row-start-1 flex items-center gap-1 transition-opacity md:flex-wrap duration-200 motion-reduce:transition-none"
              style={{ opacity: active ? 1 : 0, visibility: active ? 'visible' : 'hidden' }}
            >
              {(onGroupDrag || moveAction) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn(
                    'hidden min-h-11 cursor-grab items-center active:cursor-grabbing md:inline-flex',
                    !showDrag && 'invisible',
                  )}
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
                className="mr-auto grid whitespace-nowrap pl-3 pr-1 text-sm tabular-nums text-theme-primary md:mr-0 md:px-2"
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
                    {favorite ? (
                      <span className="grid">
                        <span aria-hidden="true" className="invisible col-start-1 row-start-1">
                          Убрать из избранного
                        </span>
                        <span className="col-start-1 row-start-1">{action.label}</span>
                      </span>
                    ) : (
                      action.label
                    )}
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
        </div>
      )}
      <ContextMenu isOpen={active && !!position} position={position ?? null} onClose={dismiss}>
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
