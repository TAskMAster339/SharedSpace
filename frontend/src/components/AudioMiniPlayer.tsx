import { useRemote } from '../store/remotePlayback';
import { useSessionPlayer } from '../store/sessionPlayer';
import { TogetherButton } from './Together';
import { TrackFavoriteButton } from './ui/TrackFavoriteButton';
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Music2,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { useToastStore } from '../hooks/useToast';
import { Link, useLocation } from 'react-router-dom';
import {
  advanceTrack,
  PlaybackTrack,
  playlistPath,
  seekTrack,
  stopTrack,
  toggleTrack,
  trackPath,
  useAudioPlayback,
} from '../store/audioPlaybackStore';
import { PlaybackModes, PlaybackVolume } from './ui/PlaybackOptions';

import { formatPlaybackTime, PlaybackSlider } from './ui/PlaybackSlider';

const control =
  'inline-grid size-10 shrink-0 place-items-center rounded-theme text-theme-secondary transition-colors hover:bg-theme-hover hover:text-theme-primary disabled:opacity-40 motion-safe:transition motion-safe:active:scale-90';

const SEEK_HOLD_MS = 450;
const HOLD_TOLERANCE_PX = 12;

interface MobileTrackGesture {
  pointerId: number;
  x: number;
  y: number;
  timer?: number;
  seeking: boolean;
}

function MobilePlaybackProgress({ preview }: { preview?: number }) {
  const duration = useAudioPlayback((state) => state.duration);
  const position = useAudioPlayback((state) => state.position);
  const progress = duration > 0 ? Math.min(1, Math.max(0, (preview ?? position) / duration)) : 0;

  return <PlaybackFill progress={progress} previewing={preview !== undefined} />;
}

function PlaybackFill({
  progress,
  previewing = false,
}: {
  progress: number;
  previewing?: boolean;
}) {
  return (
    <span
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      aria-hidden="true"
    >
      <span
        key={previewing ? 'preview' : 'playback'}
        className={`absolute inset-0 origin-left bg-brand opacity-25 ${previewing ? '' : 'motion-safe:[transition:transform_220ms_linear]'}`}
        style={{ transform: `scaleX(${progress})` }}
      />
    </span>
  );
}

