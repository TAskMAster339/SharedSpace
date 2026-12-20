import { activeDevice, Device, positionAt, releaseRemote, useRemote } from './remotePlayback';
import {
  advanceTrack,
  bindAudioPlayer,
  playTrack,
  seekTrack,
  setTrackVolume,
  toggleTrack,
  toggleTrackRepeat,
  toggleTrackShuffle,
  useAudioPlayback,
} from './audioPlaybackStore';
const pc = {
  Device: 'pc',
  File: 'a',
  Audio: true,
  Playing: true,
  Active: true,
  Rate: 1.5,
  Position: 10,
  Duration: 60,
  Updated: 50,
} as Device;
const initial = useAudioPlayback.getState();
afterEach(() => {
  releaseRemote();
  bindAudioPlayer(null);
  useAudioPlayback.setState(initial);
});
test('follows only the active device and freezes paused progress', () => {
  const idle = { ...pc, Playing: false, Active: false, Updated: 90 };
  const paused = { ...pc, Playing: false };
  expect(activeDevice([idle, paused], 'phone')).toBe(paused);
  expect(activeDevice([pc], 'pc')).toBeUndefined();
  expect(positionAt(pc, 2000)).toBe(13);
  expect(positionAt(pc, 60000)).toBe(60);
  expect(positionAt(paused, 2000)).toBe(10);
});
test('routes transport and track changes without starting local audio', async () => {
  const send = jest.fn();
  const el = document.createElement('audio');
  const play = jest.spyOn(el, 'play');
  bindAudioPlayer(el);
  useRemote.setState({ source: pc, send });
  useAudioPlayback.setState({ track: { id: 'a', name: 'A', src: '' }, playing: true });
  toggleTrack();
  seekTrack(12);
  setTrackVolume(0.4);
  await advanceTrack(1);
  toggleTrackRepeat();
  toggleTrackShuffle();
  playTrack({ id: 'b', name: 'B', src: 'private-url' });
  expect(send.mock.calls.map((c) => c[0])).toEqual([
    'pause',
    'seek',
    'volume',
    'next',
    'modes',
    'modes',
    'start',
  ]);
  expect(send).toHaveBeenLastCalledWith(
    'start',
    expect.objectContaining({ File: 'b', Playing: true }),
  );
  expect(JSON.stringify(send.mock.calls)).not.toContain('private-url');
  expect(play).not.toHaveBeenCalled();
  expect(el.src).toBe('');
});
