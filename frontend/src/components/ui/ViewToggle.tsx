import React from 'react';
import { LayoutGrid, List } from 'lucide-react';
import { cn } from '../../utils/cn';

export type ViewMode = 'grid' | 'list';

interface ViewToggleProps {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  className?: string;
}

export const ViewToggle: React.FC<ViewToggleProps> = ({
  viewMode,
  onViewModeChange,
  className,
}) => {
  return (
    <div
      className={cn(
        'snow-button inline-flex rounded-theme border border-theme divide-x divide-theme [&>button:first-child]:rounded-l-[inherit] [&>button:last-child]:rounded-r-[inherit]',
        className,
      )}
    >
      <button
        aria-pressed={viewMode === 'grid'}
        onClick={() => onViewModeChange('grid')}
        className={cn(
          'grid place-items-center p-2 transition-colors max-md:min-h-[42px] max-md:min-w-11',
          viewMode === 'grid'
            ? 'bg-brand text-theme-on-brand'
            : 'bg-theme-secondary text-theme-muted hover:bg-theme-hover',
        )}
        aria-label="Сетка"
      >
        <LayoutGrid size={18} />
      </button>
      <button
        aria-pressed={viewMode === 'list'}
        onClick={() => onViewModeChange('list')}
        className={cn(
          'grid place-items-center p-2 transition-colors max-md:min-h-[42px] max-md:min-w-11',
          viewMode === 'list'
            ? 'bg-brand text-theme-on-brand'
            : 'bg-theme-secondary text-theme-muted hover:bg-theme-hover',
        )}
        aria-label="Список"
      >
        <List size={18} />
      </button>
    </div>
  );
};
