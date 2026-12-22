import { rememberOpenedFile } from '../../api/dashboard';
import { useAuthStore } from '../../store/authStore';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Image, Minus, Plus, Star, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getFileContentUrl, getFilePreviewUrl } from '../../api/files';
import { ItemActionsMenu, ItemActionsMenuProps } from './ItemActionsMenu';
import { useToastStore } from '../../hooks/useToast';
import { usePhotoGestures } from './usePhotoGestures';
import './PhotoGallery.css';

interface Photo {
  owner_id?: string;
  id: string;
  filename: string;
  url?: string;
  cover_url?: string;
}

interface Props {
  photos: Photo[];
  renderTile?: (id: string, tile: React.ReactElement) => React.ReactNode;
  token?: string | null;
  favorites?: ReadonlySet<string>;
  onFavorite?: (id: string) => void;
  getActions?: (photo: Photo, inViewer: boolean) => ItemActionsMenuProps;
  getFilePath?: (photo: Photo) => string;
  pagination?: { hasMore: boolean; loading: boolean; load: () => Promise<boolean> };
}

const layouts = [
  ['collage', 'Коллаж'],
  ['grid', 'Сетка'],
  ['large', 'Крупно'],
] as const;
type Layout = (typeof layouts)[number][0];

function PhotoTile({
  original,
  photo,
  token,
  onOpen,
  onContextMenu,
}: {
  original: boolean;
  photo: Photo;
  token?: string | null;
  onOpen: () => void;
  onContextMenu: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const tile = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState(photo.cover_url ?? photo.url);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const target = tile.current;
    if (!token || photo.url || (!original && photo.cover_url) || !target) return;
    const controller = new AbortController();
    const load = () => {
      (original ? getFileContentUrl : getFilePreviewUrl)(token, photo.id, controller.signal)
        .catch((error: unknown) => {
          if (controller.signal.aborted) throw error;
          return (original ? getFilePreviewUrl : getFileContentUrl)(
            token,
            photo.id,
            controller.signal,
          );
        })
        .then(({ url }) => {
          if (!controller.signal.aborted) setPreview(url);
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true);
        });
    };
    if (typeof IntersectionObserver === 'undefined') {
      load();
      return () => controller.abort();
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        load();
      },
      { rootMargin: '240px' },
    );
    observer.observe(target);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [photo.id, photo.cover_url, photo.url, token, original]);

  return (
    <button
      ref={tile}
      type="button"
      className="photo-gallery__tile"
      data-explorer-open
      data-explorer-open-on-click
      onClick={onOpen}
      onContextMenu={onContextMenu}
      aria-label={photo.filename}
      title={photo.filename}
    >
      {preview && !failed ? (
        <img
          alt=""
          src={preview}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={({ currentTarget: image }) => {
            const button = tile.current;
            if (!button || !image.naturalWidth || !image.naturalHeight) return;
            const item = button.closest<HTMLElement>('[data-explorer-item]') ?? button;
            item.style.setProperty('--ratio', String(image.naturalWidth / image.naturalHeight));
          }}
          onError={() => {
            if (photo.url && preview !== photo.url) setPreview(photo.url);
            else setFailed(true);
          }}
        />
      ) : (
        <Image size={24} aria-hidden="true" />
      )}
    </button>
  );
}

