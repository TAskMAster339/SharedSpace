import React, { RefObject } from 'react';
import { DirectorySortHeaders, DirectorySortState } from './DirectorySort';
import { ViewMode } from './ViewToggle';
import { cn } from '../../utils/cn';

type Pagination = {
  hasMore: boolean;
  loading: boolean;
  sentinelRef: RefObject<HTMLDivElement | null>;
};

export function DirectoryContentsView({
  viewMode,
  sort,
  onSortChange,
  directories,
  files,
  children,
}: {
  viewMode: ViewMode;
  sort: DirectorySortState;
  onSortChange: (value: DirectorySortState) => void;
  directories: Pagination;
  files: Pagination;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label="Содержимое папки"
      data-explorer-background
      className={cn(
        'rounded-theme border border-theme bg-theme-secondary shadow-theme-card',
        viewMode === 'list' ? 'directory-list' : 'space-y-3 p-4',
      )}
    >
      {viewMode === 'list' && <DirectorySortHeaders value={sort} onChange={onSortChange} />}
      <div
        className={
          viewMode === 'list'
            ? 'directory-list-body'
            : 'grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6'
        }
      >
        {children}
      </div>
      {directories.hasMore && <div ref={directories.sentinelRef} className="h-2" />}
      {files.hasMore && <div ref={files.sentinelRef} className="h-2" />}
      {(directories.loading || files.loading) && (
        <p role="status" className="text-sm text-theme-muted">
          Загрузка…
        </p>
      )}
    </section>
  );
}
