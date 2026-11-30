import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Image, Minus, Plus, Share2, Star, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getFileContentUrl, getFilePreviewUrl } from '../../api/files';
import './PhotoGallery.css';

interface Photo {
  id: string;
  filename: string;
  url?: string;
  cover_url?: string;
}

interface Props {
  photos: Photo[];
  token?: string | null;
  favorites?: ReadonlySet<string>;
  onFavorite?: (id: string) => void;
  onShare?: (photo: Photo) => void;
  pagination?: { hasMore: boolean; loading: boolean; load: () => Promise<boolean> };
}

const layouts = [
  ['collage', 'Коллаж'],
  ['grid', 'Сетка'],
  ['large', 'Крупно'],
] as const;
type Layout = (typeof layouts)[number][0];

function PhotoTile({
  photo,
  token,
  onOpen,
}: {
  photo: Photo;
  token?: string | null;
  onOpen: () => void;
}) {
  const tile = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState(photo.cover_url ?? photo.url);
  const [shape, setShape] = useState('square');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const target = tile.current;
    if (!token || photo.cover_url || photo.url || !target) return;
    const controller = new AbortController();
    const load = () => {
      getFilePreviewUrl(token, photo.id, controller.signal)
        .catch((error: unknown) => {
          if (controller.signal.aborted) throw error;
          return getFileContentUrl(token, photo.id, controller.signal);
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
  }, [photo.id, photo.cover_url, photo.url, token]);

  return (
    <button
      ref={tile}
      type="button"
      className="photo-gallery__tile"
      data-shape={shape}
      onClick={onOpen}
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
          onLoad={({ currentTarget: img }) => {
            const ratio = img.naturalWidth / img.naturalHeight;
            setShape(ratio > 1.35 ? 'wide' : ratio < 0.8 ? 'tall' : 'square');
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

function PhotoViewer({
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
  onShare,
}: Omit<Props, 'photos' | 'pagination'> & {
  photo: Photo;
  index: number;
  total: number;
  canNavigate: boolean;
  onStep: (offset: number) => void;
  onClose: () => void;
  navigationMessage?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; y: number; left: number; top: number }>();
  const [source, setSource] = useState<{ id: string; url: string }>();
  const [failed, setFailed] = useState<string>();
  const [transform, setTransform] = useState({ id: photo.id, zoom: 1, x: 0, y: 0 });
  const position = transform.id === photo.id ? transform : { id: photo.id, zoom: 1, x: 0, y: 0 };
  const url = photo.url ?? (source?.id === photo.id ? source.url : undefined);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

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

  const step = (offset: number) => {
    setTransform({ id: photo.id, zoom: 1, x: 0, y: 0 });
    onStep(offset);
  };

  const changeZoom = (change: number) => {
    const zoom = Math.min(4, Math.max(1, position.zoom + change));
    setTransform({ id: photo.id, zoom, x: 0, y: 0 });
  };

  return (
    <dialog
      ref={dialog}
      className="photo-viewer"
      aria-label="Просмотр фотографий"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        step(event.key === 'ArrowLeft' ? -1 : 1);
      }}
    >
      <div className="photo-viewer__header">
        <div className="min-w-0">
          <div className="truncate font-medium" title={photo.filename}>
            {photo.filename}
          </div>
          <div className="text-sm text-white/75" aria-live="polite">
            {navigationMessage ?? `${index + 1} / ${total}`}
          </div>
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
          {onShare && (
            <button
              type="button"
              aria-label="Поделиться"
              onClick={() => {
                onClose();
                onShare(photo);
              }}
            >
              <Share2 size={20} />
            </button>
          )}
          <button type="button" aria-label="Закрыть" onClick={onClose}>
            <X size={24} />
          </button>
        </div>
      </div>
      <div className="photo-viewer__body">
        <div
          className="photo-viewer__image"
          ref={viewport}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            gesture.current = {
              x: event.clientX,
              y: event.clientY,
              left: position.x,
              top: position.y,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const start = gesture.current;
            if (!start || position.zoom === 1) return;
            const image = viewport.current?.querySelector('img');
            if (!image) return;
            const maxX = Math.max(
              0,
              (image.offsetWidth * position.zoom - event.currentTarget.clientWidth) / 2,
            );
            const maxY = Math.max(
              0,
              (image.offsetHeight * position.zoom - event.currentTarget.clientHeight) / 2,
            );
            setTransform({
              ...position,
              x: Math.max(-maxX, Math.min(maxX, start.left + event.clientX - start.x)),
              y: Math.max(-maxY, Math.min(maxY, start.top + event.clientY - start.y)),
            });
          }}
          onPointerUp={(event) => {
            const start = gesture.current;
            gesture.current = undefined;
            if (!start || position.zoom !== 1 || event.pointerType === 'mouse') return;
            const delta = event.clientX - start.x;
            if (Math.abs(delta) > 40 && Math.abs(delta) > Math.abs(event.clientY - start.y)) {
              step(delta > 0 ? -1 : 1);
            }
          }}
          onPointerCancel={() => {
            gesture.current = undefined;
          }}
        >
          {failed === photo.id ? (
            <p role="status">Не удалось загрузить фото</p>
          ) : url ? (
            <img
              key={photo.id}
              src={url}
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
        <div className="photo-viewer__controls">
          <button
            type="button"
            aria-label="Уменьшить"
            disabled={position.zoom === 1}
            onClick={() => changeZoom(-0.5)}
          >
            <Minus size={20} />
          </button>
          <button
            type="button"
            aria-label="Сбросить масштаб"
            onClick={() => changeZoom(1 - position.zoom)}
          >
            {Math.round(position.zoom * 100)}%
          </button>
          <button
            type="button"
            aria-label="Увеличить"
            disabled={position.zoom === 4}
            onClick={() => changeZoom(0.5)}
          >
            <Plus size={20} />
          </button>
        </div>
        {token && (
          <Link className="underline underline-offset-4" to={`/files/${photo.id}`}>
            Открыть файл
          </Link>
        )}
      </div>
    </dialog>
  );
}

export function PhotoGallery({ photos, token, favorites, onFavorite, onShare, pagination }: Props) {
  const [layout, setLayout] = useState<Layout>(() => {
    const saved = localStorage.getItem('photoGalleryLayout');
    return layouts.find(([value]) => value === saved)?.[0] ?? 'collage';
  });
  const [selected, setSelected] = useState<string>();
  const [pendingStep, setPendingStep] = useState<number>();
  const [navigationError, setNavigationError] = useState(false);
  const paginationRequest = useRef(false);
  const opener = useRef<HTMLElement>();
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
            className="rounded-theme border border-theme px-3 py-1.5 text-sm aria-pressed:bg-brand/10 aria-pressed:text-brand"
            onClick={() => {
              setLayout(value);
              localStorage.setItem('photoGalleryLayout', value);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="photo-gallery" data-layout={layout}>
        {photos.map((photo) => (
          <PhotoTile
            key={photo.id}
            photo={photo}
            token={token}
            onOpen={() => {
              opener.current = document.activeElement as HTMLElement;
              setSelected(photo.id);
            }}
          />
        ))}
      </div>
      {index >= 0 && (
        <PhotoViewer
          photo={photos[index]}
          token={token}
          favorites={favorites}
          onFavorite={onFavorite}
          onShare={onShare}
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
