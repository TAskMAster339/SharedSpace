import { remoteCommand, useRemote, releaseRemote } from './remotePlayback';
import { audioSession, requestPlayback } from './sessionPlayer';
import { create } from 'zustand';
import { ApiError } from '../api/client';
import { getDirectoryContents } from '../api/directories';
import { getFavorites } from '../api/favorites';
import { getFileMetadata, getFileContentUrl } from '../api/files';
import { useToastStore } from '../hooks/useToast';
import { shuffleTracks, trackCandidates } from './audioQueue';
import { useAuthStore } from './authStore';

export interface PlaybackTrack {
  video?: boolean;
  id: string;
  src: string;
  name: string;
  cover?: string;
  collection?: string;
  directoryId?: string;
  favoriteCursor?: string;
  publicPath?: string;
  publicPlaylistPath?: string;
  loadPublicPlaylist?: () => Promise<PlaybackTrack[]>;
}

interface PlaybackState {
  track?: PlaybackTrack;
  playing: boolean;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  repeat: 'off' | 'playlist' | 'track';
  shuffle: boolean;
  compact: boolean;
  loadingNext: boolean;
}

const volumeStorageKey = 'sharedspace-audio-volume';
const defaultVolume = 0.5;

function readVolume() {
  try {
    const saved = localStorage.getItem(volumeStorageKey);
    if (saved === null || saved.trim() === '') return defaultVolume;
    const value = Number(saved);
    return Number.isFinite(value) && value >= 0 && value <= 1 ? value : defaultVolume;
  } catch {
    return defaultVolume;
  }
}

export const useAudioPlayback = create<PlaybackState>(() => ({
  playing: false,
  position: 0,
  duration: 0,
  volume: readVolume(),
  muted: false,
  repeat: 'off',
  shuffle: false,
  compact: false,
  loadingNext: false,
}));

let player: HTMLAudioElement | null = null;
let suspended = false;
export function suspendQueue() {
  releaseRemote();
  const user = useAuthStore.getState().user?.id;
  suspended = true;
  clearAudio();
  if (player) player.loop = false;
  return () => {
    clearAudio();
    suspended = false;
    if (player) player.loop = useAudioPlayback.getState().repeat === 'track';
    if (user === useAuthStore.getState().user?.id)
      window.dispatchEvent(new Event('directory-sync'));
  };
}
export function clearGroupTrack() {
  if (suspended) clearAudio();
}
export function loadGroupTrack(track: PlaybackTrack) {
  if (!suspended || !player) return;
  player.pause();
  player.loop = false;
  invalidateTransition();
  useAudioPlayback.setState({ track, position: 0, duration: 0, playing: false });
  player.src = track.src;
}

let revision = 0;
let shuffleOrder: string[] = [];
const mobilePlayback =
  typeof window.matchMedia === 'function'
    ? window.matchMedia('(max-width: 767px), (hover: none) and (pointer: coarse)')
    : undefined;
let mobile = mobilePlayback?.matches ?? false;

function applyTrackVolume() {
  if (!player) return;
  const { volume, muted } = useAudioPlayback.getState();
  player.volume = mobile ? 1 : volume;
  player.muted = !mobile && muted;
}

mobilePlayback?.addEventListener?.('change', (event) => {
  mobile = event.matches;
  applyTrackVolume();
});

function playbackSettingsKey() {
  return `sharedspace-audio-modes:${useAuthStore.getState().user?.id ?? 'guest'}`;
}

export function loadPlaybackSettings() {
  let repeat: PlaybackState['repeat'] = 'off';
  let shuffle = false;
  try {
    const saved = JSON.parse(localStorage.getItem(playbackSettingsKey()) ?? 'null');
    if (saved?.repeat === 'track' || saved?.repeat === 'playlist') repeat = saved.repeat;
    shuffle = saved?.shuffle === true;
  } catch {
    repeat = 'off';
  }
  useAudioPlayback.setState({ repeat, shuffle });
  if (player) player.loop = repeat === 'track';
}

function savePlaybackSettings() {
  const { repeat, shuffle } = useAudioPlayback.getState();
  try {
    localStorage.setItem(playbackSettingsKey(), JSON.stringify({ repeat, shuffle }));
  } catch {
    return;
  }
}

