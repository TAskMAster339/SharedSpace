import folderIcon from '../../assets/video/folder.svg';
import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Folder, Film, Images, ListMusic, AudioLines } from 'lucide-react';
import { GridItemCaption } from './GridItemCaption';
import { ItemStatusBadges } from './ItemStatusBadges';
import { useGridItemMenu } from './useGridItemMenu';
import { ItemActionsMenu } from './ItemActionsMenu';
import { formatFileSize } from '../../utils/format';
import { cn } from '../../utils/cn';

interface FolderGridItemProps {
  id: string;
  name: string;
  sizeBytes?: number;
  to: string;
  className?: string;
  coverUrl?: string;
  videoDate?: string;
  videoCount?: number;
  isPlaylist?: boolean;
  isPhotoFolder?: boolean;
  isMusicRoot?: boolean;
  hasShareLinks?: boolean;
  onClick?: (id: string) => void;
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

export const FolderGridItem: React.FC<FolderGridItemProps> = ({
  id,
  name,
  sizeBytes,
  to,
  className,
  coverUrl,
  videoDate,
  videoCount,
  isPlaylist = false,
  isPhotoFolder = false,
  isMusicRoot = false,
  hasShareLinks = false,
  onClick,
  onContextMenu,
  showProperties = false,
  onRename,
  onMove,
  onDelete,
  onShare,
  onCover,
  onDrop,
  onDragStart,
}) => {
  const FolderIcon =
    videoCount !== undefined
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
  const menu = useGridItemMenu(onContextMenu && ((event) => onContextMenu(event, id)));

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
    <div
      className={cn(
        videoDate ? 'video-folder' : 'flex min-w-0 flex-col items-center pb-2',
        className,
      )}
    >
      <Link
        to={to}
        style={
          !videoDate && videoCount !== undefined
            ? { aspectRatio: '16 / 9', maxWidth: 'none' }
            : undefined
        }
        aria-label={name}
        draggable={!!onDragStart}
        onDragStart={(e) => onDragStart?.(e, id, name)}
        onDragOver={handleDragOver}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={(e) => {
          if (menu.consumeLongPress()) {
            e.preventDefault();
            return;
          }
          if (onClick) {
            e.preventDefault();
            onClick(id);
          }
        }}
        ref={menu.anchor}
        {...menu.handlers}
        className={cn(
          'item-grid-preview cursor-pointer [-webkit-touch-callout:none]',
          isDragOver && '!border-brand !bg-brand/20 !shadow-lg !ring-2 !ring-brand/40',
        )}
      >
        {videoDate ? (
          <>
            <span className="flex w-full justify-between items-start gap-2">
              <img alt="" src={folderIcon} />
              <span className="text-right text-xs text-theme-muted">
                Последнее изменение: {new Date(videoDate).toLocaleDateString('ru-RU')}
              </span>
            </span>
            <span className="line-clamp-2 w-full text-xl font-semibold text-theme-primary [overflow-wrap:anywhere]">
              {name}
            </span>
            <span className="mt-auto text-sm text-theme-muted">
              {videoCount !== undefined ? videoCount + ' видео · ' : ''}
              {sizeBytes !== undefined ? formatFileSize(sizeBytes) : ''}
            </span>
          </>
        ) : coverUrl ? (
          <img
            src={coverUrl}
            alt=""
            loading="lazy"
            className="h-full w-full rounded-theme object-cover"
          />
        ) : (
          <FolderIcon size={64} strokeWidth={1.5} className="text-brand" />
        )}
        <ItemStatusBadges grid shared={hasShareLinks} />
      </Link>
      {!videoDate && (
        <GridItemCaption
          name={name}
          size={
            sizeBytes === undefined
              ? '—'
              : (videoCount === undefined ? '' : videoCount + ' видео · ') +
                formatFileSize(sizeBytes)
          }
        />
      )}

      <ItemActionsMenu
        properties={showProperties ? { kind: 'directory', id } : undefined}
        onRename={onRename ? () => onRename(id) : undefined}
        onMove={onMove ? () => onMove(id) : undefined}
        onShare={onShare ? () => onShare(id) : undefined}
        onCover={onCover ? () => onCover(id) : undefined}
        onDelete={onDelete ? () => onDelete(id) : undefined}
        iconSize={16}
        openMenu={!!menu.position}
        menuPosition={menu.position}
        onCloseMenu={menu.close}
        contextAnchor={menu.anchor}
      />
    </div>
  );
};
