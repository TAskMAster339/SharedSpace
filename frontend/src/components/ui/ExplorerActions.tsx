import React, { useState } from 'react';
import { MoreVertical, X } from 'lucide-react';
import { Button } from './Button';
import { ContextMenu } from './ContextMenu';

export type ExplorerAction = {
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
  onToggleAll,
  onClear,
  actions,
  menu,
  closeMenu,
}: {
  count: number;
  total: number;
  busy?: boolean;
  onToggleAll: () => void;
  onClear: () => void;
  actions: ExplorerAction[];
  menu?: MenuPoint;
  closeMenu: () => void;
}) {
  const [mobileMenu, setMobileMenu] = useState<MenuPoint>();
  const position = menu ?? mobileMenu;
  const allSelected = total > 0 && count === total;
  return (
    <>
      {total > 0 && (
        <div className="sticky top-16 z-20 rounded-theme border border-theme bg-theme-secondary p-2 md:static">
          <div className="relative grid">
            <div
              className="col-start-1 row-start-1 flex items-center transition-opacity duration-200 motion-reduce:transition-none"
              style={{ opacity: count ? 0 : 1, visibility: count ? 'hidden' : 'visible' }}
            >
              <Button
                variant="secondary"
                size="sm"
                aria-pressed={false}
                disabled={busy}
                onClick={onToggleAll}
              >
                Выбрать всё
              </Button>
            </div>
            <div
              className="col-start-1 row-start-1 flex items-center gap-1 transition-[opacity,transform] duration-200 motion-reduce:transition-none md:flex-wrap"
              style={{
                opacity: count ? 1 : 0,
                transform: count ? 'translateY(0)' : 'translateY(-4px)',
                visibility: count ? 'visible' : 'hidden',
              }}
            >
              <span
                className="mr-auto w-[10ch] shrink-0 whitespace-nowrap px-1 text-sm tabular-nums text-theme-primary md:mr-1"
                aria-live="polite"
              >
                Выбрано: {count}
              </span>
              <Button
                variant={allSelected ? 'primary' : 'secondary'}
                aria-pressed={allSelected}
                aria-label={allSelected ? 'Снять выделение' : 'Выбрать всё'}
                className="max-md:px-1"
                size="sm"
                disabled={busy}
                onClick={onToggleAll}
              >
                <span className="grid">
                  <span className={`col-start-1 row-start-1 ${allSelected ? 'invisible' : ''}`}>
                    Выбрать всё
                  </span>
                  <span className={`col-start-1 row-start-1 ${allSelected ? '' : 'invisible'}`}>
                    Снять выделение
                  </span>
                </span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={busy || allSelected}
                className="max-md:px-1"
                style={{ visibility: !count || allSelected ? 'hidden' : 'visible' }}
                onClick={onClear}
                aria-label="Снять выделение"
              >
                <X size={20} className="md:hidden" />
                <span className="hidden md:inline">Снять выделение</span>
              </Button>
              {actions.map((action) => (
                <Button
                  key={action.label}
                  className="hidden md:inline-flex"
                  size="sm"
                  variant={action.danger ? 'danger' : 'secondary'}
                  disabled={busy || action.disabled}
                  onClick={action.run}
                >
                  {action.label}
                </Button>
              ))}
              {actions.length > 0 && (
                <Button
                  variant="secondary"
                  className="px-2 md:hidden"
                  aria-label="Действия с выделенным"
                  disabled={busy}
                  onClick={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    setMobileMenu({ x: rect.left, y: rect.bottom });
                  }}
                >
                  <MoreVertical size={20} />
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      <ContextMenu
        isOpen={count > 0 && !!position}
        position={position ?? null}
        onClose={() => {
          setMobileMenu(undefined);
          closeMenu();
        }}
      >
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            role="menuitem"
            disabled={busy || action.disabled}
            className={`block w-full px-4 py-3 text-left text-sm hover:bg-theme-hover disabled:opacity-50 ${action.danger ? 'text-danger' : 'text-theme-primary'}`}
            onClick={() => {
              setMobileMenu(undefined);
              closeMenu();
              action.run();
            }}
          >
            {action.label}
          </button>
        ))}
      </ContextMenu>
    </>
  );
}