export function bindAudioPlayer(element: HTMLAudioElement | null) {
  player = element;
  applyTrackVolume();
  if (player) player.loop = useAudioPlayback.getState().repeat === 'track';
}

function reportPlaybackError() {
  player?.pause();
  useAudioPlayback.setState({ playing: false });
  useToastStore.getState().showToast('Не удалось воспроизвести трек', 'error');
}

export async function startLocalAudio() {
  if (!player || !useAudioPlayback.getState().track?.src) throw Error();
  intentToPlay = true;
  try {
    await player.play();
  } catch (error) {
    intentToPlay = false;
    throw error;
  }
}
export function resumeTrack() {
  if (remoteCommand('play')) return;
  if (useRemote.getState().offline) {
    window.dispatchEvent(new Event('media-resume'));
    return;
  }
  const shared = audioSession();
  if (shared) return shared.blocked ? shared.unlock() : shared.play(true);
  if (!player || !useAudioPlayback.getState().track) return;
  intentToPlay = true;
  const request = revision;
  const track = useAudioPlayback.getState().track;
  if (track?.src && !player.hasAttribute('src')) {
    player.src = track.src;
    player.currentTime = useAudioPlayback.getState().position;
  }
  if (player.error && track) {
    recoveryAttempts = 0;
    void recoverTrack();
    return;
  }
  if (player.ended && useAudioPlayback.getState().repeat !== 'track') {
    void advanceTrack(1, true);
    return;
  }
  void player.play().catch((error: DOMException) => {
    if (request !== revision || !intentToPlay || error.name === 'AbortError') return;
    if (player?.error && error.name !== 'NotAllowedError') {
      void recoverTrack();
      return;
    }
    intentToPlay = false;
    reportPlaybackError();
  });
}

export function playTrack(track: PlaybackTrack, preserveOrder = false, autoplay = true) {
  if (suspended) {
    requestPlayback({
      file: track.publicPath ? undefined : track.id,
      name: track.name,
      personal: () => playTrack(track, preserveOrder, autoplay),
    });
    return;
  }
  if (!track.publicPath && useRemote.getState().source) {
    if (autoplay)
      remoteCommand('start', {
        File: track.id,
        Audio: true,
        Playing: true,
        FavoriteCursor: track.favoriteCursor,
        Shuffle: useAudioPlayback.getState().shuffle,
        Repeat: useAudioPlayback.getState().repeat,
      });
    return;
  }
  if (track.publicPath || useRemote.getState().offline) releaseRemote();
  if (!preserveOrder) shuffleOrder = [];
  if (!player) return;
  const current = useAudioPlayback.getState();
  if (
    current.track?.id !== track.id ||
    current.track.publicPath !== track.publicPath ||
    !player.hasAttribute('src') ||
    !current.track.src
  ) {
    invalidateTransition();
    intentToPlay = autoplay;
    recoveryAttempts = 0;
    useAudioPlayback.setState({
      track,
      playing: false,
      position: 0,
      duration: 0,
      loadingNext: false,
    });
    player.src = track.src;
  } else {
    useAudioPlayback.setState({ track });
    if (player.error) player.src = track.src;
  }
  if (autoplay) resumeTrack();
}

export function toggleTrack(track?: PlaybackTrack) {
  if (
    track &&
    requestPlayback({
      file: track.publicPath ? undefined : track.id,
      name: track.name,
      personal: () => playTrack(track),
    })
  )
    return;
  const shared = audioSession();
  if (shared) {
    if (track && track.id !== shared.file) {
      if (shared.queue.some((f) => f.id === track.id)) shared.play(true, 0, track.id);
      else shared.participants();
      return;
    }
    if (shared.blocked) return shared.unlock();
    return shared.play(!shared.playing);
  }

  if (!player) return;
  const active = useAudioPlayback.getState().track;
  if (track && (track.id !== active?.id || track.publicPath !== active.publicPath)) {
    playTrack(track);
  } else if (useRemote.getState().source) {
    remoteCommand(useAudioPlayback.getState().playing ? 'pause' : 'play');
  } else if (useAudioPlayback.getState().loadingNext || recoveryRevision === revision) {
    pauseTrack();
  } else if (player.paused) {
    resumeTrack();
  } else {
    pauseTrack();
  }
}

