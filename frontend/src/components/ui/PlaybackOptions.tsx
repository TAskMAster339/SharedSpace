import React, { useEffect, useRef, useState } from 'react';
import { Repeat, Repeat1, Shuffle, Volume2, VolumeX } from 'lucide-react';
import {
  setTrackVolume,
  toggleTrackMute,
  toggleTrackRepeat,
  toggleTrackShuffle,
  useAudioPlayback,
} from '../../store/audioPlaybackStore';
import { cn } from '../../utils/cn';

import { PlaybackSlider } from './PlaybackSlider';

export const playbackControl =
  'inline-grid size-11 shrink-0 place-items-center rounded-theme text-theme-secondary transition-colors hover:bg-theme-hover hover:text-theme-primary focus-visible:outline focus-visible:outline-brand disabled:opacity-40 motion-safe:transition motion-safe:active:scale-95';

export function PlaybackModes({ hasPlaylist }: { hasPlaylist: boolean }) {
  const repeat = useAudioPlayback((state) => state.repeat);
  const shuffle = useAudioPlayback((state) => state.shuffle);
  const repeatLabel =
    repeat === 'playlist'
      ? 'Повторяется плейлист. Включить повтор трека'
      : repeat === 'track'
        ? 'Повторяется трек. Выключить повтор'
        : hasPlaylist
          ? 'Повтор плейлиста'
          : 'Повтор трека';
  const RepeatIcon = repeat === 'track' ? Repeat1 : Repeat;
  return (
    <div className="flex items-center gap-1">
      {hasPlaylist && (
        <button
          type="button"
          className={cn(
            playbackControl,
            '[grid-area:shuffle]',
            shuffle && 'bg-brand-light text-brand',
          )}
          aria-label="Перемешать треки"
          title="Перемешать треки"
          aria-pressed={shuffle}
          onClick={toggleTrackShuffle}
        >
          <Shuffle size={19} />
        </button>
      )}
      <button
        type="button"
        className={cn(
          playbackControl,
          '[grid-area:repeat]',
          repeat !== 'off' && 'bg-brand-light text-brand',
        )}
        aria-label={repeatLabel}
        title={repeatLabel}
        aria-pressed={repeat !== 'off'}
        onClick={() => toggleTrackRepeat(hasPlaylist)}
      >
        <RepeatIcon size={20} />
      </button>
    </div>
  );
}

export function PlaybackVolume({ floating = false }: { floating?: boolean }) {
  const volume = useAudioPlayback((state) => state.volume);
  const muted = useAudioPlayback((state) => state.muted);
  const label = muted ? 'Включить звук' : 'Выключить звук';
  const value = muted ? 0 : volume;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const volumeGroup = useRef<HTMLDivElement>(null);
  const volumePointer = useRef<number>();
  const [dismissed, setDismissed] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  useEffect(() => {
    if (!floating || dismissed) return;
    function dismissVolume(event: KeyboardEvent) {
      const group = volumeGroup.current;
      if (event.key !== 'Escape' || !group?.matches(':hover, :focus-within')) return;
      event.preventDefault();
      if (group.contains(document.activeElement)) buttonRef.current?.focus();
      volumePointer.current = undefined;
      setAdjusting(false);
      setDismissed(true);
    }

    window.addEventListener('keydown', dismissVolume);
    return () => window.removeEventListener('keydown', dismissVolume);
  }, [dismissed, floating]);

  const button = (
    <button
      ref={buttonRef}
      type="button"
      className={playbackControl}
      aria-label={label}
      title={floating ? undefined : label}
      onClick={toggleTrackMute}
    >
      {muted || volume === 0 ? <VolumeX size={19} /> : <Volume2 size={19} />}
    </button>
  );

  function changeVolumeFromPointer(event: React.PointerEvent<HTMLInputElement>) {
    if (event.pointerId !== volumePointer.current) return;
    const { bottom, height } = event.currentTarget.getBoundingClientRect();
    if (height <= 0) return;
    const fraction = Math.min(1, Math.max(0, (bottom - event.clientY) / height));
    setTrackVolume(Math.round(fraction * 100) / 100);
  }

  function finishAdjusting() {
    volumePointer.current = undefined;
    setAdjusting(false);
  }

  if (floating) {
    return (
      <div
        className="playback-volume playback-volume-floating pointer-events-auto relative shrink-0"
        ref={volumeGroup}
        data-dismissed={dismissed}
        data-adjusting={adjusting}
        onPointerEnter={() => setDismissed(false)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setDismissed(false);
        }}
      >
        {button}
        <div className="playback-volume-popover absolute bottom-full left-1/2 z-20 -translate-x-1/2 pb-2">
          <div className="flex w-14 flex-col items-center gap-1 rounded-theme border border-theme bg-theme-secondary px-2 py-3 shadow-theme-dropdown">
            <span aria-hidden="true" className="text-xs tabular-nums text-theme-secondary">
              {Math.round(value * 100)}%
            </span>
            <PlaybackSlider
              className="playback-volume-slider"
              max={1}
              step={0.01}
              value={value}
              aria-label="Громкость"
              aria-orientation="vertical"
              aria-valuetext={`${Math.round(value * 100)}%`}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.focus({ preventScroll: true });
                event.currentTarget.setPointerCapture(event.pointerId);
                volumePointer.current = event.pointerId;
                setAdjusting(true);
                changeVolumeFromPointer(event);
              }}
              onPointerMove={(event) => {
                if (event.pointerId !== volumePointer.current) return;
                if ((event.buttons & 1) === 0) {
                  finishAdjusting();
                  return;
                }
                if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.setPointerCapture(event.pointerId);
                }
                changeVolumeFromPointer(event);
              }}
              onPointerUp={(event) => {
                changeVolumeFromPointer(event);
                finishAdjusting();
              }}
              onPointerCancel={finishAdjusting}
              onLostPointerCapture={(event) => {
                if ((event.buttons & 1) === 0) finishAdjusting();
              }}
              onChange={(event) => setTrackVolume(event.currentTarget.valueAsNumber)}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="playback-volume flex w-28 shrink-0 items-center gap-1">
      {button}
      <PlaybackSlider
        max={1}
        step={0.01}
        value={value}
        aria-label="Громкость"
        showPercentage
        onChange={(event) => setTrackVolume(event.currentTarget.valueAsNumber)}
      />
    </div>
  );
}
