import { useRemote } from '../store/remotePlayback';
import { rememberOpenedFile } from '../api/dashboard';
import { audioSession } from '../store/sessionPlayer';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  advanceTrack,
  bindAudioPlayer,
  loadPlaybackSettings,
  rememberAudio,
  trackPlaying,
  recoverTrack,
  pauseTrack,
  resumeTrack,
  seekTrack,
  stopTrack,
  trackPath,
  useAudioPlayback,
  watchTrackBuffering,
} from '../store/audioPlaybackStore';
import { useAuthStore } from '../store/authStore';

export function AudioEngine() {
  const userId = useAuthStore((state) => state.user?.id);
  const track = useAudioPlayback((state) => state.track);
  const previous = useRef<typeof track>(undefined);
  const { pathname, search } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    stopTrack();
    loadPlaybackSettings();
    if (userId) return rememberAudio(userId);
  }, [userId]);

  useEffect(() => {
    const priorTrack = previous.current;
    previous.current = track;
    const priorPath = priorTrack?.publicPath;
    if (
      track &&
      !audioSession() &&
      priorTrack &&
      priorTrack.id !== track.id &&
      (priorPath ? pathname + search === priorPath : pathname === `/files/${priorTrack.id}`)
    ) {
      navigate(trackPath(track), { replace: true });
    }
  }, [navigate, pathname, search, track]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    if (!track) {
      session.metadata = null;
      session.playbackState = 'none';
      session.setPositionState?.();
      return;
    }
    if (typeof MediaMetadata !== 'undefined') {
      session.metadata = new MediaMetadata({
        title: track.name,
        album: track.collection ?? '',
        artwork: track.cover ? [{ src: track.cover }] : [],
      });
    }

    const actions: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
      play: resumeTrack,
      pause: pauseTrack,
      stop: stopTrack,
      seekto: ({ seekTime }) => {
        const { duration } = useAudioPlayback.getState();
        if (duration > 0 && seekTime !== undefined) {
          seekTrack(Math.min(duration, Math.max(0, seekTime)));
        }
      },
    };
    if (track.directoryId || track.favoriteCursor || track.loadPublicPlaylist) {
      actions.previoustrack = () => void advanceTrack(-1);
      actions.nexttrack = () => void advanceTrack(1);
    }

    const registered: MediaSessionAction[] = [];
    for (const action of Object.keys(actions) as MediaSessionAction[]) {
      try {
        session.setActionHandler(action, actions[action] ?? null);
        registered.push(action);
      } catch {
        continue;
      }
    }

    return () => {
      for (const action of registered) session.setActionHandler(action, null);
      session.setPositionState?.();
    };
  }, [track]);

  return (
    <audio
      data-personal-audio=""
      ref={bindAudioPlayer}
      preload="auto"
      onPlay={() => {
        if (userId && track && !track.publicPath) rememberOpenedFile(userId, track.id);
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
        useAudioPlayback.setState({ playing: true });
      }}
      onPause={() => {
        if (useRemote.getState().source) return;
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = useAudioPlayback.getState().track
            ? 'paused'
            : 'none';
        }
        useAudioPlayback.setState({ playing: false });
      }}
      onTimeUpdate={({ currentTarget }) => {
        if (useRemote.getState().source) return;
        const { currentTime, duration, playbackRate } = currentTarget;
        if ('mediaSession' in navigator && Number.isFinite(duration) && duration > 0) {
          navigator.mediaSession.setPositionState?.({
            duration,
            position: Math.min(currentTime, duration),
            playbackRate,
          });
        }
        useAudioPlayback.setState({ position: currentTime });
      }}
      onDurationChange={({ currentTarget }) =>
        !useRemote.getState().source &&
        useAudioPlayback.setState({
          duration: Number.isFinite(currentTarget.duration) ? currentTarget.duration : 0,
        })
      }
      onEnded={() => {
        useAudioPlayback.setState({ playing: false });
        void advanceTrack(1, true);
      }}
      onPlaying={trackPlaying}
      onWaiting={watchTrackBuffering}
      onStalled={watchTrackBuffering}
      onError={() => !useRemote.getState().source && void recoverTrack()}
    />
  );
}
