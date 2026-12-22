import React from 'react';
import playIcon from '../../assets/video/play.svg';
import menuIcon from '../../assets/video/more.svg';
import { Link } from 'react-router-dom';
import { FilePreview } from './FilePreview';
import { GridItemCaption } from './GridItemCaption';
import { ItemStatusBadges } from './ItemStatusBadges';
import { useGridItemMenu } from './useGridItemMenu';
import { ItemActionsMenu } from './ItemActionsMenu';
import { cn } from '../../utils/cn';
import { FileIconType } from '../../utils/fileType';
import { canEditOfficeFile } from '../../utils/officeFormats';

interface FileGridItemProps {
  previewVersion?: string;
  id: string;
  name: string;
  size: string;
  type: FileIconType | string;
  to: string;
  className?: string;
  videoDate?: string;
  videoSrc?: string;
  coverUrl?: string;
  isFavorite?: boolean;
  hasShareLinks?: boolean;
  onClick?: (id: string) => void;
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

export const FileGridItem: React.FC<FileGridItemProps> = ({
  previewVersion,
  id,
  name,
  size,
  type,
  to,
  className,
  videoDate,
  videoSrc,
  coverUrl,
  isFavorite = false,
  hasShareLinks = false,
  onClick,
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
  const menu = useGridItemMenu(onContextMenu && ((event) => onContextMenu(event, id)));

  return (
    <div
      className={cn(
        videoDate ? 'video-tile' : 'flex min-w-0 flex-col items-center pb-2',
        className,
      )}
    >
      <Link
        to={to}
        aria-label={name}
        draggable={!!onDragStart}
        onDragStart={(e) => onDragStart?.(e, id, name)}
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
        className="file-item-link item-grid-preview cursor-pointer p-3 [-webkit-touch-callout:none]"
      >
        {coverUrl && !videoDate ? (
          <img
            src={coverUrl}
            alt=""
            loading="lazy"
            className="h-full w-full rounded-theme object-cover"
          />
        ) : (
          <FilePreview
            key={previewVersion}
            tile={!!videoDate}
            videoSrc={videoSrc}
            fileId={id}
            type={type}
            size={64}
            fill
            className="file-item-icon transition-colors"
          />
        )}
        {videoDate && (
          <>
            <span className="absolute inset-0 bg-[linear-gradient(180deg,transparent_22%,rgba(0,0,0,0.75)_100%)]" />
            <img alt="" src={playIcon} className="absolute drop-shadow" />
            <span className="absolute bottom-2 left-3 right-3 text-white">
              <span className="block truncate text-sm font-medium" title={name}>
                {name}
              </span>
              <span className="block pr-12 text-xs text-white/80">
                {new Date(videoDate).toLocaleDateString('ru-RU')}
              </span>
            </span>
          </>
        )}
        <ItemStatusBadges
          className={videoDate ? 'mr-8' : undefined}
          grid
          favorite={isFavorite}
          shared={hasShareLinks}
        />
      </Link>
      {!videoDate && <GridItemCaption name={name} size={size} />}

      <div
        className={
          videoDate
            ? 'absolute right-1 top-1 z-10 rounded-theme bg-black/30'
            : 'flex items-center justify-center'
        }
      >
        <ItemActionsMenu
          together={together}
          triggerImage={videoDate ? menuIcon : undefined}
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
          iconSize={16}
          openMenu={!!menu.position}
          menuPosition={menu.position}
          onCloseMenu={menu.close}
          contextAnchor={menu.anchor}
        />
      </div>
    </div>
  );
};