export function MobileAudioMiniPlayer({ hasBottomNav }: { hasBottomNav: boolean }) {
  const remote = useRemote((s) => s.source ?? s.offline);
  const activeTrack = useAudioPlayback((state) => state.track);
  const location = useLocation();
  const gesture = useRef<MobileTrackGesture>();
  const [seekPreview, setSeekPreview] = useState<number>();
  const suppressClick = useRef(false);
  const swipeDirection = useRef<-1 | 1>();
  const [closingTrack, setClosingTrack] = useState<PlaybackTrack>();
  const track = hasBottomNav || activeTrack?.publicPath ? activeTrack : undefined;
  const displayedTrack = track ?? closingTrack;
  const closing = !track && !!closingTrack;
  const trackKey = displayedTrack?.publicPath ?? displayedTrack?.id;
  const entryDirection = useMemo(
    () => (trackKey === undefined ? undefined : swipeDirection.current),
    [trackKey],
  );

  useLayoutEffect(() => {
    if (!closingTrack) return;
    const timer = window.setTimeout(() => setClosingTrack(undefined), 180);
    return () => window.clearTimeout(timer);
  }, [closingTrack]);

  useLayoutEffect(() => {
    swipeDirection.current = undefined;
    setSeekPreview(undefined);
    return () => {
      window.clearTimeout(gesture.current?.timer);
      gesture.current = undefined;
    };
  }, [track?.id, track?.publicPath]);

  if (
    !displayedTrack ||
    (displayedTrack.video && location.pathname === '/files/' + displayedTrack.id)
  )
    return null;

  function startGesture(event: React.PointerEvent<HTMLElement>) {
    if (!event.isPrimary) return;
    suppressClick.current = false;
    if (event.pointerType !== 'touch') return;
    const start: MobileTrackGesture = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      seeking: false,
    };
    window.clearTimeout(gesture.current?.timer);
    gesture.current = start;
    if (!track || (event.target as Element).closest('button')) return;
    start.timer = window.setTimeout(() => {
      const { duration, position } = useAudioPlayback.getState();
      if (!Number.isFinite(duration) || duration <= 0 || gesture.current !== start) return;
      start.seeking = true;
      suppressClick.current = true;
      setSeekPreview(position);
    }, SEEK_HOLD_MS);
  }

  function seekPosition(event: React.PointerEvent<HTMLElement>) {
    const { width, left } = event.currentTarget.getBoundingClientRect();
    const { duration } = useAudioPlayback.getState();
    if (width <= 0 || !Number.isFinite(duration) || duration <= 0) return;
    return duration * Math.min(1, Math.max(0, (event.clientX - left) / width));
  }

  function moveGesture(event: React.PointerEvent<HTMLElement>) {
    const start = gesture.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (moved <= HOLD_TOLERANCE_PX) return;
    window.clearTimeout(start.timer);
    if (start.seeking) setSeekPreview(seekPosition(event));
  }

  function finishGesture(event: React.PointerEvent<HTMLElement>) {
    const start = gesture.current;
    if (!start || start.pointerId !== event.pointerId) return;
    window.clearTimeout(start.timer);
    gesture.current = undefined;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    suppressClick.current = start.seeking || Math.hypot(dx, dy) > HOLD_TOLERANCE_PX;
    if (start.seeking) {
      setSeekPreview(undefined);
      if (Math.abs(dx) > HOLD_TOLERANCE_PX) {
        const position = seekPosition(event);
        if (position !== undefined) seekTrack(position);
      }
      return;
    }
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (!(track?.directoryId || track?.favoriteCursor || track?.loadPublicPlaylist)) return;
    if (useAudioPlayback.getState().loadingNext) return;
    const direction = dx < 0 ? 1 : -1;
    swipeDirection.current = direction;
    void advanceTrack(direction).finally(() => {
      if (useAudioPlayback.getState().track === track) swipeDirection.current = undefined;
    });
  }

  const trackEntryOffset =
    entryDirection === 1
      ? '[--mobile-track-offset:100%]'
      : entryDirection === -1
        ? '[--mobile-track-offset:-100%]'
        : '';

  return (
    <aside
      aria-label="Мини-плеер"
      data-explorer-obstacle
      aria-hidden={closing || undefined}
      onPointerDown={startGesture}
      onPointerMove={moveGesture}
      onPointerUp={finishGesture}
      onPointerCancel={(event) => {
        if (gesture.current?.pointerId !== event.pointerId) return;
        window.clearTimeout(gesture.current.timer);
        gesture.current = undefined;
        setSeekPreview(undefined);
      }}
      onContextMenu={(event) => {
        if (gesture.current || suppressClick.current) event.preventDefault();
      }}
      onClickCapture={(event) => {
        if (!suppressClick.current || event.detail === 0) return;
        suppressClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      className={`snow-panel fixed inset-x-4 z-40 flex touch-pan-y touch-pinch-zoom select-none items-center gap-1 rounded-theme border border-theme bg-theme-secondary p-2 [-webkit-touch-callout:none] shadow-theme-dropdown md:hidden ${hasBottomNav ? 'bottom-20' : 'bottom-4'} ${closing ? 'pointer-events-none motion-safe:animate-[mobile-player-close_180ms_ease-in_both]' : ''}`}
    >
      <MobilePlaybackProgress
        key={displayedTrack.publicPath ?? displayedTrack.id}
        preview={seekPreview}
      />
      <Link
        to={displayedTrack.video ? trackPath(displayedTrack) : '/player'}
        state={{ returnPath: location.pathname + location.search }}
        aria-label={`Открыть плеер: ${displayedTrack.name}`}
        tabIndex={closing ? -1 : undefined}
        className="relative min-w-0 flex-1 overflow-hidden rounded-theme"
      >
        <span
          key={trackKey}
          className={`flex min-w-0 items-center gap-2 motion-safe:animate-[mobile-track-in_200ms_ease-out_both] ${trackEntryOffset}`}
        >
          <TrackDetails track={displayedTrack} />
        </span>
      </Link>
      {seekPreview !== undefined && (
        <span className="relative shrink-0 px-1 text-xs tabular-nums text-theme-primary">
          {formatPlaybackTime(seekPreview)}
        </span>
      )}
      {remote && !closing ? (
        <MobileRemoteToggle />
      ) : (
        track && !track.publicPath && !closing && <TrackFavoriteButton fileId={track.id} />
      )}
      <StopButton
        disabled={closing}
        onStop={() => {
          if (track && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setClosingTrack(track);
          }
          stopTrack();
        }}
      />
    </aside>
  );
}

function MobileRemoteToggle() {
  const playing = useAudioPlayback((s) => s.playing);
  return (
    <button
      className={control + ' relative'}
      aria-label={playing ? 'Пауза' : 'Воспроизвести'}
      onClick={() => toggleTrack()}
    >
      {playing ? <Pause size={18} /> : <Play size={18} />}
    </button>
  );
}
function useMiniPlayback() {
  const track = useAudioPlayback((state) => state.track);
  const compact = useAudioPlayback((state) => state.compact);
  const { pathname, search } = useLocation();
  const show =
    !!track &&
    (track.publicPath ? pathname + search !== track.publicPath : pathname !== `/files/${track.id}`);
  return { track, compact, show };
}

function Transport() {
  const group = useSessionPlayer((s) => s.current);
  const locked = group && (!group.control || group.busy);
  const track = useAudioPlayback((state) => state.track);
  const playing = useAudioPlayback((state) => state.playing);
  const loadingNext = useAudioPlayback((state) => state.loadingNext);
  const canAdvance =
    !!(track?.directoryId || track?.favoriteCursor || track?.loadPublicPlaylist) && !loadingNext;
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        className={control}
        disabled={!canAdvance || locked}
        aria-label="Предыдущий трек"
        onClick={() => void advanceTrack(-1)}
      >
        <SkipBack size={19} />
      </button>
      <button
        type="button"
        className="inline-grid size-10 shrink-0 place-items-center rounded-theme bg-brand text-theme-on-brand hover:bg-brand-hover motion-safe:transition-transform motion-safe:active:scale-95"
        disabled={locked && !group?.blocked}
        aria-label={playing ? 'Пауза' : 'Воспроизвести'}
        onClick={() => toggleTrack()}
      >
        {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
      </button>
      <button
        type="button"
        className={control}
        disabled={!canAdvance || locked}
        aria-label="Следующий трек"
        onClick={() => void advanceTrack(1)}
      >
        <SkipForward size={19} />
      </button>
    </div>
  );
}

const trackLinkClass =
  'block truncate rounded-theme hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand';

function TrackDetails({
  track,
  interactive = false,
}: {
  track: PlaybackTrack;
  interactive?: boolean;
}) {
  const collectionPath = interactive ? playlistPath(track) : undefined;
  return (
    <>
      <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-theme bg-brand-light text-brand">
        {track.cover ? (
          <img src={track.cover} alt="" className="size-full object-cover" />
        ) : (
          <Music2 size={20} aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0">
        {interactive ? (
          <Link to={trackPath(track)} className={`${trackLinkClass} text-sm font-medium`}>
            {track.name}
          </Link>
        ) : (
          <span className="block truncate text-sm font-medium">{track.name}</span>
        )}
        {track.collection &&
          (collectionPath ? (
            <Link to={collectionPath} className={`${trackLinkClass} text-xs text-theme-secondary`}>
              {track.collection}
            </Link>
          ) : (
            <span className="block truncate text-xs text-theme-secondary">{track.collection}</span>
          ))}
      </span>
    </>
  );
}

const trackDetailsClass = 'flex min-w-0 items-center gap-3 rounded-theme text-left';

function TrackLink() {
  const track = useAudioPlayback((state) => state.track);
  const priorTrack = useRef(track);
  const [leaving, setLeaving] = useState<PlaybackTrack>();
  const trackId = track?.id;

  useLayoutEffect(() => {
    const previous = priorTrack.current;
    priorTrack.current = useAudioPlayback.getState().track;
    if (
      !previous ||
      !trackId ||
      previous.id === trackId ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setLeaving(undefined);
      return;
    }
    setLeaving(previous);
    const timer = window.setTimeout(() => setLeaving(undefined), 200);
    return () => window.clearTimeout(timer);
  }, [trackId]);

  if (!track) return null;
  return (
    <div className="relative overflow-hidden rounded-theme">
      {leaving && (
        <div
          key={leaving.id}
          aria-hidden="true"
          className={`${trackDetailsClass} pointer-events-none absolute inset-0 animate-[mini-track-out_200ms_ease-out_both]`}
        >
          <TrackDetails track={leaving} />
        </div>
      )}
      <div
        key={track.id}
        className={`${trackDetailsClass} ${leaving ? 'animate-[mini-track-in_200ms_ease-out_both]' : ''}`}
      >
        <TrackDetails track={track} interactive />
      </div>
    </div>
  );
}

function DesktopPlaybackProgress() {
  const group = useSessionPlayer((s) => s.current);
  const duration = useAudioPlayback((state) => state.duration);
  const position = useAudioPlayback((state) => state.position);
  const [scrubbing, setScrubbing] = useState(false);
  const [preview, setPreview] = useState<{ x: number; y: number; time: number }>();
  const seekPointer = useRef<number>();
  const progress = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;
  const elapsed = formatPlaybackTime(position);
  const total = formatPlaybackTime(duration);

  function previewAtPointer(event: React.PointerEvent<HTMLInputElement>) {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    if (width <= 0 || duration <= 0) return;
    const x = Math.min(width, Math.max(0, event.clientX - left));
    const y = Math.min(height, Math.max(0, event.clientY - top));
    const time = (x / width) * duration;
    setPreview({ x, y, time });
    if (event.pointerId === seekPointer.current) seekTrack(time);
  }

  function finishScrubbing() {
    seekPointer.current = undefined;
    setScrubbing(false);
    setPreview(undefined);
  }

  return (
    <>
      <PlaybackFill progress={progress} previewing={scrubbing} />
      <PlaybackSlider
        className="mini-playback-input absolute inset-0 rounded-theme"
        max={duration || 1}
        step={0.1}
        value={Math.min(position, duration)}
        aria-label="Позиция воспроизведения"
        aria-valuetext={`${elapsed} из ${total}`}
        disabled={!duration || (!!group && !group.control)}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0 || !duration) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          seekPointer.current = event.pointerId;
          setScrubbing(true);
          previewAtPointer(event);
        }}
        onPointerEnter={previewAtPointer}
        onPointerMove={(event) => {
          if (event.pointerId === seekPointer.current) {
            if ((event.buttons & 1) === 0) {
              finishScrubbing();
            } else if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.setPointerCapture(event.pointerId);
            }
          }
          previewAtPointer(event);
        }}
        onPointerLeave={() => {
          if (seekPointer.current === undefined) setPreview(undefined);
        }}
        onPointerUp={(event) => {
          if (event.pointerId !== seekPointer.current) return;
          previewAtPointer(event);
          finishScrubbing();
        }}
        onPointerCancel={finishScrubbing}
        onLostPointerCapture={(event) => {
          if ((event.buttons & 1) === 0) finishScrubbing();
        }}
        onBlur={finishScrubbing}
        onChange={(event) => seekTrack(event.currentTarget.valueAsNumber)}
      />
      {preview && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%_+_0.625rem)] whitespace-nowrap rounded-theme border border-theme bg-theme-secondary px-2 py-1 text-xs tabular-nums text-theme-primary shadow-theme-dropdown"
          style={{ left: `clamp(3.5rem, ${preview.x}px, calc(100% - 3.5rem))`, top: preview.y }}
        >
          {formatPlaybackTime(preview.time)} / {total}
        </span>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 bottom-1 flex justify-between text-[0.625rem] tabular-nums text-theme-secondary"
      >
        <span>{elapsed}</span>
        <span>{total}</span>
      </div>
    </>
  );
}

