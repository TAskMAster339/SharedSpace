import { useRemote } from '../../store/remotePlayback';
import { useFileSession, requestPlayback } from '../../store/sessionPlayer';
import { DeviceButton } from '../DeviceButton';
import { TogetherButton } from '../Together';
import { TrackFavoriteButton } from './TrackFavoriteButton';
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Maximize2, Music2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';

import {
  advanceTrack,
  seekTrack,
  setTrackVolume,
  stopTrack,
  toggleTrack,
  useAudioPlayback,
  PlaybackTrack,
} from '../../store/audioPlaybackStore';

import { PlaybackModes, PlaybackVolume, playbackControl as control } from './PlaybackOptions';
import { cn } from '../../utils/cn';

import { formatPlaybackTime, PlaybackSlider } from './PlaybackSlider';

interface AudioPreviewProps {
  name: string;
  cover?: string;
  collection?: string;
  session?: PlaybackTrack;
  localSrc?: string;
  favoriteFileId?: string;
  onCollapse?: () => void;
  onExpand?: () => void;
  fullScreen?: boolean;
}

function FileAudioControls({ name, src }: { name: string; src: string }) {
  const ref = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    const mobile = window.matchMedia?.('(max-width: 767px), (hover: none) and (pointer: coarse)');
    const updateVolume = () => {
      audio.volume = mobile?.matches ? 1 : useAudioPlayback.getState().volume;
    };
    updateVolume();
    mobile?.addEventListener?.('change', updateVolume);
    return () => {
      mobile?.removeEventListener?.('change', updateVolume);
      audio.pause();
    };
  }, []);

  return (
    <audio
      ref={ref}
      src={src}
      controls
      preload="metadata"
      aria-label={name}
      className="w-full max-w-xl"
      onPlay={() => {
        if (useAudioPlayback.getState().track) stopTrack();
      }}
    />
  );
}