export function pauseTrack() {
  if (remoteCommand('pause')) return;
  const shared = audioSession();
  if (shared) return shared.play(false);
  intentToPlay = false;
  invalidateTransition();
  player?.pause();
}

export function stopTrack() {
  if (remoteCommand('stop')) return;
  releaseRemote();
  if (suspended) {
    audioSession()?.participants();
    return;
  }
  clearAudio();
}
export function clearMirror() {
  releaseRemote();
  clearAudio();
}
export function mirrorTrack(track: PlaybackTrack) {
  invalidateTransition();
  intentToPlay = false;
  if (player) {
    player.pause();
    player.removeAttribute('src');
    player.load();
  }
  useAudioPlayback.setState({ track, loadingNext: false });
}
function clearAudio() {
  invalidateTransition();
  intentToPlay = false;
  recoveryAttempts = 0;
  shuffleOrder = [];
  useAudioPlayback.setState({
    track: undefined,
    playing: false,
    position: 0,
    duration: 0,
    compact: false,
    loadingNext: false,
  });
  if (!player) return;
  player.pause();
  player.removeAttribute('src');
  player.load();
}

export function seekTrack(position: number) {
  const shared = audioSession();
  if (shared) return shared.play(shared.playing, position);
  if (remoteCommand('seek', { Position: position })) return;
  if (player) player.currentTime = position;
  useAudioPlayback.setState({ position });
}

export function setTrackVolume(volume: number) {
  if (remoteCommand('volume', { Volume: volume })) return;
  useAudioPlayback.setState({ volume, muted: false });
  applyTrackVolume();
  try {
    localStorage.setItem(volumeStorageKey, String(volume));
  } catch {
    return;
  }
}

export function toggleTrackMute() {
  if (remoteCommand('mute')) return;
  const muted = !useAudioPlayback.getState().muted;
  useAudioPlayback.setState({ muted });
  applyTrackVolume();
}

export function toggleTrackRepeat(hasPlaylist = true) {
  const current = useAudioPlayback.getState().repeat;
  const repeat =
    current === 'off'
      ? hasPlaylist
        ? 'playlist'
        : 'track'
      : current === 'playlist'
        ? 'track'
        : 'off';
  if (remoteCommand('modes', { Shuffle: useAudioPlayback.getState().shuffle, Repeat: repeat }))
    return;
  if (player) player.loop = repeat === 'track';
  useAudioPlayback.setState({ repeat });
  savePlaybackSettings();
  invalidateTransition();
  scheduleNextTrackPreparation();
}

export function toggleTrackShuffle() {
  if (
    remoteCommand('modes', {
      Shuffle: !useAudioPlayback.getState().shuffle,
      Repeat: useAudioPlayback.getState().repeat,
    })
  )
    return;
  shuffleOrder = [];
  useAudioPlayback.setState((state) => ({ shuffle: !state.shuffle }));
  savePlaybackSettings();
  invalidateTransition();
  scheduleNextTrackPreparation();
}

export function trackPath(track: PlaybackTrack) {
  if (track.publicPath) return track.publicPath;
  const path = `/files/${track.id}`;
  if (!track.favoriteCursor) return path;
  return `${path}?${new URLSearchParams({ playlist: 'favorites', cursor: track.favoriteCursor })}`;
}

export function playlistPath(track: PlaybackTrack) {
  if (track.publicPath) return track.publicPlaylistPath;
  if (track.favoriteCursor) return '/favorites?tab=music';
  if (track.directoryId) return `/directories/${track.directoryId}`;
  return undefined;
}

type AdjacentTrack = { track: PlaybackTrack; shuffleOrder: string[] };

type PendingTrack = {
  revision: number;
  result: Promise<AdjacentTrack | undefined>;
};

let pendingNext: PendingTrack | undefined;
let preparationTimer: number | undefined;
let intentToPlay = false;
let recoveryRevision: number | undefined;
let recoveryAttempts = 0;
let bufferingTimer: number | undefined;

function invalidateTransition() {
  window.clearTimeout(preparationTimer);
  clearBufferingTimer();
  revision++;
  pendingNext = undefined;
  useAudioPlayback.setState({ loadingNext: false });
}

