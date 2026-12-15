import React, { useState } from 'react';
import { ArrowLeft, Download, Share2, Star } from 'lucide-react';
import { VideoPlayer } from './VideoPlayer';
import { FilePreview } from './ui/FilePreview';
import { Avatar } from './ui/Avatar';
import { Button } from './ui/Button';
import SEOHead from './SEOHead';
import { useToastStore } from '../hooks/useToast';

interface Clip {
  id: string;
  filename: string;
  url?: string;
}
interface Props {
  id: string;
  title: string;
  owner: string;
  src?: string | null;
  playlist?: string;
  clips?: Clip[];
  onSelect?: (id: string) => void;
  onBack: () => void;
  onDownload?: () => void;
  onShare?: (() => void) | 'copy';
  favorite?: boolean;
  onFavorite?: () => void;
  actions?: React.ReactNode;
  start?: boolean;
}
export function VideoWatch({
  id,
  title,
  owner,
  src,
  playlist,
  clips = [],
  onSelect,
  onBack,
  onDownload,
  onShare,
  favorite,
  onFavorite,
  actions,
  start,
}: Props) {
  const [automatic, setAutomatic] = useState(
    () => localStorage.getItem('video-autoplay') !== 'off',
  );
  const index = clips.findIndex((clip) => clip.id === id);
  const adjacent = (offset: number) => {
    const clip = index >= 0 ? clips[index + offset] : undefined;
    return clip && onSelect ? () => onSelect(clip.id) : undefined;
  };
  const next = adjacent(1);
  const copyLink = async () => {
    const toast = useToastStore.getState().showToast;
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast('Ссылка скопирована', 'success');
    } catch {
      toast('Не удалось скопировать ссылку', 'error');
    }
  };
  const queue = clips.length > 1 && onSelect;
  return (
    <div className="video-watch min-w-0">
      <SEOHead title={title} description={'Видео · ' + owner} />
      <button
        type="button"
        className="mb-4 inline-flex max-w-full items-center gap-2 text-sm text-theme-secondary hover:text-brand"
        onClick={onBack}
      >
        <ArrowLeft size={18} className="shrink-0" />
        <span className="truncate">{playlist || 'Назад'}</span>
      </button>
      <div className={queue ? 'video-watch-layout' : 'mx-auto max-w-[1440px]'}>
        <div className="min-w-0">
          <div className="overflow-hidden rounded-xl bg-black">
            {src ? (
              <VideoPlayer
                key={src}
                src={src}
                previous={adjacent(-1)}
                next={next}
                start={start}
                onEnded={automatic ? next : undefined}
              />
            ) : (
              <p role="alert" className="p-8 text-white">
                Видео недоступно для просмотра
              </p>
            )}
          </div>
          <h1 className="mt-4 text-xl sm:text-2xl font-semibold text-theme-primary [overflow-wrap:anywhere]">
            {title}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <div className="mr-auto flex min-w-0 items-center gap-2 text-sm font-medium text-theme-primary">
              <Avatar username={owner} className="size-10" />
              <span className="truncate">{owner}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1 sm:gap-2 max-sm:[&>button]:px-2 [&>button]:inline-flex [&>button]:items-center [&>button]:gap-2 [&>button]:border [&>button]:border-theme [&>button]:min-h-10">
              {onFavorite && (
                <Button
                  variant="secondary"
                  aria-pressed={favorite}
                  aria-label={favorite ? 'Убрать из избранного' : 'В избранное'}
                  onClick={onFavorite}
                >
                  <Star size={18} className={favorite ? 'fill-yellow-400 text-yellow-400' : ''} />
                </Button>
              )}
              {onDownload && (
                <Button variant="secondary" onClick={onDownload}>
                  <Download size={18} />
                  <span className="max-[360px]:sr-only">Скачать</span>
                </Button>
              )}
              {onShare && (
                <Button variant="secondary" onClick={onShare === 'copy' ? copyLink : onShare}>
                  <Share2 size={18} />
                  Поделиться
                </Button>
              )}
              {actions}
            </div>
          </div>
        </div>
        {queue && (
          <aside aria-label="Очередь просмотра" className="min-w-0">
            <div className="mb-3 flex flex-wrap justify-between items-center gap-2">
              <h2 className="font-semibold text-theme-primary">В очереди</h2>
              <label className="flex items-center gap-2 text-sm text-theme-secondary cursor-pointer">
                <input
                  type="checkbox"
                  className="size-4 accent-brand"
                  checked={automatic}
                  onChange={(event) => {
                    setAutomatic(event.target.checked);
                    localStorage.setItem('video-autoplay', event.target.checked ? 'on' : 'off');
                  }}
                />
                Автопереход
              </label>
            </div>
            <ol className="space-y-2 lg:max-h-[75vh] overflow-y-auto">
              {clips.map((clip, i) => (
                <li key={clip.id}>
                  <button
                    type="button"
                    disabled={clip.id === id}
                    aria-current={clip.id === id ? 'true' : undefined}
                    onClick={() => onSelect(clip.id)}
                    className="flex w-full items-center gap-3 rounded-xl text-left p-1.5 hover:bg-theme-hover aria-[current=true]:bg-brand-light"
                  >
                    <span className="relative block w-2/5 shrink-0 aspect-video overflow-hidden rounded-theme bg-theme-tertiary">
                      <FilePreview fileId={clip.id} videoSrc={clip.url} type="video" fill tile />
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-sm font-medium text-theme-primary [overflow-wrap:anywhere]">
                        {clip.filename}
                      </span>
                      <span className="mt-1 block text-xs text-theme-secondary">
                        {i === index
                          ? 'Сейчас играет'
                          : i === index + 1
                            ? 'Далее'
                            : i + 1 + ' из ' + clips.length}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>
    </div>
  );
}
