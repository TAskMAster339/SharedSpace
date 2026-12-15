import React, { useRef, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Maximize } from 'lucide-react';

interface VideoPlayerProps {
  src: string;
  start?: boolean;
  onEnded?: () => void;
  previous?: () => void;
  next?: () => void;
}

export function videoTime(value: number) {
  const seconds = Number.isFinite(value) ? Math.floor(Math.max(0, value)) : 0;
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60].map((n) =>
    String(n).padStart(2, '0'),
  );
  if (seconds >= 3600) parts.unshift(String(Math.floor(seconds / 3600)));
  return parts.join(':');
}
export function VideoPlayer({ src, previous, next, start, onEnded }: VideoPlayerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [volume, setVolume] = useState(1);
  const [failed, setFailed] = useState(false);
  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused)
      void el.play().catch((err) => {
        if (err.name === 'NotSupportedError') setFailed(true);
      });
    else el.pause();
  };
  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (container.current?.requestFullscreen)
      void container.current.requestFullscreen().catch(() => {
        if (video.current) video.current.controls = true;
      });
    else
      (
        video.current as HTMLVideoElement & { webkitEnterFullscreen?: () => void }
      )?.webkitEnterFullscreen?.();
  };
  const mute = () => {
    const el = video.current;
    if (!el) return;
    if (!el.volume) {
      el.volume = 1;
      el.muted = false;
    } else el.muted = !el.muted;
  };
  const keyDown = (event: React.KeyboardEvent) => {
    if ((event.target as HTMLElement).closest('button,input,select')) return;
    const el = video.current;
    if (!el) return;
    switch (event.key.toLowerCase()) {
      case ' ':
      case 'k':
        toggle();
        break;
      case 'arrowright':
        el.currentTime = Math.min(length, el.currentTime + 5);
        break;
      case 'arrowleft':
        el.currentTime = Math.max(0, el.currentTime - 5);
        break;
      case 'm':
        mute();
        break;
      case 'f':
        fullscreen();
        break;
      default:
        return;
    }
    event.preventDefault();
  };
  if (failed)
    return (
      <p role="alert" className="p-6 text-center text-theme-secondary">
        Не удалось воспроизвести видео. Проверьте соединение или скачайте файл для просмотра в
        другом плеере.
      </p>
    );
  return (
    <div
      ref={container}
      role="group"
      aria-label="Видеоплеер"
      tabIndex={0}
      onKeyDown={keyDown}
      className="flex flex-col bg-black text-white focus-visible:outline-brand [&:fullscreen_video]:max-h-[calc(100dvh-7rem)]"
    >
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <video
          aria-label="Видеозапись"
          ref={video}
          autoPlay={start}
          onEnded={onEnded}
          playsInline
          src={src}
          preload="metadata"
          className="max-h-[70vh] w-full object-contain"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setFailed(true)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onDurationChange={(e) =>
            setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)
          }
          onVolumeChange={(e) => setVolume(e.currentTarget.muted ? 0 : e.currentTarget.volume)}
        />
        <button
          type="button"
          aria-label={playing ? 'Приостановить' : 'Начать просмотр'}
          onClick={() => {
            container.current?.focus();
            toggle();
          }}
          onDoubleClick={fullscreen}
          className="absolute inset-0 grid place-items-center"
        >
          {!playing && (
            <Play fill="currentColor" size={52} className="rounded-full bg-black/60 p-3" />
          )}
        </button>
      </div>
      <div className="px-3 py-2">
        <input
          type="range"
          className="w-full accent-brand"
          aria-label="Позиция видео"
          aria-valuetext={videoTime(time)}
          min={0}
          max={length}
          step={0.1}
          value={time}
          onChange={(e) => {
            if (video.current) video.current.currentTime = Number(e.target.value);
          }}
        />
        <div className="flex flex-wrap items-center gap-1 text-xs tabular-nums [&_button]:p-2 [&_button]:rounded-theme [&_button:hover]:bg-white/20">
          {previous && (
            <button type="button" aria-label="Предыдущее видео" onClick={previous}>
              <SkipBack size={18} />
            </button>
          )}
          <button type="button" aria-label={playing ? 'Пауза' : 'Воспроизвести'} onClick={toggle}>
            {playing ? <Pause size={20} /> : <Play size={20} />}
          </button>
          {next && (
            <button type="button" aria-label="Следующее видео" onClick={next}>
              <SkipForward size={18} />
            </button>
          )}
          <span>
            {videoTime(time)} / {videoTime(length)}
          </span>
          <button
            type="button"
            aria-label={volume ? 'Выключить звук' : 'Включить звук'}
            onClick={mute}
          >
            {volume ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <input
            aria-label="Громкость"
            className="w-16 accent-brand sm:w-24"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => {
              if (video.current) {
                video.current.muted = false;
                video.current.volume = Number(e.target.value);
              }
            }}
          />
          <select
            aria-label="Скорость"
            className="ml-auto bg-black p-2"
            defaultValue="1"
            onChange={(e) => {
              if (video.current) video.current.playbackRate = Number(e.target.value);
            }}
          >
            {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
              <option key={rate} value={rate}>
                {rate}×
              </option>
            ))}
          </select>
          <button type="button" aria-label="Полный экран" onClick={fullscreen}>
            <Maximize size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
