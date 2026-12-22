import { DashboardPin } from './DashboardPin';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MoreVertical,
  ExternalLink,
  Trash2,
  Move,
  UserRoundCheck,
  Users,
  Share2,
  Download,
  Image,
  Pencil,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { Link, useNavigate } from 'react-router-dom';
import { getDocumentHistory } from '../../api/documents';
import { useAuthStore } from '../../store/authStore';
import { ContextMenu } from './ContextMenu';
import { FavoriteActionIcon } from './FavoriteActionIcon';
import { ItemPropertiesAction, PropertiesTarget } from './ItemProperties';

export interface ItemActionsMenuProps {
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onRename?: () => void;
  onDelete?: () => void;
  onTransfer?: () => void;
  onMove?: () => void;
  together?: { label: string; run: () => void };
  onShare?: () => void;
  onDownload?: () => void;
  onConvert?: () => void;
  onCover?: () => void;
  properties?: PropertiesTarget;
  documentId?: string;
  className?: string;
  triggerImage?: string;
  iconSize?: number;
  contextAnchor?: React.RefObject<HTMLElement>;
  portalTarget?: HTMLElement | null;
  dropdown?: boolean;
  openFilePath?: string;
  shareLabel?: string;
  openMenu?: boolean;
  onCloseMenu?: () => void;
  menuPosition?: { x: number; y: number } | null;
}

const EditDocumentMenuItem: React.FC<{ id: string; onSelect: () => void }> = ({ id, onSelect }) => {
  const [canEdit, setCanEdit] = useState(false);
  const token = useAuthStore((state) => state.accessToken);
  const navigate = useNavigate();

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    getDocumentHistory(token, id, controller.signal)
      .then((history) => {
        if (!controller.signal.aborted) setCanEdit(history.can_edit);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [id, token]);

  if (!canEdit) return null;

  return (
    <button
      type="button"
      role="menuitem"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onSelect();
        navigate(`/files/${id}/edit`);
      }}
      className="group flex w-full items-center gap-3 px-4 py-3.5 text-base text-theme-secondary transition-colors hover:bg-theme-hover sm:px-3 sm:py-2 sm:text-sm"
    >
      <Pencil size={18} className="group-hover:text-brand transition-colors" aria-hidden="true" />
      Редактировать
    </button>
  );
};

const MENU_WIDTH = 216;
const GAP = 4;

