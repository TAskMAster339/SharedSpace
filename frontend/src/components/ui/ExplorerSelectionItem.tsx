import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../utils/cn';
import type { ViewMode } from './ViewToggle';

export function ExplorerSelectionItem({
  itemKey,
  name,
  selected,
  active,
  viewMode,
  disabled,
  onToggle,
  children,
}: {
  itemKey: string;
  name: string;
  selected: boolean;
  active: boolean;
  viewMode: ViewMode;
  disabled?: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      data-explorer-item={itemKey}
      data-explorer-selected={selected ? 'true' : undefined}
      className={cn(
        'relative min-w-0 select-none transition-[padding] duration-200 motion-reduce:transition-none',
        '[&_a]:[-webkit-touch-callout:none]',
        viewMode === 'grid' && 'pt-1.5',
        viewMode === 'list' && (active ? 'pl-10 md:pl-3' : 'pl-0'),
      )}
    >
      {active && (
        <button
          type="button"
          aria-label={`Выбор: «${name}»`}
          aria-pressed={selected}
          disabled={disabled}
          onClick={onToggle}
          className={cn(
            'absolute z-10 grid size-8 place-items-center rounded-theme border md:hidden',
            viewMode === 'list' ? 'left-1 top-1/2 -translate-y-1/2' : 'right-1 bottom-1',
            selected
              ? 'border-brand bg-brand text-theme-on-brand'
              : 'border-brand bg-theme-secondary',
          )}
        >
          {selected && <Check size={18} />}
        </button>
      )}
      <div className="relative min-w-0 h-full">
        {children}
        {selected && (
          <span
            aria-hidden="true"
            className={cn(
              'explorer-selection-frame pointer-events-none absolute inset-0 z-[1] rounded-theme',
              viewMode === 'grid' && '-top-1.5',
            )}
          />
        )}
      </div>
    </div>
  );
}
