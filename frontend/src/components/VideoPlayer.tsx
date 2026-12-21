import { remoteCommand, useRemote } from '../store/remotePlayback';
import { useAudioPlayback } from '../store/audioPlaybackStore';
import { useFileSession, useSessionPlayer, requestPlayback } from '../store/sessionPlayer';
import { RemoteVolume } from './ui/RemoteVolume';
import { DeviceButton } from './DeviceButton';
import { TogetherButton } from './Together';
import { useProgress } from '../hooks/useProgress';
import React, { useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize,
  Settings2,
  PictureInPicture2,
  Expand,
  X,
  ChevronRight,
} from 'lucide-react';

interface VideoPlayerProps {
  fileId?: string;
  src: string;
  start?: boolean;
  automatic?: boolean;
  onAutomatic?: (value: boolean) => void;
  onMinimize?: () => void;
  onRestore?: () => void;
  onClose?: () => void;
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
export function VideoPlayer({
  fileId,
  src,
  previous,
  next,
  start,
  onEnded,
  automatic,
  onAutomatic,
  onMinimize,
  onRestore,
  onClose,
}: VideoPlayerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const group = useFileSession(fileId);
  const joined = useSessionPlayer((s) => s.joinedRoom);
  const source = useRemote((s) => (!group && !joined && fileId ? s.source : undefined));
  const offline = useRemote((s) => (fileId && s.offline?.File === fileId ? s.offline : undefined));
  const remote = source?.File === fileId ? source : undefined;
  const mirrorTime = useAudioPlayback((s) => (remote || offline ? s.position : 0));
  const resume = useProgress(video, group || source || offline ? undefined : fileId);
  const requested = useRef(!source);
  React.useEffect(() => {
    if (source && start && fileId && !requested.current) {
      requested.current = true;
      if (!remote) remoteCommand('start', { Audio: false, File: fileId, Playing: true });
    }
  }, [source, start, fileId, remote]);
  React.useEffect(() => {
    const el = video.current;
    if (remote && el && el.readyState >= 1 && Math.abs(el.currentTime - mirrorTime) > 1)
      el.currentTime = mirrorTime;
  }, [remote, mirrorTime]);
  if (remote) {
    if (previous) previous = () => remoteCommand('previous');
    if (next) next = () => remoteCommand('next');
    automatic = remote.Automatic;
    if (onAutomatic) onAutomatic = (Automatic) => remoteCommand('automatic', { Automatic });
  }

  const locked = !!group && (!group.control || group.busy);
  const seek = (position: number) => {
    if (remote) {
      remoteCommand('seek', { Position: position });
      return;
    }
    if (offline) {
      useAudioPlayback.setState({ position });
      return;
    }
    if (group) {
      if (!locked) group.play(group.playing, position);
    } else if (video.current) video.current.currentTime = position;
  };
  if (group) {
    start = false;
    onEnded = undefined;
    onAutomatic = undefined;
    const index = group.queue.findIndex((f) => f.id === fileId);
    previous = group.control && index > 0 ? () => group.step(-1) : undefined;
    next = group.control && index + 1 < group.queue.length ? () => group.step(1) : undefined;
  }

  const container = useRef<HTMLDivElement>(null);
  const [localPlaying, setPlaying] = useState(false);
  const [localTime, setTime] = useState(0);
  const [localLength, setLength] = useState(0);
  const [localRate, setLocalRate] = useState(1);
  const [localVolume, setVolume] = useState(1);
  React.useEffect(() => {
    if (group && video.current) video.current.playbackRate = 1;
  }, [group]);
  React.useLayoutEffect(() => {
    const value = useSessionPlayer.getState().videoVolume;
    if (group?.file && video.current && value !== undefined) video.current.volume = value;
  }, [group?.file]);
  const playing = remote?.Playing ?? localPlaying;
  const time = remote || offline ? mirrorTime : localTime;
  const length = remote?.Duration || localLength;
  const volume = remote ? (remote.Muted ? 0 : remote.Volume) : localVolume;
  const [optionsOpen, setOptionsOpen] = useState(false);
  const options = useRef<HTMLDivElement>(null);
  const optionsButton = useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (!optionsOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!options.current?.contains(event.target as Node)) setOptionsOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [optionsOpen]);
  const optionsId = React.useId();
  const compactOptions = !!(fileId || onAutomatic || previous || next) && !onRestore;
  const [failed, setFailed] = useState(false);
  const toggle = () => {
    if (offline) {
      window.dispatchEvent(new Event('media-resume'));
      return;
    }
    if (source) {
      if (remote) remoteCommand(remote.Playing ? 'pause' : 'play');
      else remoteCommand('start', { Audio: false, File: fileId, Playing: true });
      return;
    }
    if (group) {
      if (group.blocked) return group.unlock();
      if (!locked) group.play(!group.playing);
      return;
    }
    const el = video.current;
    if (!el) return;
    if (
      el.paused &&
      requestPlayback({
        file: fileId,
        personal: () => {
          if (el.isConnected) void el.play().catch(() => setFailed(true));
        },
      })
    )
      return;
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
    if (remote) {
      remoteCommand('mute');
      return;
    }
    const el = video.current;
    if (!el) return;
    if (!el.volume) {
      el.volume = 1;
      el.muted = false;
    } else el.muted = !el.muted;
  };
  const keyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && optionsOpen) {
      event.preventDefault();
      setOptionsOpen(false);
      optionsButton.current?.focus();
      return;
    }
    if ((event.target as HTMLElement).closest('button,input,select')) return;
    const el = video.current;
    if (!el) return;
    switch (event.key.toLowerCase()) {
      case ' ':
      case 'k':
        toggle();
        break;
      case 'arrowright':
        seek(Math.min(length, time + 5));
        break;
      case 'arrowleft':
        seek(Math.max(0, time - 5));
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
      <div>
        {onClose && (
          <button className="p-3 text-white" onClick={onClose}>
            Закрыть мини-плеер
          </button>
        )}
        <p role="alert" className="p-6 text-center text-theme-secondary">
          Не удалось воспроизвести видео. Проверьте соединение или скачайте файл для просмотра в
          другом плеере.
        </p>
      </div>
    );
  return (
    <div
      ref={container}
      data-mini-video={onRestore ? true : undefined}
      role="group"
      aria-label="Видеоплеер"
      tabIndex={0}
      onKeyDown={keyDown}
      className="flex flex-col bg-black text-white focus-visible:outline-brand [&:fullscreen_video]:max-h-[calc(100dvh-7rem)]"
    >
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        {!group && resume > 0 && (
          <div className="absolute z-10 flex flex-wrap justify-center gap-3 rounded-xl bg-black/80 p-3 text-sm">
            <button
              type="button"
              onClick={() => {
                if (video.current) video.current.currentTime = resume;
                toggle();
              }}
            >
              Продолжить с {videoTime(resume)}
            </button>
            <button type="button" onClick={toggle}>
              С начала
            </button>
          </div>
        )}
        <video
          aria-label="Видеозапись"
          ref={video}
          data-file={fileId}
          autoPlay={start && !joined && !source && !offline}
          onEnded={onEnded}
          playsInline
          src={src}
          preload="metadata"
          className="aspect-video max-h-[70vh] w-full object-contain"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setFailed(true)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onDurationChange={(e) =>
            setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)
          }
          onRateChange={(e) => setLocalRate(e.currentTarget.playbackRate)}
          onVolumeChange={(e) => {
            const value = e.currentTarget.muted ? 0 : e.currentTarget.volume;
            setVolume(value);
            if (group) useSessionPlayer.setState({ videoVolume: value });
          }}
        />
        <button
          type="button"
          aria-disabled={locked && !group?.blocked}
          aria-label={playing ? 'Приостановить' : 'Начать просмотр'}
          onClick={() => {
            container.current?.focus();
            toggle();
          }}
          onDoubleClick={fullscreen}
          className="absolute inset-0 grid place-items-center"
        >
          {!playing && (!locked || group?.blocked) && (
            <Play fill="currentColor" size={52} className="rounded-full bg-black/60 p-3" />
          )}
        </button>
      </div>
      <div className="video-panel">
        {remote && (
          <>
            <span className="remote-collection block truncate text-xs">
              Воспроизведение на {remote.Name}
            </span>
            <RemoteVolume key={remote.Device} device={remote} />
          </>
        )}
        <div className="flex items-center gap-2 text-xs tabular-nums">
          <span>{videoTime(time)}</span>
          <input
            type="range"
            className="min-w-0 flex-1 h-8 accent-[var(--brand)]"
            disabled={locked}
            aria-label="Позиция видео"
            aria-valuetext={videoTime(time)}
            min={0}
            max={length}
            step={0.1}
            value={time}
            onChange={(e) => {
              seek(Number(e.target.value));
            }}
          />
          <span>{videoTime(length)}</span>
        </div>
        <div className="video-controls flex items-center text-xs tabular-nums [&_button]:rounded-theme [&_button:hover]:bg-white/20">
          {previous && (
            <button
              type="button"
              data-expanded-control
              aria-label="Предыдущее видео"
              onClick={previous}
            >
              <SkipBack size={18} />
            </button>
          )}
          <button
            type="button"
            disabled={locked && !group?.blocked}
            aria-label={playing ? 'Пауза' : 'Воспроизвести'}
            onClick={toggle}
          >
            {playing ? <Pause size={20} /> : <Play size={20} />}
          </button>
          {next && (
            <button type="button" aria-label="Следующее видео" onClick={next}>
              <SkipForward size={18} />
            </button>
          )}
          <button
            type="button"
            aria-label={volume ? 'Выключить звук' : 'Включить звук'}
            onClick={mute}
          >
            {volume ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <input
            data-expanded-control
            aria-label="Громкость"
            className="video-volume w-20 accent-[var(--brand)]"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => {
              if (remote) {
                remoteCommand('volume', { Volume: Number(e.target.value) });
                return;
              }
              if (video.current) {
                video.current.muted = false;
                video.current.volume = Number(e.target.value);
              }
            }}
          />
          <div
            ref={options}
            className="video-options"
            data-compact={compactOptions || undefined}
            onBlur={(event) => {
              if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
                setOptionsOpen(false);
            }}
          >
            {compactOptions && (
              <button
                type="button"
                ref={optionsButton}
                className="video-options-trigger"
                aria-label="Настройки видео"
                aria-expanded={optionsOpen}
                aria-controls={optionsId}
                onClick={() => setOptionsOpen((open) => !open)}
              >
                <Settings2 size={20} />
              </button>
            )}
            <div className="video-options-content" id={optionsId} data-open={optionsOpen}>
              {!group && (
                <select
                  data-expanded-control
                  aria-label="Скорость"
                  className="bg-black px-1"
                  value={remote?.Rate || localRate}
                  onChange={(e) => {
                    if (remote) remoteCommand('rate', { Rate: Number(e.target.value) });
                    else if (video.current) video.current.playbackRate = Number(e.target.value);
                  }}
                >
                  {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                    <option key={rate} value={rate}>
                      {rate}×
                    </option>
                  ))}
                </select>
              )}
              {onAutomatic && (
                <button
                  type="button"
                  data-expanded-control
                  role="switch"
                  aria-label="Автопереход"
                  aria-checked={automatic}
                  title={automatic ? 'Отключить автопереход' : 'Включить автопереход'}
                  onClick={() => onAutomatic(!automatic)}
                >
                  <span
                    className={
                      'flex w-9 rounded-full p-0.5 ' + (automatic ? 'bg-brand' : 'bg-white/35')
                    }
                  >
                    <span
                      className={
                        'grid size-4 place-items-center rounded-full bg-white text-black transition-transform ' +
                        (automatic ? 'translate-x-4' : '')
                      }
                    >
                      <ChevronRight size={14} />
                    </span>
                  </span>
                </button>
              )}
              {fileId && (!onRestore || group) && (
                <div className="flex items-center gap-1">
                  {!group && <DeviceButton />}
                  <TogetherButton file={fileId} />
                </div>
              )}
            </div>
          </div>
          {onRestore ? (
            <button
              type="button"
              className="ml-auto"
              title="Вернуться к видео"
              aria-label="Вернуться к видео"
              onClick={onRestore}
            >
              <Expand size={18} />
            </button>
          ) : (
            onMinimize && (
              <button
                type="button"
                className="hidden lg:block"
                aria-label="Свернуть в мини-плеер"
                title="Мини-плеер"
                onClick={onMinimize}
              >
                <PictureInPicture2 size={18} />
              </button>
            )
          )}
          {onClose && (
            <button type="button" aria-label="Закрыть мини-плеер" onClick={onClose}>
              <X size={18} />
            </button>
          )}
          <button type="button" aria-label="Полный экран" onClick={fullscreen}>
            <Maximize size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