function scheduleNextTrackPreparation() {
  if (!player || player.paused || player.loop) return;
  preparationTimer = window.setTimeout(prepareNextTrack, 180);
}

export function trackPlaying() {
  clearBufferingTimer();
  prepareNextTrack();
}

export function prepareNextTrack() {
  if (suspended) return;
  window.clearTimeout(preparationTimer);
  const { track, repeat } = useAudioPlayback.getState();
  if (!track || repeat === 'track' || pendingNext?.revision === revision) return;
  const request = revision;
  const result = resolveAdjacent(track, 1, request);
  const pending = { revision: request, result };
  pendingNext = pending;
  void result.catch(() => {
    if (pendingNext === pending) pendingNext = undefined;
  });
}

export async function advanceTrack(direction: -1 | 1, finished = false) {
  if (useRemote.getState().source) {
    if (!finished) remoteCommand(direction === 1 ? 'next' : 'previous');
    return;
  }
  if (suspended) {
    if (!finished) audioSession()?.step(direction);
    return;
  }
  const { track, loadingNext } = useAudioPlayback.getState();
  if (!track || loadingNext || (finished && !intentToPlay)) return;
  window.clearTimeout(preparationTimer);
  const request = revision;
  const prepared = direction === 1 ? pendingNext : undefined;
  useAudioPlayback.setState({ loadingNext: true });
  try {
    let next: AdjacentTrack | undefined;
    try {
      next = await (prepared?.revision === request
        ? prepared.result
        : resolveAdjacent(track, direction, request));
    } catch (error) {
      if (!finished || !isTransient(error)) throw error;
      await retryDelay();
      if (revision === request) next = await resolveAdjacent(track, direction, request);
    }
    if (revision !== request) return;
    if (next) {
      shuffleOrder = next.shuffleOrder;
      if (next.track.id === track.id) {
        pendingNext = undefined;
        seekTrack(0);
      }
      playTrack(next.track, true);
      useAudioPlayback.setState({ loadingNext: false });
    } else if (finished && useAudioPlayback.getState().repeat === 'off') {
      stopTrack();
    }
  } catch {
    if (revision === request) {
      intentToPlay = false;
      useToastStore.getState().showToast('Не удалось открыть соседний трек', 'error');
    }
  } finally {
    if (revision === request) useAudioPlayback.setState({ loadingNext: false });
  }
}

function isTransient(error: unknown) {
  return !(error instanceof ApiError) || error.status >= 500 || error.status === 429;
}

function retryDelay() {
  return new Promise<void>((resolve) => {
    function finish() {
      window.clearTimeout(timer);
      window.removeEventListener('online', finish);
      resolve();
    }
    const timer = window.setTimeout(finish, navigator.onLine ? 1000 : 8000);
    window.addEventListener('online', finish, { once: true });
  });
}

export function watchTrackBuffering() {
  if (bufferingTimer !== undefined || !intentToPlay || !player || player.paused) return;
  const audio = player;
  bufferingTimer = window.setTimeout(() => {
    bufferingTimer = undefined;
    if (player === audio && !audio.paused && audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
      void recoverTrack();
    }
  }, 10000);
}

function clearBufferingTimer() {
  window.clearTimeout(bufferingTimer);
  bufferingTimer = undefined;
}

export async function recoverTrack() {
  const { track, position } = useAudioPlayback.getState();
  const audio = player;
  const request = revision;
  if (!audio || !track || recoveryRevision === request || !intentToPlay) return;
  if (recoveryAttempts >= 2 || audio.error?.code === 3) {
    intentToPlay = false;
    reportPlaybackError();
    return;
  }
  recoveryRevision = request;
  try {
    while (recoveryAttempts < 2 && request === revision && intentToPlay) {
      recoveryAttempts++;
      await retryDelay();
      if (request !== revision || !intentToPlay) return;
      try {
        const token = useAuthStore.getState().accessToken;
        const publicTracks = track.loadPublicPlaylist
          ? await track.loadPublicPlaylist()
          : undefined;
        const src =
          publicTracks?.find((entry) => entry.id === track.id)?.src ??
          (!track.publicPath && token ? (await getFileContentUrl(token, track.id)).url : track.src);
        if (request !== revision || !intentToPlay) return;
        useAudioPlayback.setState({ track: { ...track, src } });
        audio.src = src;
        audio.currentTime = position;
        await audio.play();
        return;
      } catch (error) {
        if (request !== revision || !intentToPlay) return;
        if (error instanceof DOMException && error.name === 'NotAllowedError') break;
        if (!isTransient(error)) break;
      }
    }
    if (request === revision && intentToPlay) {
      intentToPlay = false;
      reportPlaybackError();
    }
  } finally {
    if (recoveryRevision === request) recoveryRevision = undefined;
  }
}

