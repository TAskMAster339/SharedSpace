import React, { useEffect, useRef, useState } from 'react';
import { videoTime } from '../VideoPlayer';
import { Play } from 'lucide-react';
import { getFileContentUrl, getFilePreviewUrl } from '../../api/files';
import { useAuthStore } from '../../store/authStore';
import { FileIcon } from './FileIcon';

interface FilePreviewProps {
  fileId: string;
  tile?: boolean;
  videoSrc?: string;
  posterOnly?: boolean;
  type: string;
  size?: number;
  className?: string;
  fill?: boolean;
  position?: number;
}

export const FilePreview: React.FC<FilePreviewProps> = ({
  fileId,
  tile,
  videoSrc,
  posterOnly = false,
  type,
  size = 20,
  className,
  fill = false,
  position,
}) => {
  const token = useAuthStore((state) => state.accessToken);
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [source, setSource] = useState<string>();
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    setSource(undefined);
    setDuration(0);
    if (posterOnly || !visible || !fill || type !== 'video' || videoSrc || !token) return;
    const controller = new AbortController();
    getFileContentUrl(token, fileId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setSource(result.url);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSource(undefined);
      });
    return () => controller.abort();
  }, [fileId, fill, type, visible, videoSrc, token, posterOnly]);
  const media = type === 'img' || type === 'video';

  useEffect(() => {
    const element = ref.current;
    if (!media || !element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (type === 'video' && fill) {
          setVisible(entry.isIntersecting);
          return;
        }
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '100px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [media, fill, type]);

  useEffect(() => {
    setUrl(null);
    if (!media || !visible || !token || videoSrc) return;
    const controller = new AbortController();
    getFilePreviewUrl(token, fileId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setUrl(result.url);
      })
      .catch(() => {
        /* Keep the file icon for unsupported or damaged media. */
      });
    return () => {
      controller.abort();
    };
  }, [fileId, media, visible, token, videoSrc]);

  return (
    <span
      ref={ref}
      className={`relative inline-flex items-center justify-center shrink-0 overflow-hidden rounded-theme ${fill ? 'w-full h-full' : ''} ${url ? 'bg-theme-secondary' : ''}`}
      style={fill ? undefined : { width: size, height: size }}
    >
      {!posterOnly && visible && fill && type === 'video' && (videoSrc || source) && (
        <video
          muted
          playsInline
          aria-hidden="true"
          preload="metadata"
          src={videoSrc || source}
          onLoadedMetadata={(event) => {
            const t = event.currentTarget.duration;
            if (Number.isFinite(t)) setDuration(t);
          }}
          className={
            url
              ? 'hidden'
              : tile
                ? 'absolute inset-0 w-full h-full object-cover'
                : 'absolute inset-0 w-full h-full object-contain'
          }
        />
      )}
      {duration > 0 && (
        <span className="absolute right-1 bottom-1 z-10 rounded bg-black/75 px-1 text-xs tabular-nums text-white">
          {videoTime(duration)}
        </span>
      )}
      {duration > 0 && position !== undefined && (
        <progress
          className="absolute inset-x-0 bottom-0 z-10 h-1 w-full accent-brand"
          aria-label="Просмотрено"
          value={Math.min(position, duration)}
          max={duration}
        />
      )}
      {url ? (
        <>
          <img
            src={url}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className={tile ? 'w-full h-full object-cover' : 'w-full h-full object-contain'}
            onError={() => setUrl(null)}
          />
          {!tile && type === 'video' && (
            <span
              role="img"
              aria-label="Видео"
              className="absolute inset-auto flex items-center justify-center p-1 rounded-theme bg-black/60 text-white pointer-events-none"
            >
              <Play size={12} fill="currentColor" aria-hidden="true" />
            </span>
          )}
        </>
      ) : tile ? null : videoSrc || source ? (
        <Play className="relative text-white drop-shadow" fill="currentColor" />
      ) : (
        <FileIcon type={type} size={size} className={className} />
      )}
    </span>
  );
};
