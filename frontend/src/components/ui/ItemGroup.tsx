import React, { RefObject } from 'react';
import { ViewMode } from './ViewToggle';

interface ItemGroupProps {
  title: string;
  viewMode: ViewMode;
  children: React.ReactNode;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  sentinelRef?: RefObject<HTMLDivElement | null>;
  listHeader?: React.ReactNode;
}

export const ItemGroup: React.FC<ItemGroupProps> = ({
  title,
  viewMode,
  children,
  hasMore,
  isLoadingMore,
  sentinelRef,
  listHeader,
}) => {
  return (
    <div
      className={
        listHeader
          ? 'directory-list bg-theme-secondary border border-theme rounded-theme shadow-theme-card'
          : 'bg-theme-secondary border border-theme rounded-theme p-4 shadow-theme-card'
      }
    >
      <h2
        className={
          listHeader
            ? 'text-sm font-medium text-theme-secondary px-4 pt-4 pb-2'
            : 'text-sm font-medium text-theme-secondary mb-3'
        }
      >
        {title}
      </h2>
      {listHeader}
      {viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
          {children}
        </div>
      ) : (
        <div className={listHeader ? 'directory-list-body' : 'space-y-1'}>{children}</div>
      )}
      {hasMore && (
        <div className="mt-3 flex items-center justify-center gap-3">
          {isLoadingMore && (
            <div className="w-5 h-5 border-2 border-brand border-t-transparent rounded-[50%] animate-spin" />
          )}
          {sentinelRef && <div ref={sentinelRef} className="h-2" />}
        </div>
      )}
    </div>
  );
};
