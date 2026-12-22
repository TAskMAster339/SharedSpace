import { directoryColumns, DirectoryRowMetadata, RowDates } from './DirectorySort';
import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Folder, Film, Images, ListMusic, AudioLines } from 'lucide-react';
import { ItemStatusBadges } from './ItemStatusBadges';
import { ItemActionsMenu } from './ItemActionsMenu';
import { formatFileSize } from '../../utils/format';
import { cn } from '../../utils/cn';

interface FolderItemProps {
  id: string;
  name: string;
  sizeBytes?: number;
  to: string;
  className?: string;
  dates?: RowDates;
  description?: string;
  coverUrl?: string;
  isPlaylist?: boolean;
  isVideoFolder?: boolean;
  isPhotoFolder?: boolean;
  isMusicRoot?: boolean;
  hasShareLinks?: boolean;
  onClick?: (id: string) => void;
  onTransfer?: () => void;
  showProperties?: boolean;
  onContextMenu?: (e: React.MouseEvent, id: string) => void;
  onRename?: (id: string) => void;
  onMove?: (id: string) => void;
  onDelete?: (id: string) => void;
  onShare?: (id: string) => void;
  onCover?: (id: string) => void;
  onDrop?: (e: React.DragEvent, id: string) => void;
  onDragStart?: (e: React.DragEvent, id: string, name: string) => void;
}

export const FolderItem: React.FC<FolderItemProps> = ({
  id,
  name,
  sizeBytes,
  to,
  className,
  dates,
  description,
  coverUrl,
  isPlaylist = false,
  isVideoFolder = false,
  isPhotoFolder = false,
  isMusicRoot = false,
  hasShareLinks = false,
  onClick,
  onContextMenu,
  onTransfer,
  showProperties = false,
  onRename,
  onMove,
  onDelete,
  onShare,
  onCover,
  onDrop,
  onDragStart,
}) => {
  const FolderIcon = isVideoFolder
    ? Film
    : isMusicRoot
      ? AudioLines
      : isPlaylist
        ? ListMusic
        : isPhotoFolder
          ? Images
          : Folder;
  const [isDragOver, setIsDragOver] = useState(false);
  const dragCounter = useRef(0);
  const [contextMenuOpen, setContextMenuOpen] = useState<{ x: number; y: number } | null>(null);

  const handleDragOver = (e: React.DragEvent) => {
    if (!onDrop) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!onDrop) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current++;
    if (dragCounter.current === 1) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!onDrop) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current--;
    if (dragCounter.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!onDrop) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDragOver(false);
    onDrop(e, id);
  };

  return (
    <Link
      to={to}
      draggable={!!onDragStart}
      onDragStart={(e) => onDragStart?.(e, id, name)}
      onDragOver={handleDragOver}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={(e) => {
        if (onClick) {
          e.preventDefault();
          onClick(id);
        }
      }}
      onContextMenu={(e) => {
        if (onContextMenu) {
          onContextMenu(e, id);
        } else {
          e.preventDefault();
          e.stopPropagation();
          setContextMenuOpen({ x: e.clientX, y: e.clientY });
        }
      }}
      className={cn(
        'group flex items-center justify-between gap-3 p-3 rounded-theme transition-colors cursor-pointer',
        'bg-theme-tertiary hover:bg-theme-hover border border-theme',
        dates && directoryColumns,
        isDragOver && '!border-brand !bg-brand/20 !shadow-lg !ring-2 !ring-brand/40',
        className,
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative shrink-0 [--badge-preview-width:3rem]">
          <div className="item-list-thumbnail bg-theme-secondary shadow-theme-card">
            {coverUrl ? (
              <img
                src={coverUrl}
                alt=""
                loading="lazy"
                className="h-full w-full rounded-theme object-cover"
              />
            ) : (
              <FolderIcon size={20} className="text-brand" />
            )}
          </div>
          <ItemStatusBadges shared={hasShareLinks} />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-theme-primary font-medium truncate">{name}</p>
          <p className={cn('text-xs text-theme-muted', dates && 'directory-table-subtitle')}>
            {description ||
              (isMusicRoot
                ? 'Аудиопапка'
                : isPlaylist
                  ? 'Плейлист-папка'
                  : isPhotoFolder
                    ? 'Фото-папка'
                    : 'Папка')}
          </p>
        </div>
      </div>
      {dates && (
        <DirectoryRowMetadata
          {...dates}
          size={sizeBytes !== undefined ? formatFileSize(sizeBytes) : '—'}
        />
      )}
      <div className={cn('flex items-center gap-3 shrink-0', dates && 'directory-table-actions')}>
        {sizeBytes !== undefined && (
          <span
            className={cn(
              'text-xs text-theme-muted tabular-nums whitespace-nowrap',
              dates && 'hidden',
            )}
          >
            {formatFileSize(sizeBytes)}
          </span>
        )}
        <ItemActionsMenu
          onTransfer={onTransfer}
          properties={showProperties ? { kind: 'directory', id } : undefined}
          onRename={onRename ? () => onRename(id) : undefined}
          onMove={onMove ? () => onMove(id) : undefined}
          onShare={onShare ? () => onShare(id) : undefined}
          onCover={onCover ? () => onCover(id) : undefined}
          onDelete={onDelete ? () => onDelete(id) : undefined}
          className="shrink-0"
          openMenu={!!contextMenuOpen}
          menuPosition={contextMenuOpen}
          onCloseMenu={() => setContextMenuOpen(null)}
        />
      </div>
    </Link>
  );
};
