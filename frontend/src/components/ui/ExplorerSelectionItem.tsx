import React from 'react';
import type { ViewMode } from './ViewToggle';

export function ExplorerSelectionItem({
  itemKey,
  searchMatch,
  selected,
  focused,
  viewMode,
  children,
  dropId,
  dropPurpose,
  onPointerDown,
}: {
  itemKey: string;
  searchMatch?: boolean;
  selected: boolean;
  focused: boolean;
  viewMode: ViewMode;
  children: React.ReactNode;
  dropId?: string;
  dropPurpose?: string;
  onPointerDown?: React.PointerEventHandler<HTMLDivElement>;
}) {
  return (
    <div
      data-explorer-item={itemKey}
      data-explorer-match={searchMatch || undefined}
      data-explorer-drop={dropId}
      data-drop-purpose={dropPurpose}
      onPointerDown={onPointerDown}
      data-explorer-selected={selected || undefined}
      data-explorer-focused={focused || undefined}
      data-explorer-view={viewMode}
      className="relative min-w-0 scroll-mt-44 select-none [&_a]:[-webkit-touch-callout:none]"
    >
      {children}
      {viewMode === 'list' && selected && (
        <span
          aria-hidden="true"
          role="presentation"
          className="explorer-selection-frame pointer-events-none absolute inset-0 z-[1] rounded-theme"
        />
      )}
    </div>
  );
}