export function AudioPreview({
  name,
  cover,
  collection,
  session,
  localSrc,
  favoriteFileId = session?.publicPath ? undefined : session?.id,
  onCollapse,
  onExpand,
  fullScreen = false,
}: AudioPreviewProps) {
  const [hidden, setHidden] = useState(false);
  const timer = useRef<number>();
  const reveal = React.useCallback(() => {
    window.clearTimeout(timer.current);
    setHidden(false);
    timer.current = window.setTimeout(() => setHidden(true), 3000);
  }, []);
  const group = useFileSession(session?.publicPath ? undefined : session?.id);
  const locked = !!group && (!group.control || group.busy);
  const index = group?.queue.findIndex((f) => f.id === session?.id) ?? -1;
  const playback = useAudioPlayback();
  const remote = useRemote((s) => s.source);
  const active =
    !!session &&
    playback.track?.id === session.id &&
    playback.track.publicPath === session.publicPath;
  const playing = active && playback.playing;
  const position = active ? playback.position : 0;
  const duration = active ? playback.duration : 0;

  const canAdvance = !!(
    session?.directoryId ||
    session?.favoriteCursor ||
    session?.loadPublicPlaylist
  );

  const trackKey = session?.id ?? name;
  useEffect(() => {
    if (!fullScreen) return;
    reveal();
    function move(event: PointerEvent) {
      if (event.pointerType !== 'touch') reveal();
    }
    window.addEventListener('pointermove', move);
    return () => {
      window.removeEventListener('pointermove', move);
      window.clearTimeout(timer.current);
    };
  }, [fullScreen, trackKey, reveal]);
  const trackMotion = 'motion-safe:animate-[audio-preview-enter_200ms_ease-out_both]';

  return (
    <div
      className={cn(
        'relative flex flex-col items-center justify-center gap-5 px-4 py-6 sm:px-8 sm:py-8',
        fullScreen
          ? 'audio-full-preview mx-auto min-h-full w-full max-w-5xl max-md:gap-3 max-md:py-3 md:gap-6 md:pb-8 md:pt-16'
          : 'rounded-theme border border-theme bg-theme-tertiary',
      )}
    >
      {(onExpand || (favoriteFileId && !fullScreen)) && (
        <div className="absolute right-2 top-2 z-10 flex items-center gap-1">
          {favoriteFileId && (
            <div className="rounded-theme bg-theme-secondary">
              <TrackFavoriteButton fileId={favoriteFileId} />
            </div>
          )}
          {onExpand && (
            <button
              type="button"
              aria-label="Открыть плеер на весь экран"
              title="На весь экран"
              className={cn(control, 'bg-theme-secondary')}
              onClick={() => {
                if (
                  session &&
                  requestPlayback({
                    file: session.publicPath ? undefined : session.id,
                    name: session.name,
                    personal: onExpand,
                  })
                )
                  return;
                onExpand();
              }}
            >
              <Maximize2 size={20} />
            </button>
          )}
        </div>
      )}
      <div
        key={`cover-${trackKey}`}
        className={cn(
          trackMotion,
          'relative grid aspect-square w-full place-items-center overflow-hidden rounded-theme border border-theme bg-brand-light text-brand',
          fullScreen
            ? 'audio-full-art shadow-theme-card'
            : 'max-w-[14rem] sm:max-w-[clamp(10rem,100dvh-29rem,20rem)]',
        )}
      >
        {cover ? (
          <img src={cover} alt="" className="size-full object-cover" />
        ) : (
          <Music2 className="size-16" aria-hidden="true" strokeWidth={1.5} />
        )}
        {fullScreen && (favoriteFileId || onCollapse) && (
          <>
            <button
              type="button"
              aria-label="Показать кнопки на обложке"
              className="absolute inset-0 rounded-theme focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
              onClick={reveal}
            />
            <div
              role="group"
              aria-label="Действия на обложке"
              data-idle={hidden}
              onPointerLeave={reveal}
              onBlur={reveal}
              className="audio-cover-controls pointer-events-none absolute inset-2 z-10 [&_button]:pointer-events-auto"
            >
              {favoriteFileId && (
                <div className="absolute bottom-0 right-0 rounded-theme bg-theme-secondary">
                  <TrackFavoriteButton fileId={favoriteFileId} />
                </div>
              )}
              {onCollapse && (
                <button
                  type="button"
                  aria-label="Выйти из полноэкранного плеера"
                  className={cn(
                    control,
                    'absolute right-0 top-0 bg-theme-secondary shadow-theme-dropdown',
                  )}
                  onClick={onCollapse}
                >
                  <ChevronDown size={22} />
                </button>
              )}
            </div>
          </>
        )}
      </div>
      <div
        key={`details-${trackKey}`}
        className={cn(trackMotion, 'min-w-0 max-w-full space-y-1 text-center')}
      >
        <p
          className={cn(
            '[overflow-wrap:anywhere] font-semibold text-theme-primary',
            fullScreen ? 'line-clamp-2 text-xl md:text-3xl' : 'text-xl',
          )}
        >
          {name}
        </p>
        {group && (
          <p className="text-xs text-theme-secondary">{group.control ? 'Вместе' : 'Слушатель'}</p>
        )}
        {collection && <p className="truncate text-sm text-theme-secondary">{collection}</p>}
      </div>
      {localSrc ? (
        <FileAudioControls key={localSrc} name={name} src={localSrc} />
      ) : (
        <div className="audio-preview-controls w-full max-w-xl space-y-3">
          <div className="flex items-center gap-3 text-xs tabular-nums text-theme-secondary">
            <span>{formatPlaybackTime(position)}</span>
            <PlaybackSlider
              max={duration || 1}
              step={0.1}
              value={position}
              aria-label="Позиция воспроизведения"
              disabled={!duration || locked}
              onChange={(event) => seekTrack(event.currentTarget.valueAsNumber)}
            />
            <span>{formatPlaybackTime(duration)}</span>
            <div className={remote ? 'block' : 'hidden md:block'}>
              <PlaybackVolume floating />
            </div>
          </div>
          {remote && (
            <label className="hidden items-center gap-3 text-xs text-theme-secondary [@media(hover:none)]:flex">
              Громкость
              <PlaybackSlider
                aria-label="Громкость устройства"
                max={1}
                value={playback.muted ? 0 : playback.volume}
                step={0.01}
                onChange={(event) => setTrackVolume(event.currentTarget.valueAsNumber)}
              />
            </label>
          )}
          <div
            role="group"
            aria-label="Управление воспроизведением"
            data-session={!!group}
            className="audio-preview-actions grid items-center"
          >
            {session && !session.publicPath && !group && (
              <div className="justify-self-start [grid-area:device]">
                <DeviceButton />
              </div>
            )}
            {!group && (
              <div className="audio-preview-modes">
                <PlaybackModes hasPlaylist={canAdvance} />
              </div>
            )}
            <button
              type="button"
              className={cn(control, '[grid-area:previous]')}
              aria-label="Предыдущий трек"
              disabled={
                !active || !canAdvance || playback.loadingNext || locked || (!!group && index <= 0)
              }
              onClick={() => void advanceTrack(-1)}
            >
              <SkipBack size={21} />
            </button>
            <button
              type="button"
              className="inline-grid audio-play-button size-12 md:size-14 shrink-0 [grid-area:play] place-items-center rounded-theme bg-brand text-theme-on-brand transition-colors hover:bg-brand-hover disabled:opacity-40 motion-safe:transition motion-safe:active:scale-95"
              aria-label={playing ? 'Пауза' : 'Воспроизвести'}
              disabled={!session || (locked && !group?.blocked)}
              onClick={() => toggleTrack(session)}
            >
              {playing ? (
                <Pause size={26} fill="currentColor" />
              ) : (
                <Play size={26} fill="currentColor" />
              )}
            </button>
            <button
              type="button"
              className={cn(control, '[grid-area:next]')}
              aria-label="Следующий трек"
              disabled={
                !active ||
                !canAdvance ||
                playback.loadingNext ||
                locked ||
                (!!group && index >= group.queue.length - 1)
              }
              onClick={() => void advanceTrack(1)}
            >
              <SkipForward size={21} />
            </button>
            {session && !session.publicPath && (
              <div className="justify-self-end [grid-area:together]">
                <TogetherButton audio file={session.id} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
