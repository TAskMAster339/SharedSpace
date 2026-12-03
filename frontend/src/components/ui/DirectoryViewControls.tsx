import React from 'react';
import { DirectorySortMenu, DirectorySortState } from './DirectorySort';
import { ViewMode, ViewToggle } from './ViewToggle';

export function DirectoryViewControls({
  sort,
  onSortChange,
  viewMode,
  onViewModeChange,
  showViewToggle = true,
}: {
  sort: DirectorySortState;
  onSortChange: (value: DirectorySortState) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  showViewToggle?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Сортировка и вид"
      className="inline-flex shrink-0 items-center gap-2"
    >
      <DirectorySortMenu value={sort} onChange={onSortChange} />
      {showViewToggle && <ViewToggle viewMode={viewMode} onViewModeChange={onViewModeChange} />}
    </div>
  );
}
