import { directoryColumns, DirectoryRowMetadata, RowDates } from './DirectorySort';
import { TrackFavoriteButton } from './TrackFavoriteButton';
import React, { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { FilePreview } from './FilePreview';
import { ItemStatusBadges } from './ItemStatusBadges';
import { ItemActionsMenu } from './ItemActionsMenu';
import { cn } from '../../utils/cn';
import { FileIconType } from '../../utils/fileType';
import { canEditOfficeFile } from '../../utils/officeFormats';

interface FileItemProps {
  previewVersion?: string;
  id: string;
  name: string;
  date: string;
  size: string;
  type: FileIconType | string;
  to: string;
  className?: string;
  dates?: RowDates;
  coverUrl?: string;
  isFavorite?: boolean;
  hasShareLinks?: boolean;
  onClick?: (id: string) => void;
  onPlaybackToggle?: () => void;
  playbackSelected?: boolean;
  playing?: boolean;
  onTransfer?: () => void;
  showProperties?: boolean;
  onContextMenu?: (e: React.MouseEvent, id: string) => void;
  onToggleFavorite?: (id: string) => void;
  onRename?: (id: string) => void;
  onDelete?: (id: string) => void;
  onMove?: (id: string) => void;
  together?: { label: string; run: () => void };
  onShare?: (id: string) => void;
  onDownload?: (id: string) => void;
  onConvert?: (id: string) => void;
  onDragStart?: (e: React.DragEvent, id: string, name: string) => void;
}

export const FileItem: React.FC<FileItemProps> = ({
  previewVersion,
  id,
  name,
  date,
  size,
  type,
  to,
  className,
  dates,
  coverUrl,
  isFavorite = false,
  hasShareLinks = false,
  onClick,
  onPlaybackToggle,
  playbackSelected = false,
  playing = false,
  onContextMenu,
  onTransfer,
  showProperties = false,
  onToggleFavorite,
  onRename,
  onDelete,
  onMove,
  together,
  onShare,
  onDownload,
  onConvert,
  onDragStart,
}) => {
  const [contextMenuOpen, setContextMenuOpen] = useState<{ x: number; y: number } | null>(null);

  const row = (
    <Link
      key={id}
      to={to}
      draggable={!!onDragStart}
      onDragStart={(e) => onDragStart?.(e, id, name)}
      onClick={(e) => {
        if (
          onPlaybackToggle &&
          window.matchMedia?.('(max-width: 767px)')?.matches &&
          !e.altKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.shiftKey
        ) {
          e.preventDefault();
          onPlaybackToggle();
        } else if (onClick) {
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
        'file-item-link flex items-center justify-between p-3 rounded-theme transition-colors cursor-pointer',
        'bg-theme-tertiary hover:bg-theme-hover border border-theme',
        dates && directoryColumns,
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
              <FilePreview
                key={previewVersion}
                fileId={id}
                type={type}
                size={20}
                fill
                className="file-item-icon transition-colors"
              />
            )}
          </div>
          <ItemStatusBadges
            favorite={isFavorite}
            shared={hasShareLinks}
            className={onPlaybackToggle ? 'z-20' : undefined}
          />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-theme-primary font-medium truncate">{name}</p>
          <p className={cn('text-xs text-theme-muted', dates && 'directory-table-subtitle')}>
            {date}
          </p>
        </div>
      </div>
      {dates && <DirectoryRowMetadata {...dates} size={size} />}
      <div
        className={cn(
          'flex items-center gap-1 sm:gap-3 shrink-0 ml-2',
          dates && 'directory-table-actions',
        )}
      >
        {!dates && <span className="text-xs text-theme-muted hidden sm:inline">{size}</span>}
        {type === 'audio' && onPlaybackToggle && onToggleFavorite && (
          <TrackFavoriteButton fileId={id} />
        )}
        <ItemActionsMenu
          together={together}
          documentId={showProperties && canEditOfficeFile(name) ? id : undefined}
          onTransfer={onTransfer}
          properties={showProperties ? { kind: 'file', id } : undefined}
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(id) : undefined}
          onRename={onRename ? () => onRename(id) : undefined}
          onDelete={onDelete ? () => onDelete(id) : undefined}
          onMove={onMove ? () => onMove(id) : undefined}
          onShare={onShare ? () => onShare(id) : undefined}
          onDownload={onDownload ? () => onDownload(id) : undefined}
          onConvert={onConvert ? () => onConvert(id) : undefined}
          openMenu={!!contextMenuOpen}
          menuPosition={contextMenuOpen}
          onCloseMenu={() => setContextMenuOpen(null)}
        />
      </div>
    </Link>
  );
  if (!onPlaybackToggle) return row;

  const PlaybackIcon = playing ? Pause : Play;
  return (
    <div className="relative isolate">
      {row}
      <button
        type="button"
        data-explorer-play
        aria-label={`${playing ? 'Пауза' : 'Воспроизвести'}: ${name}`}
        className={cn(
          'absolute left-[13px] top-1/2 z-10 grid size-12 -translate-y-1/2 place-items-center rounded-theme text-theme-on-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2 motion-safe:transition-opacity',
          playbackSelected || playing ? 'bg-brand' : 'md:bg-brand max-md:[&>svg]:hidden',
          !playing &&
            'md:[@media(hover:hover)]:opacity-0 md:hover:!opacity-100 md:focus-visible:!opacity-100',
        )}
        onClick={onPlaybackToggle}
      >
        <PlaybackIcon size={20} fill="currentColor" aria-hidden="true" />
      </button>
    </div>
  );
};
