import React from 'react';
import '@testing-library/jest-dom';
import { Device, releaseRemote, useRemote } from '../../store/remotePlayback';
import * as playback from '../../store/audioPlaybackStore';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { AudioPreview } from './AudioPreview';

const initialState = playback.useAudioPlayback.getState();

afterEach(() => {
  playback.useAudioPlayback.setState(initialState);
  jest.restoreAllMocks();
});

test('uses the shared session to seek and switch tracks', () => {
  const session = { id: 'track', name: 'Ночной рейс', src: '/track.mp3', directoryId: 'folder' };
  const seek = jest.spyOn(playback, 'seekTrack').mockImplementation(() => undefined);
  const next = jest.spyOn(playback, 'advanceTrack').mockResolvedValue(undefined);
  playback.useAudioPlayback.setState({ track: session, duration: 90, playing: true });
  render(<AudioPreview name={session.name} session={session} />);

  fireEvent.change(screen.getByRole('slider', { name: 'Позиция воспроизведения' }), {
    target: { value: '30' },
  });
  expect(seek).toHaveBeenCalledWith(30);
  fireEvent.click(screen.getByRole('button', { name: 'Следующий трек' }));
  expect(next).toHaveBeenCalledWith(1);
  expect(screen.getByRole('button', { name: 'Пауза' })).toBeTruthy();
});

test('shows the public track as inactive while the same file is playing privately', () => {
  const track = { id: 'track', name: 'Трек', src: '/track.mp3' };
  playback.useAudioPlayback.setState({ track, duration: 90, playing: true });
  render(<AudioPreview name={track.name} session={{ ...track, publicPath: '/share/token' }} />);

  expect(screen.getByRole('button', { name: 'Воспроизвести' })).toBeTruthy();
  expect(screen.getByRole('slider', { name: 'Позиция воспроизведения' })).toBeDisabled();
});

test('keeps the fullscreen shortcut in preview and shows the return control only in fullscreen', () => {
  const onExpand = jest.fn();
  const onCollapse = jest.fn();
  const props = { name: 'Трек', onCollapse };
  const { rerender } = render(<AudioPreview {...props} onExpand={onExpand} />);

  expect(screen.queryByRole('button', { name: /Свернуть|Выйти/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Открыть плеер на весь экран' }));
  expect(onExpand).toHaveBeenCalledTimes(1);

  rerender(<AudioPreview {...props} fullScreen />);
  fireEvent.click(screen.getByRole('button', { name: 'Выйти из полноэкранного плеера' }));
  expect(onCollapse).toHaveBeenCalledTimes(1);
});

test.each([undefined, '/share/token'])(
  'keeps the track cover non-interactive (%s)',
  (publicPath) => {
    const session = { id: 'track', name: 'Трек', src: '/track.mp3', publicPath };
    render(<AudioPreview name={session.name} cover="/cover.jpg" session={session} />);

    expect(screen.getByAltText('')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Воспроизвести: Трек' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Воспроизвести' })).toBeTruthy();
  },
);

test('plays ordinary audio only in the file preview and pauses on exit', () => {
  const pause = jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const { unmount } = render(<AudioPreview name="Файл.mp3" localSrc="/file.mp3" />);
  const audio = screen.getByLabelText<HTMLAudioElement>('Файл.mp3');

  expect(audio.controls).toBe(true);
  expect(screen.queryByRole('button', { name: 'Следующий трек' })).toBeNull();
  fireEvent.play(audio);
  expect(playback.useAudioPlayback.getState().track).toBeUndefined();
  unmount();
  expect(pause).toHaveBeenCalledTimes(1);
});

test('reveals idle controls on movement and click without replacing buttons', () => {
  jest.useFakeTimers();
  render(<AudioPreview name="Трек" fullScreen onCollapse={jest.fn()} />);

  const getReturnButton = () =>
    screen.getByRole('button', { name: 'Выйти из полноэкранного плеера' });
  const firstAppearance = getReturnButton();

  fireEvent.click(screen.getByRole('button', { name: 'Показать кнопки на обложке' }));

  expect(firstAppearance).toBe(getReturnButton());
  const controls = screen.getByRole('group', { name: 'Действия на обложке' });
  act(() => jest.advanceTimersByTime(3100));
  expect(controls).toHaveAttribute('data-idle', 'true');
  fireEvent.pointerMove(window, { pointerType: 'mouse' });
  expect(controls).toHaveAttribute('data-idle', 'false');
  act(() => jest.advanceTimersByTime(3100));
  fireEvent.click(screen.getByRole('button', { name: 'Показать кнопки на обложке' }));
  expect(controls).toHaveAttribute('data-idle', 'false');
  jest.useRealTimers();
  expect(getReturnButton()).toBeInTheDocument();
});

test.each([false, true])('keeps devices in the transport row (fullscreen %s)', (fullScreen) => {
  const track = { id: 'f', name: 'Music', src: '/audio', directoryId: 'd' };
  render(
    <AudioPreview
      name={track.name}
      session={track}
      fullScreen={fullScreen}
      onExpand={fullScreen ? undefined : jest.fn()}
      onCollapse={jest.fn()}
    />,
  );
  const controls = screen.getByRole('group', { name: 'Управление воспроизведением' });
  expect(controls).toContainElement(screen.getByLabelText('Устройства воспроизведения'));
  expect(controls).toContainElement(screen.getByLabelText('Следующий трек'));
});

test('remote volume buttons use five point steps and never change local volume', () => {
  const session = { id: 'audio', name: 'Запись', src: '' };
  const send = jest.fn();
  const source = { File: 'audio', Name: 'ПК', Volume: 0.98, Device: 'pc' } as Device;
  useRemote.setState({ source, send });
  try {
    render(<AudioPreview name={session.name} session={session} fullScreen />);
    const up = screen.getByRole('button', { name: 'Увеличить громкость на 5%' });
    const down = screen.getByRole('button', { name: 'Уменьшить громкость на 5%' });
    fireEvent.click(up);
    expect(send).toHaveBeenLastCalledWith('volume', { Volume: 1 });
    expect(up).toBeDisabled();
    act(() => useRemote.setState({ source: { ...source, Volume: 1 } }));
    act(() => useRemote.setState({ source: { ...source, Volume: 0.03 } }));
    fireEvent.click(down);
    expect(send).toHaveBeenLastCalledWith('volume', { Volume: 0 });
    expect(down).toBeDisabled();
    act(() => releaseRemote());
    expect(screen.queryByLabelText('Громкость устройства')).toBeNull();
    expect(playback.useAudioPlayback.getState().volume).toBe(initialState.volume);
  } finally {
    act(() => releaseRemote());
  }
});

test('controls the bound audio from the playback actions and restores volume after mute', () => {
  const audio = new Audio();
  playback.useAudioPlayback.setState({ volume: 0.6, muted: false });
  playback.bindAudioPlayer(audio);
  try {
    render(<AudioPreview name="Трек" />);
    const actions = screen.getByRole('group', { name: 'Управление воспроизведением' });
    const mute = screen.getByRole('button', { name: 'Выключить звук' });
    expect(actions).toContainElement(mute);
    fireEvent.click(mute);
    expect(audio.muted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Включить звук' }));
    expect(audio.muted).toBe(false);
    expect(audio.volume).toBeCloseTo(0.6);
    fireEvent.click(mute);
    fireEvent.change(screen.getByRole('slider', { name: 'Громкость' }), {
      target: { value: '0.25' },
    });
    expect(audio.muted).toBe(false);
    expect(audio.volume).toBeCloseTo(0.25);
  } finally {
    playback.bindAudioPlayer(null);
  }
});