export const ItemActionsMenu: React.FC<ItemActionsMenuProps> = ({
  isFavorite = false,
  onToggleFavorite,
  onRename,
  onDelete,
  onTransfer,
  onMove,
  together,
  onShare,
  onDownload,
  onConvert,
  onCover,
  properties,
  documentId,
  className,
  triggerImage,
  iconSize = 18,
  contextAnchor,
  portalTarget,
  dropdown,
  openFilePath,
  shareLabel = 'Поделиться ссылкой',
  openMenu,
  onCloseMenu,
  menuPosition,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const getTrigger = () => contextAnchor?.current ?? triggerRef.current;
  const menuWidth = dropdown ? 248 : MENU_WIDTH;

  useEffect(() => {
    if (!openMenu) return;
    setIsOpen(true);
  }, [openMenu]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    setPosition({ x: rect.right - menuWidth, y: rect.bottom + GAP });
  }, [menuWidth]);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setPosition(null);
    onCloseMenu?.();
  }, [onCloseMenu]);

  useEffect(() => {
    if (menuPosition && isOpen) {
      setPosition(menuPosition);
    }
  }, [menuPosition, isOpen]);

  const hasOtherActions =
    onToggleFavorite ||
    onRename ||
    onDelete ||
    onTransfer ||
    onMove ||
    together ||
    onShare ||
    onDownload ||
    onConvert ||
    onCover ||
    openFilePath;
  if (!hasOtherActions && !properties) return null;

  const handleSelect = (e: React.MouseEvent, action: () => void) => {
    e.preventDefault();
    e.stopPropagation();
    if (portalTarget || openFilePath) getTrigger()?.focus({ preventScroll: true });
    handleClose();
    action();
  };

  const menuItems = (
    <div>
      {isOpen && documentId && <EditDocumentMenuItem id={documentId} onSelect={handleClose} />}
      {openFilePath && (
        <Link
          role="menuitem"
          to={openFilePath}
          onClick={(event) => {
            event.stopPropagation();
            handleClose();
          }}
          className="flex items-center gap-3 px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover sm:px-3 sm:py-2 sm:text-sm"
        >
          <ExternalLink size={18} aria-hidden="true" />
          Открыть файл
        </Link>
      )}
      {onDownload && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => handleSelect(e, onDownload)}
          className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
        >
          <Download size={18} className="group-hover:text-brand transition-colors" />
          Скачать файл
        </button>
      )}
      {onConvert && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => handleSelect(e, onConvert)}
          className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
        >
          <Image size={18} className="group-hover:text-purple-500 transition-colors" />
          Конвертировать
        </button>
      )}
      {(onDownload || onConvert) &&
        (onRename || onShare || onMove || onToggleFavorite || onDelete) && (
          <div className="border-t border-theme my-1" />
        )}
      {onCover && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => handleSelect(e, onCover)}
          className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
        >
          <Image
            size={18}
            aria-hidden="true"
            className="group-hover:text-brand transition-colors"
          />
          Обложка
        </button>
      )}
      {together && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => handleSelect(e, together.run)}
          className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
        >
          <Users size={18} />
          {together.label}
        </button>
      )}
      {onShare && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => handleSelect(e, onShare)}
          className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
        >
          <Share2 size={18} className="group-hover:text-green-500 transition-colors" />
          {shareLabel}
        </button>
      )}
      {onRename && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => handleSelect(e, onRename)}
          className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
        >
          <Pencil size={18} className="group-hover:text-brand transition-colors" />
          Переименовать
        </button>
      )}
      {onMove && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => handleSelect(e, onMove)}
          className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
        >
          <Move size={18} className="group-hover:text-brand transition-colors" />
          Переместить
        </button>
      )}
      {onTransfer && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => handleSelect(e, onTransfer)}
          className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
        >
          <UserRoundCheck size={18} className="group-hover:text-brand transition-colors" />
          Передать владение
        </button>
      )}
      {onToggleFavorite && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => handleSelect(e, onToggleFavorite)}
          className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
        >
          <FavoriteActionIcon isFavorite={!!isFavorite} />
          {isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'}
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => handleSelect(e, onDelete)}
          className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
        >
          <Trash2 size={18} className="group-hover:text-red-500 transition-colors" />
          <span className="whitespace-nowrap">Удалить</span>
        </button>
      )}
      {isOpen && properties?.kind === 'directory' && (
        <DashboardPin id={properties.id} close={handleClose} />
      )}
      {properties && (
        <ItemPropertiesAction
          target={properties}
          separated={!!hasOtherActions}
          focusTarget={getTrigger}
          onSelect={handleClose}
        />
      )}
    </div>
  );

  return (
    <div className={cn('relative inline-flex', className)}>
      {(!contextAnchor || triggerImage) && (
        <button
          ref={triggerRef}
          data-explorer-item-menu
          type="button"
          aria-label="Открыть меню действий"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!menuPosition) updatePosition();
            setIsOpen((prev) => !prev);
          }}
          className={cn(
            'p-2 md:-m-1 rounded-theme text-theme-muted hover:text-theme-primary hover:bg-theme-hover transition-colors',
            contextAnchor,
          )}
        >
          {triggerImage ? <img alt="" src={triggerImage} /> : <MoreVertical size={iconSize} />}
        </button>
      )}

      <ContextMenu
        isOpen={isOpen}
        onClose={handleClose}
        position={position}
        width={menuWidth}
        trigger={contextAnchor || properties || portalTarget || openFilePath ? getTrigger() : null}
        portalTarget={portalTarget}
        dropdown={dropdown}
      >
        {menuItems}
      </ContextMenu>
    </div>
  );
};