export function PhotoViewer({
  photo,
  token,
  index,
  total,
  canNavigate,
  onStep,
  onClose,
  navigationMessage,
  favorites,
  onFavorite,
  getActions,
  getFilePath,
}: Omit<Props, 'photos' | 'pagination'> & {
  photo: Photo;
  index: number;
  total: number;
  canNavigate: boolean;
  onStep?: (offset: number) => void;
  onClose: () => void;
  navigationMessage?: string;
}) {
  const userId = useAuthStore((s) => s.user?.id);
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();
  const [arrowsVisible, setArrowsVisible] = useState(true);
  const [contextPosition, setContextPosition] = useState<{ x: number; y: number }>();
  const [source, setSource] = useState<{ id: string; url: string }>();
  const [failed, setFailed] = useState<string>();
  const reveal = useCallback(() => {
    setArrowsVisible(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setArrowsVisible(false), 1600);
  }, []);
  const gestures = usePhotoGestures((offset) => {
    reveal();
    if (canNavigate) onStep?.(offset);
  }, reveal);
  const { position, reset } = gestures;
  const filePath = getFilePath?.(photo) ?? (token ? `/files/${photo.id}` : undefined);
  const actions = getActions?.(photo, true);
  const url = photo.url ?? (source?.id === photo.id ? source.url : undefined);

  useEffect(() => {
    if (!dialog) return;
    dialog.showModal();
    const unregister = useToastStore.getState().registerDialog(dialog);
    return () => {
      unregister();
      dialog.close();
    };
  }, [dialog]);

  useEffect(() => {
    if (!token || photo.url) return;
    const controller = new AbortController();
    getFileContentUrl(token, photo.id, controller.signal)
      .then(({ url }) => {
        if (!controller.signal.aborted) setSource({ id: photo.id, url });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(photo.id);
      });
    return () => controller.abort();
  }, [photo.id, photo.url, token]);

  useEffect(() => {
    reset();
    reveal();
    return () => clearTimeout(hideTimer.current);
  }, [photo.id, reset, reveal]);

  const step = (offset: number) => {
    reveal();
    if (canNavigate) onStep?.(offset);
  };

  return (
    <dialog
      ref={setDialog}
      className="photo-viewer"
      aria-label="Просмотр фотографий"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.altKey || (event.target as HTMLElement).closest('[role="menu"]')) return;
        const key = event.key;
        if (key === 'ArrowLeft' || key === 'ArrowRight') {
          if (!canNavigate || event.ctrlKey || event.metaKey) return;
          event.preventDefault();
          step(key === 'ArrowLeft' ? -1 : 1);
        } else if (['+', '=', '-', '−', '0'].includes(key)) {
          event.preventDefault();
          gestures.setZoom(
            key === '0' ? 1 : position.zoom + (key === '-' || key === '−' ? -0.5 : 0.5),
          );
        }
      }}
    >
      <div className="photo-viewer__header">
        <div className="photo-viewer__caption">
          <div className="truncate font-medium" title={photo.filename}>
            {photo.filename}
          </div>
          {canNavigate && (
            <div className="text-sm text-white/75" aria-live="polite">
              {navigationMessage ?? `${index + 1} / ${total}`}
            </div>
          )}
        </div>
        <div className="photo-viewer__controls">
          {onFavorite && (
            <button
              type="button"
              aria-label="Избранное"
              aria-pressed={favorites?.has(photo.id) ?? false}
              onClick={() => onFavorite(photo.id)}
            >
              <Star size={20} fill={favorites?.has(photo.id) ? 'currentColor' : 'none'} />
            </button>
          )}
          {actions && (
            <ItemActionsMenu
              {...actions}
              className="photo-viewer__menu"
              portalTarget={dialog}
              dropdown={!contextPosition}
              openMenu={!!contextPosition}
              menuPosition={contextPosition}
              onCloseMenu={() => setContextPosition(undefined)}
            />
          )}
          <button type="button" aria-label="Закрыть" onClick={onClose}>
            <X size={24} />
          </button>
        </div>
      </div>
      <div className="photo-viewer__body" data-arrows-visible={arrowsVisible}>
        <div
          className="photo-viewer__image"
          ref={gestures.viewport}
          onPointerDown={gestures.onPointerDown}
          onPointerMove={gestures.onPointerMove}
          onPointerUp={gestures.onPointerUp}
          onPointerCancel={gestures.onPointerCancel}
          onLostPointerCapture={gestures.onPointerCancel}
          onClick={reveal}
          onDoubleClick={(event) =>
            gestures.setZoom(position.zoom === 1 ? 2 : 1, { x: event.clientX, y: event.clientY })
          }
          onContextMenu={(event) => {
            if (!actions) return;
            event.preventDefault();
            event.stopPropagation();
            setContextPosition({ x: event.clientX, y: event.clientY });
          }}
        >
          {failed === photo.id ? (
            <p role="status">Не удалось загрузить фото</p>
          ) : url ? (
            <img
              key={photo.id}
              ref={gestures.image}
              src={url}
              onLoad={() => {
                if (token && userId) rememberOpenedFile(userId, photo.id);
              }}
              alt={photo.filename}
              draggable={false}
              style={{
                transform: `translate(${position.x}px, ${position.y}px) scale(${position.zoom})`,
              }}
              onError={() => setFailed(photo.id)}
            />
          ) : (
            <p role="status">Загрузка фото…</p>
          )}
        </div>
        {canNavigate && (
          <>
            <button
              type="button"
              className="photo-viewer__previous"
              aria-label="Предыдущее фото"
              onClick={() => step(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              type="button"
              className="photo-viewer__next"
              aria-label="Следующее фото"
              onClick={() => step(1)}
            >
              <ChevronRight />
            </button>
          </>
        )}
      </div>
      <div className="photo-viewer__footer">
        <div className="photo-viewer__controls" role="group" aria-label="Масштаб">
          <button
            type="button"
            className="photo-viewer__desktop-zoom"
            aria-label="Уменьшить"
            disabled={position.zoom <= 1}
            onClick={() => gestures.setZoom(position.zoom - 0.5)}
          >
            <Minus size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="photo-viewer__zoom"
            aria-label="Сбросить масштаб"
            onClick={gestures.reset}
          >
            {Math.round(position.zoom * 100)}%
          </button>
          <button
            type="button"
            className="photo-viewer__desktop-zoom"
            aria-label="Увеличить"
            disabled={position.zoom >= 4}
            onClick={() => gestures.setZoom(position.zoom + 0.5)}
          >
            <Plus size={20} aria-hidden="true" />
          </button>
        </div>
        {filePath && (
          <Link
            className="photo-viewer__file-link rounded-theme bg-brand px-4 font-medium text-theme-on-brand hover:bg-brand-hover"
            to={filePath}
          >
            Открыть файл
          </Link>
        )}
      </div>
    </dialog>
  );
}