function StopButton({
  onStop = stopTrack,
  disabled = false,
}: { onStop?: () => void; disabled?: boolean } = {}) {
  const group = useSessionPlayer((s) => s.current);
  if (group?.audio) return <TogetherButton audio file={group.file} />;
  return (
    <button
      type="button"
      className={`relative ${control}`}
      aria-label="Остановить и закрыть плеер"
      title="Остановить и закрыть"
      onClick={onStop}
      disabled={disabled}
    >
      <X size={20} />
    </button>
  );
}

export function DesktopAudioMiniPlayer() {
  const group = useSessionPlayer((s) => s.current);
  const { show, compact, track } = useMiniPlayback();
  const location = useLocation();
  const panel = useRef<HTMLElement>(null);
  const previousBounds = useRef<DOMRect>();
  const runningAnimation = useRef<Animation>();

  useLayoutEffect(() => {
    const element = panel.current;
    if (!show || !element) return;
    const updateToastOffset = () => {
      const bounds = element.getBoundingClientRect();
      const offset =
        bounds.height && bounds.bottom > 0 && bounds.top < window.innerHeight
          ? Math.ceil(window.innerHeight - bounds.top + 16)
          : 16;
      useToastStore.getState().setToastDesktopBottomPx(offset);
    };
    updateToastOffset();
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(updateToastOffset);
    observer?.observe(element);
    window.addEventListener('scroll', updateToastOffset, { passive: true });
    window.addEventListener('resize', updateToastOffset);
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', updateToastOffset);
      window.removeEventListener('resize', updateToastOffset);
      useToastStore.getState().setToastDesktopBottomPx(16);
    };
  }, [show]);

  useLayoutEffect(() => {
    const element = panel.current;
    const previous = previousBounds.current;
    previousBounds.current = undefined;
    runningAnimation.current?.cancel();
    if (!element || !previous || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    const next = element.getBoundingClientRect();
    runningAnimation.current = element.animate(
      [
        { width: `${previous.width}px`, overflow: 'hidden' },
        { width: `${next.width}px`, overflow: 'hidden' },
      ],
      { duration: 240, easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)' },
    );
    return () => runningAnimation.current?.cancel();
  }, [compact]);

  if (!show || !track) return null;
  const hasPlaylist = !!(track.directoryId || track.favoriteCursor || track.loadPublicPlaylist);
  return (
    <div className="audio-mini-container pointer-events-none sticky bottom-4 z-30 mx-4 mb-4 hidden shrink-0 md:block lg:mx-6">
      <aside
        ref={panel}
        aria-label="Мини-плеер"
        data-explorer-obstacle
        className={`audio-mini-player pointer-events-auto relative ml-auto rounded-theme border border-theme bg-theme-secondary shadow-theme-dropdown ${compact ? 'w-[26rem] max-w-full' : 'w-full'}`}
      >
        <DesktopPlaybackProgress key={track.publicPath ?? track.id} />
        <div
          className="audio-mini-layout pointer-events-none relative grid h-full items-center gap-x-3 px-3 py-2 sm:px-4 [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_input]:pointer-events-auto"
          data-compact={compact}
        >
          <div className="min-w-0 [grid-area:track]">
            <TrackLink />
          </div>
          <div className="flex justify-center [grid-area:transport]">
            <Transport />
          </div>
          <div className="flex items-center justify-end [grid-area:actions]">
            {!compact && (
              <>
                {!group && !track.video && <PlaybackModes hasPlaylist={hasPlaylist} />}
                <PlaybackVolume floating />
                <Link
                  to={track.video ? trackPath(track) : '/player'}
                  state={{ returnPath: location.pathname + location.search }}
                  aria-label="Открыть плеер на весь экран"
                  title="На весь экран"
                  className={control}
                >
                  <Maximize2 size={17} />
                </Link>
              </>
            )}
            <button
              type="button"
              aria-expanded={!compact}
              className={control}
              aria-label={compact ? 'Развернуть мини-плеер' : 'Свернуть мини-плеер'}
              onClick={() => {
                previousBounds.current = panel.current?.getBoundingClientRect();
                useAudioPlayback.setState({ compact: !compact });
              }}
            >
              {compact ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </button>
            {!track.publicPath && <TrackFavoriteButton fileId={track.id} />}
            <StopButton />
          </div>
        </div>
      </aside>
    </div>
  );
}
