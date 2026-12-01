/// <reference types="jest" />
import {
  advanceTrack,
  bindAudioPlayer,
  loadPlaybackSettings,
  pauseTrack,
  PlaybackTrack,
  playTrack,
  prepareNextTrack,
  recoverTrack,
  stopTrack,
  toggleTrackRepeat,
  toggleTrackShuffle,
  useAudioPlayback,
  watchTrackBuffering,
  seekTrack,
} from './audioPlaybackStore';

const first = { id: 'one', name: 'Первый', src: '/one.mp3' };
const second = { id: 'two', name: 'Второй', src: '/two.mp3' };
let audio: HTMLAudioElement;

beforeEach(() => {
  audio = document.createElement('audio');
  jest.spyOn(audio, 'play').mockResolvedValue(undefined);
  jest.spyOn(audio, 'pause').mockImplementation(() => undefined);
  jest.spyOn(audio, 'load').mockImplementation(() => undefined);
  bindAudioPlayer(audio);
  localStorage.clear();
  loadPlaybackSettings();
});

afterEach(() => {
  stopTrack();
  bindAudioPlayer(null);
  jest.useRealTimers();
});

test('uses the source prepared during the current track when it ends', async () => {
  const loadPublicPlaylist = jest.fn<Promise<PlaybackTrack[]>, []>();
  const playlist = [first, second].map((track) => ({ ...track, loadPublicPlaylist }));
  loadPublicPlaylist.mockResolvedValue(playlist);
  playTrack(playlist[0]);

  prepareNextTrack();
  expect(loadPublicPlaylist).toHaveBeenCalledTimes(1);
  await advanceTrack(1, true);

  expect(useAudioPlayback.getState().track?.id).toBe(second.id);
  expect(loadPublicPlaylist).toHaveBeenCalledTimes(1);
});

test('cancels the pending automatic transition when the user pauses', async () => {
  let resolvePlaylist!: (tracks: PlaybackTrack[]) => void;
  const loadPublicPlaylist = () =>
    new Promise<PlaybackTrack[]>((resolve) => {
      resolvePlaylist = resolve;
    });
  const track = { ...first, loadPublicPlaylist };
  playTrack(track);
  prepareNextTrack();
  const transition = advanceTrack(1, true);
  pauseTrack();
  resolvePlaylist([track, second]);
  await transition;

  expect(useAudioPlayback.getState().track?.id).toBe(first.id);
  expect(useAudioPlayback.getState().loadingNext).toBe(false);
});

test('reloads shuffle and repeat from browser storage after the player closes', () => {
  toggleTrackShuffle();
  toggleTrackRepeat();
  toggleTrackRepeat();
  stopTrack();

  useAudioPlayback.setState({ repeat: 'off', shuffle: false });
  loadPlaybackSettings();

  expect(useAudioPlayback.getState()).toMatchObject({ repeat: 'track', shuffle: true });
});

test('renews the current source after a network error and keeps its position', async () => {
  jest.useFakeTimers();
  const loadPublicPlaylist = jest.fn().mockResolvedValue([{ ...first, src: '/fresh.mp3' }]);
  playTrack({ ...first, loadPublicPlaylist });
  seekTrack(18);
  const recovery = recoverTrack();
  window.dispatchEvent(new Event('online'));
  await recovery;

  expect(audio.getAttribute('src')).toBe('/fresh.mp3');
  expect(audio.currentTime).toBe(18);
  expect(audio.play).toHaveBeenCalledTimes(2);
});

test('prepares a single candidate after rapid shuffle and repeat changes', async () => {
  jest.useFakeTimers();
  jest.spyOn(audio, 'paused', 'get').mockReturnValue(false);
  const loadPublicPlaylist = jest.fn<Promise<PlaybackTrack[]>, []>();
  const playlist = [first, second].map((track) => ({ ...track, loadPublicPlaylist }));
  loadPublicPlaylist.mockResolvedValue(playlist);
  playTrack(playlist[0]);

  toggleTrackShuffle();
  toggleTrackRepeat();
  expect(loadPublicPlaylist).not.toHaveBeenCalled();

  jest.advanceTimersByTime(180);
  await advanceTrack(1, true);

  expect(loadPublicPlaylist).toHaveBeenCalledTimes(1);
  expect(useAudioPlayback.getState().track?.id).toBe(second.id);
});

test('preparing the next track does not cancel recovery for a stalled source', async () => {
  jest.useFakeTimers();
  jest.spyOn(audio, 'paused', 'get').mockReturnValue(false);
  const loadPublicPlaylist = jest.fn().mockResolvedValue([{ ...first, src: '/fresh.mp3' }]);
  playTrack({ ...first, loadPublicPlaylist });
  watchTrackBuffering();

  prepareNextTrack();
  jest.advanceTimersByTime(10_000);
  window.dispatchEvent(new Event('online'));
  await Promise.resolve();
  await Promise.resolve();

  expect(loadPublicPlaylist).toHaveBeenCalledTimes(2);
});