export function PhotoGallery({
  photos,
  renderTile,
  token,
  favorites,
  onFavorite,
  getActions,
  getFilePath,
  pagination,
}: Props) {
  const [layout, setLayout] = useState<Layout>(() => {
    const saved = localStorage.getItem('photoGalleryLayout');
    return layouts.find(([value]) => value === saved)?.[0] ?? 'collage';
  });
  const [selected, setSelected] = useState<string>();
  const [pendingStep, setPendingStep] = useState<number>();
  const [navigationError, setNavigationError] = useState(false);
  const paginationRequest = useRef(false);
  const opener = useRef<HTMLElement>();
  const tileAnchor = useRef<HTMLElement | null>(null);
  const [tileMenu, setTileMenu] = useState<{ photo: Photo; x: number; y: number }>();
  const contextActions = tileMenu && getActions?.(tileMenu.photo, false);
  const index = photos.findIndex((photo) => photo.id === selected);
  useEffect(() => {
    if (pendingStep === undefined || index < 0) return;
    if (pendingStep === 1 && index + 1 < photos.length) {
      setSelected(photos[index + 1].id);
      setPendingStep(undefined);
      return;
    }
    if (!pagination?.hasMore) {
      setSelected(photos[pendingStep < 0 ? photos.length - 1 : 0].id);
      setPendingStep(undefined);
      return;
    }
    if (pagination.loading || paginationRequest.current) return;
    paginationRequest.current = true;
    void pagination.load().then((success) => {
      paginationRequest.current = false;
      if (!success) {
        setNavigationError(true);
        setPendingStep(undefined);
      }
    });
  }, [pendingStep, index, photos, pagination]);

  const close = () => {
    setPendingStep(undefined);
    setNavigationError(false);
    setSelected(undefined);
    requestAnimationFrame(() => opener.current?.focus());
  };

  return (
    <section aria-label="Фотографии">
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Вид галереи">
        {layouts.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={layout === value}
            className="snow-button rounded-theme border border-theme px-3 py-1.5 text-sm aria-pressed:bg-brand/10 aria-pressed:text-brand"
            onClick={() => {
              setLayout(value);
              localStorage.setItem('photoGalleryLayout', value);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="photo-gallery" data-layout={layout} data-explorer-background>
        {photos.map((photo) => {
          const tile = (
            <PhotoTile
              key={photo.id}
              photo={photo}
              original={layout === 'collage' && photos.length === 1}
              token={token}
              onContextMenu={(event) => {
                if (!getActions) return;
                event.preventDefault();
                event.stopPropagation();
                tileAnchor.current = event.currentTarget;
                const bounds = event.currentTarget.getBoundingClientRect();
                setTileMenu({
                  photo,
                  x: event.clientX || bounds.left,
                  y: event.clientY || bounds.bottom,
                });
              }}
              onOpen={() => {
                opener.current = document.activeElement as HTMLElement;
                setTileMenu(undefined);
                setSelected(photo.id);
              }}
            />
          );
          return renderTile ? renderTile(photo.id, tile) : tile;
        })}
      </div>
      {tileMenu && (
        <ItemActionsMenu
          {...contextActions}
          contextAnchor={tileAnchor}
          openMenu
          menuPosition={tileMenu}
          onCloseMenu={() => setTileMenu(undefined)}
          openFilePath={
            getFilePath?.(tileMenu.photo) ?? (token ? `/files/${tileMenu.photo.id}` : undefined)
          }
          isFavorite={favorites?.has(tileMenu.photo.id)}
          onToggleFavorite={onFavorite ? () => onFavorite(tileMenu.photo.id) : undefined}
        />
      )}
      {index >= 0 && (
        <PhotoViewer
          photo={photos[index]}
          token={token}
          favorites={favorites}
          onFavorite={onFavorite}
          getActions={getActions}
          getFilePath={getFilePath}
          index={index}
          total={photos.length}
          canNavigate={photos.length > 1 || !!pagination?.hasMore}
          onClose={close}
          navigationMessage={
            pendingStep !== undefined
              ? 'Загрузка фотографий…'
              : navigationError
                ? 'Не удалось загрузить фотографии'
                : undefined
          }
          onStep={(offset) => {
            if (pendingStep !== undefined) return;
            setNavigationError(false);
            if (pagination?.hasMore && (index + offset < 0 || index + offset >= photos.length)) {
              setPendingStep(offset);
              return;
            }
            const next = photos[(index + offset + photos.length) % photos.length];
            setSelected(next.id);
          }}
        />
      )}
    </section>
  );
}
