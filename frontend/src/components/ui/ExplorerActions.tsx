import React, { useState } from 'react';
import {
  Download,
  Link2Off,
  ListChecks,
  Move,
  RotateCcw,
  Star,
  StarOff,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from './Button';
import { ContextMenu } from './ContextMenu';
import { cn } from '../../utils/cn';

export const explorerActionIcons = {
  move: Move,
  download: Download,
  favorite: Star,
  unfavorite: StarOff,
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
}: {
  count: number;
  total: number;
  busy?: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  actions: ExplorerAction[];
  menu?: MenuPoint;
  closeMenu: () => void;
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
          className={cn(
            'grid rounded-theme border p-1 md:p-2',
            count > 0
              ? 'sticky top-16 z-30 border-theme bg-theme-secondary shadow-theme-card'
              : 'border-transparent md:border-theme md:bg-theme-secondary',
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
            <span
              className="mr-auto whitespace-nowrap px-1 text-sm tabular-nums text-theme-primary md:mr-0 md:px-2"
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
                  <Icon aria-hidden="true" size={16} />
                  {action.label}
                </Button>
              );
            })}
            {actions.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                className="min-h-11 px-2 md:hidden"
                aria-haspopup="menu"
                aria-expanded={!!mobileMenu}
                disabled={busy}
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  setMobileMenu({ x: rect.left, y: rect.bottom });
                }}
              >
                Действия
              </Button>
            )}
          </div>
        </div>
      )}
      <ContextMenu isOpen={count > 0 && !!position} position={position ?? null} onClose={dismiss}>
        {actions.map((action) => {
          const Icon = explorerActionIcons[action.kind];
          return (
            <button
              key={action.kind}
              type="button"
              role="menuitem"
              title={action.label}
              disabled={busy || action.disabled}
              className={cn(
                'group flex w-full items-center gap-3 px-4 py-3.5 text-left text-base transition-colors hover:bg-theme-hover disabled:opacity-50 sm:px-3 sm:py-2 sm:text-sm',
                action.danger ? 'text-danger' : 'text-theme-secondary',
              )}
              onClick={() => {
                dismiss();
                action.run();
              }}
            >
              <Icon
                size={18}
                aria-hidden="true"
                className={action.danger ? '' : 'group-hover:text-brand'}
              />
              {action.label}
            </button>
          );
        })}
      </ContextMenu>
    </>
  );
}