async function resolveAdjacent(
  track: PlaybackTrack,
  direction: -1 | 1,
  request: number,
): Promise<AdjacentTrack | undefined> {
  const accessToken = useAuthStore.getState().accessToken;
  let order = shuffleOrder;
  let publicTracks: PlaybackTrack[] = [];
  const { repeat, shuffle } = useAudioPlayback.getState();
  const playlistRepeat = repeat === 'playlist';
  let entries: Omit<PlaybackTrack, 'src'>[];
  if (track.loadPublicPlaylist) {
    publicTracks = await track.loadPublicPlaylist();
    entries = publicTracks;
  } else if (track.favoriteCursor && accessToken) {
    if (!shuffle && !playlistRepeat && direction === 1) {
      let cursor: string | undefined = track.favoriteCursor;
      while (cursor && revision === request) {
        const page = await getFavorites(accessToken, { purpose: 'audio', limit: 20, cursor });
        const candidate = await resolveCandidates(page.favorites.map(favoriteTrack));
        if (candidate) return candidate;
        cursor = page.next_cursor;
      }
      return;
    }
    const { favorites } = await getFavorites(accessToken, { purpose: 'audio' });
    entries = favorites.map(favoriteTrack);
  } else if (track.directoryId && accessToken) {
    const directory = await getDirectoryContents(accessToken, track.directoryId);
    const files = [...directory.files];
    let cursor = directory.next_files_cursor;
    while (cursor && revision === request) {
      const page = await getDirectoryContents(accessToken, track.directoryId, {
        files_cursor: cursor,
        files_limit: 100,
      });
      files.push(...page.files);
      cursor = page.next_files_cursor;
    }
    entries = files
      .filter((entry) => entry.mime_type.startsWith('audio/'))
      .map((entry) => ({
        id: entry.id,
        name: entry.filename,
        cover: entry.cover_url ?? directory.cover_url,
        collection: directory.name,
        directoryId: track.directoryId,
      }));
  } else {
    return;
  }

  if (revision !== request) return;
  const tracks = new Map(entries.map((entry) => [entry.id, entry]));
  const ids = [...tracks.keys()];
  let candidates = trackCandidates(ids, track.id, direction, playlistRepeat);
  if (shuffle) {
    if (!order.includes(track.id)) {
      order = [track.id, ...shuffleTracks(ids.filter((id) => id !== track.id))];
    }
    const pending = ids.filter((id) => !order.includes(id));
    order = [...order.filter((id) => id === track.id || tracks.has(id)), ...shuffleTracks(pending)];
    candidates = trackCandidates(order, track.id, direction, playlistRepeat && direction === -1);
    if (playlistRepeat && direction === 1 && candidates.length === 0) {
      order = shuffleTracks(ids, track.id);
      candidates = order;
    }
  }
  return resolveCandidates(
    candidates.flatMap((id) => {
      const candidate = tracks.get(id);
      return candidate ? [candidate] : [];
    }),
  );
  function favoriteTrack(entry: Awaited<ReturnType<typeof getFavorites>>['favorites'][number]) {
    return {
      id: entry.id,
      name: entry.filename,
      cover: entry.cover_url,
      collection: 'Избранная музыка',
      favoriteCursor: `${entry.favorited_at}|${entry.id}`,
    };
  }

  async function resolveCandidates(entries: Omit<PlaybackTrack, 'src'>[]) {
    for (const entry of entries) {
      if (revision !== request) return;
      try {
        const publicTrack = publicTracks.find((item) => item.id === entry.id);
        let url = publicTrack?.src;
        if (!url && accessToken) ({ url } = await getFileContentUrl(accessToken, entry.id));
        if (!url || revision !== request) return;
        return { track: { ...entry, src: url }, shuffleOrder: order };
      } catch (error) {
        if (!(error instanceof ApiError && (error.status === 403 || error.status === 404)))
          throw error;
      }
    }
  }
}

