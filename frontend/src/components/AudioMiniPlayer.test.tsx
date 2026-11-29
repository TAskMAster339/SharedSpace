/// <reference types="jest" />
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { DesktopAudioMiniPlayer, MobileAudioMiniPlayer } from './AudioMiniPlayer';
import * as playback from '../store/audioPlaybackStore';

jest.mock(
  'react-router-dom',
  () => ({
    useLocation: () => ({ pathname: '/dashboard', search: '' }),
    Link: ({
      children,
      to,
      ...props
    }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) => (
      <a href={to} aria-label={props['aria-label']}>
        {children}
      </a>
    ),
  }),
  { virtual: true },
);

const initialState = playback.useAudioPlayback.getState();

afterEach(() => {
  playback.useAudioPlayback.setState(initialState);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('keeps pause and track navigation available in the compact player', () => {
  const toggle = jest.spyOn(playback, 'toggleTrack').mockImplementation(() => undefined);
  const advance = jest.spyOn(playback, 'advanceTrack').mockResolvedValue(undefined);
  playback.useAudioPlayback.setState({
    track: { id: 'track', name: 'Трек.mp3', src: '/audio.mp3', directoryId: 'playlist' },
    playing: true,
    compact: true,
  });

  render(<DesktopAudioMiniPlayer />);

  const player = within(screen.getByRole('complementary', { name: 'Мини-плеер' }));
  fireEvent.click(player.getByRole('button', { name: 'Пауза' }));
  fireEvent.click(player.getByRole('button', { name: 'Предыдущий трек' }));
  fireEvent.click(player.getByRole('button', { name: 'Следующий трек' }));

  expect(toggle).toHaveBeenCalledTimes(1);
  expect(advance.mock.calls).toEqual([[-1], [1]]);
  expect(player.getByRole('slider', { name: 'Позиция воспроизведения' })).toBeTruthy();
  expect(player.queryByRole('slider', { name: 'Громкость' })).toBeNull();
  expect(player.queryByRole('link', { name: 'Открыть плеер на весь экран' })).toBeNull();
});

test.each([
  [{ directoryId: 'playlist' }, '/files/track', '/directories/playlist'],
  [
    { favoriteCursor: 'date|track', directoryId: 'playlist' },
    '/files/track?playlist=favorites&cursor=date%7Ctrack',
    '/favorites?tab=music',
  ],
  [
    {
      publicPath: '/share/dir/token?path=nested&file=track',
      publicPlaylistPath: '/share/dir/token?path=nested',
    },
    '/share/dir/token?path=nested&file=track',
    '/share/dir/token?path=nested',
  ],
  [{ publicPath: '/share/token', directoryId: 'private' }, '/share/token', undefined],
] as const)('uses the playback queue for playlist navigation (%j)', (queue, file, playlist) => {
  playback.useAudioPlayback.setState({
    track: { id: 'track', name: 'Трек.mp3', src: '/audio.mp3', collection: 'Плейлист', ...queue },
    compact: true,
  });
  render(<DesktopAudioMiniPlayer />);

  const trackLink = screen.getByRole('link', { name: 'Трек.mp3' });
  const playlistLink = screen.queryByRole('link', { name: 'Плейлист' });
  expect(trackLink.getAttribute('href')).toBe(file);
  expect(trackLink.contains(playlistLink)).toBe(false);
  expect(playlistLink?.getAttribute('href')).toBe(playlist);
});

test('opens the full player from the mobile track without a compact-mode control', () => {
  playback.useAudioPlayback.setState({
    track: { id: 'track', name: 'Трек.mp3', src: '/audio.mp3', directoryId: 'playlist' },
  });

  render(<MobileAudioMiniPlayer hasBottomNav />);

  const player = within(screen.getByRole('complementary', { name: 'Мини-плеер' }));
  expect(player.getByRole('link', { name: 'Открыть плеер: Трек.mp3' }).getAttribute('href')).toBe(
    '/player',
  );
  expect(player.getAllByRole('button')).toEqual([
    player.getByRole('button', { name: 'Остановить и закрыть плеер' }),
  ]);
});

test.each([
  [110, 12, false, 1],
  [-110, 12, false, -1],
  [15, 110, false, null],
  [8, 2, false, null],
  [110, 12, true, null],
])('handles mobile gestures (%s, %s, %s)', (dx, dy, cancelled, direction) => {
  const advance = jest.spyOn(playback, 'advanceTrack').mockResolvedValue(undefined);
  playback.useAudioPlayback.setState({
    track: { id: 'track', name: 'Трек.mp3', src: '/audio.mp3', directoryId: 'playlist' },
  });
  render(<MobileAudioMiniPlayer hasBottomNav />);
  const link = screen.getByRole('link', { name: 'Открыть плеер: Трек.mp3' });
  function pointer(type: string, clientX: number, clientY: number) {
    const event = new MouseEvent(type, { bubbles: true, clientX, clientY });
    Object.defineProperties(event, {
      isPrimary: { value: true },
      pointerId: { value: 1 },
      pointerType: { value: 'touch' },
    });
    fireEvent(link, event);
  }

  pointer('pointerdown', 140, 20);
  if (cancelled) pointer('pointercancel', 140 + dx, 20 + dy);
  pointer('pointerup', 140 + dx, 20 + dy);

  expect(advance.mock.calls).toEqual(direction === null ? [] : [[direction]]);
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
  const preventNativeNavigation = jest.fn((event: Event) => event.preventDefault());
  link.addEventListener('click', preventNativeNavigation);
  fireEvent(link, click);
  expect(preventNativeNavigation).toHaveBeenCalledTimes(
    !cancelled && Math.hypot(dx, dy) > 12 ? 0 : 1,
  );
});

test.each(['pointerup', 'pointercancel', 'track change'])(
  'previews a held seek and handles %s',
  (ending) => {
    jest.useFakeTimers();
    const seek = jest.spyOn(playback, 'seekTrack').mockImplementation(() => undefined);
    const advance = jest.spyOn(playback, 'advanceTrack').mockResolvedValue(undefined);
    playback.useAudioPlayback.setState({
      track: { id: 'track', name: 'Трек.mp3', src: '/audio.mp3', directoryId: 'playlist' },
      duration: 120,
      position: 30,
    });

    render(<MobileAudioMiniPlayer hasBottomNav />);
    const player = screen.getByRole('complementary', { name: 'Мини-плеер' });
    jest.spyOn(player, 'getBoundingClientRect').mockReturnValue({
      width: 280,
      left: 20,
      right: 300,
      x: 20,
      top: 0,
      bottom: 60,
      y: 0,
      height: 60,
      toJSON: () => ({}),
    });

    function pointer(type: string, clientX: number) {
      const event = new MouseEvent(type, { bubbles: true, clientX });
      Object.defineProperties(event, {
        isPrimary: { value: true },
        pointerId: { value: 1 },
        pointerType: { value: 'touch' },
      });
      fireEvent(player, event);
    }

    pointer('pointerdown', 90);
    act(() => jest.advanceTimersByTime(450));
    expect(screen.getByText('0:30')).toBeTruthy();
    pointer('pointermove', 230);
    expect(screen.getByText('1:30')).toBeTruthy();
    expect(seek).not.toHaveBeenCalled();

    if (ending === 'track change') {
      act(() =>
        playback.useAudioPlayback.setState({
          track: { id: 'next', name: 'Следующий.mp3', src: '/next.mp3', directoryId: 'playlist' },
        }),
      );
      pointer('pointerup', 230);
    } else {
      pointer(ending, 230);
    }
    expect(screen.queryByText('1:30')).toBeNull();
    expect(seek.mock.calls).toEqual(ending === 'pointerup' ? [[90]] : []);
    expect(advance).not.toHaveBeenCalled();
  },
);

test('seeks from the desktop background and changes volume from the vertical range', () => {
  const seek = jest.spyOn(playback, 'seekTrack').mockImplementation(() => undefined);
  const volume = jest.spyOn(playback, 'setTrackVolume').mockImplementation(() => undefined);
  playback.useAudioPlayback.setState({
    track: { id: 'track', name: 'Трек.mp3', src: '/audio.mp3', directoryId: 'playlist' },
    compact: false,
    duration: 120,
    position: 25,
    volume: 0.5,
  });

  render(<DesktopAudioMiniPlayer />);

  const timeline = screen.getByRole('slider', { name: 'Позиция воспроизведения' });
  const volumeSlider = screen.getByRole('slider', { name: 'Громкость' });
  expect(timeline.getAttribute('aria-valuetext')).toBe('0:25 из 2:00');
  expect(volumeSlider.getAttribute('aria-orientation')).toBe('vertical');
  expect(screen.getByRole('link', { name: 'Открыть плеер на весь экран' })).toBeTruthy();
  jest.spyOn(timeline, 'getBoundingClientRect').mockReturnValue({
    x: 20,
    y: 10,
    left: 20,
    right: 380,
    top: 10,
    bottom: 80,
    width: 360,
    height: 70,
    toJSON: () => ({}),
  });
  const preview = new MouseEvent('pointermove', { bubbles: true, clientX: 170, clientY: 25 });
  Object.defineProperty(preview, 'pointerId', { value: 1 });
  fireEvent(timeline, preview);
  expect(screen.getByText('0:50 / 2:00')).toBeTruthy();
  expect(seek).not.toHaveBeenCalled();

  fireEvent.change(timeline, { target: { value: '60' } });
  fireEvent.change(volumeSlider, { target: { value: '0.7' } });

  expect(seek).toHaveBeenCalledWith(60);
  expect(volume).toHaveBeenCalledWith(0.7);
});