export function queueOrder() {
  return [...shuffleOrder];
}
export function restoreOrder(order: string[], modes?: { Shuffle: boolean; Repeat: string }) {
  if (modes) {
    invalidateTransition();
    const repeat = modes.Repeat === 'track' || modes.Repeat === 'playlist' ? modes.Repeat : 'off';
    useAudioPlayback.setState({ shuffle: modes.Shuffle, repeat });
    if (player) player.loop = repeat === 'track';
    savePlaybackSettings();
  }
  shuffleOrder = order.filter((id) => typeof id === 'string');
  if (modes) scheduleNextTrackPreparation();
}
export function rememberAudio(user: string) {
  const key = 'sharedspace-queue:' + user;
  let closed = false;
  let last = '';
  const save = () => {
    if (suspended) return;
    const { track, position } = useAudioPlayback.getState();
    if (!track || track.video || track.publicPath || useAuthStore.getState().user?.id !== user)
      return;
    const value = JSON.stringify({
      id: track.id,
      position: Math.floor(position),
      favoriteCursor: track.favoriteCursor,
      order:
        useRemote.getState().source?.Order ?? useRemote.getState().offline?.Order ?? shuffleOrder,
    });
    if (value !== last) {
      try {
        localStorage.setItem(key, value);
        last = value;
      } catch {
        return;
      }
    }
  };
  const unsubscribe = useAudioPlayback.subscribe((next, prev) => {
    if (suspended) return;
    if (
      prev.track &&
      !prev.track.publicPath &&
      !next.track &&
      useAuthStore.getState().user?.id === user
    ) {
      try {
        localStorage.removeItem(key);
        last = '';
      } catch {
        return;
      }
    }
    save();
  });
  let seq = 0;
  async function sync(initial = false) {
    const current = useAudioPlayback.getState().track;
    const token = useAuthStore.getState().accessToken;
    if (
      useRemote.getState().source ||
      current?.video ||
      suspended ||
      !token ||
      current?.publicPath ||
      (!current && !initial)
    )
      return;
    const request = ++seq;
    const active = () =>
      !suspended &&
      !closed &&
      !useRemote.getState().source &&
      request === seq &&
      current === useAudioPlayback.getState().track &&
      useAuthStore.getState().user?.id === user;
    try {
      const saved = current ?? JSON.parse(localStorage.getItem(key) ?? 'null');
      if (!saved || typeof saved.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(saved.id)) return;
      const file = await getFileMetadata(token, saved.id);
      if (!active()) return;
      if (!file.mime_type.startsWith('audio/')) {
        stopTrack();
        return;
      }
      if (current) {
        invalidateTransition();
        useAudioPlayback.setState({
          track: {
            ...current,
            name: file.filename,
            directoryId: file.directory_id,
            cover: file.cover_url,
          },
        });
        scheduleNextTrackPreparation();
        return;
      }
      const { url } = await getFileContentUrl(token, file.id);
      if (!active() || !player) return;
      restoreOrder(Array.isArray(saved.order) ? saved.order : []);
      useAudioPlayback.setState({
        track: {
          id: file.id,
          name: file.filename,
          directoryId: file.directory_id,
          cover: file.cover_url,
          src: url,
          favoriteCursor:
            typeof saved.favoriteCursor === 'string' ? saved.favoriteCursor : undefined,
        },
        playing: false,
        duration: 0,
        position: Number.isFinite(saved.position) && saved.position > 0 ? saved.position : 0,
      });
    } catch (e) {
      if (active() && e instanceof ApiError && [403, 404].includes(e.status)) {
        stopTrack();
        localStorage.removeItem(key);
      }
    }
  }
  const refresh = () => void sync(!useAudioPlayback.getState().track);
  void sync(true);
  window.addEventListener('directory-sync', refresh);
  window.addEventListener('pagehide', save);
  return () => {
    closed = true;
    unsubscribe();
    window.removeEventListener('directory-sync', refresh);
    window.removeEventListener('pagehide', save);
  };
}
