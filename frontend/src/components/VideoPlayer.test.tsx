import '@testing-library/jest-dom';
import { Device, releaseRemote, useRemote } from '../store/remotePlayback';
import React from 'react';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { VideoPlayer, videoTime } from './VideoPlayer';
test('video controls update playback and expose a fallback on error', () => {
  const next = jest.fn();
  render(<VideoPlayer src="/clip.webm" next={next} />);
  const video = screen.getByLabelText('Видеозапись') as HTMLVideoElement;
  fireEvent.change(screen.getByLabelText('Скорость'), { target: { value: '1.5' } });
  expect(video.playbackRate).toBe(1.5);
  fireEvent.click(screen.getByLabelText('Выключить звук'));
  expect(video.muted).toBe(true);
  fireEvent.click(screen.getByLabelText('Следующее видео'));
  expect(next).toHaveBeenCalledTimes(1);
  fireEvent.error(video);
  expect(screen.getByRole('alert').textContent).toContain('скачайте');
  expect(videoTime(3602)).toBe('1:00:02');
});

test('controls the remote video without starting the local element', () => {
  const send = jest.fn();
  useRemote.setState({
    source: { File: 'v', Playing: true, Rate: 1, Duration: 100, Name: 'PC', Volume: 1 } as Device,
    send,
  });
  try {
    render(<VideoPlayer src="/video.webm" fileId="v" next={jest.fn()} />);
    fireEvent.click(screen.getByLabelText('Пауза'));
    fireEvent.change(screen.getByLabelText('Позиция видео'), { target: { value: '12' } });
    fireEvent.click(screen.getByLabelText('Следующее видео'));
    expect(send.mock.calls.map((c) => c[0])).toEqual(['pause', 'seek', 'next']);
    fireEvent.click(screen.getByLabelText('Уменьшить громкость на 5%'));
    fireEvent.click(screen.getByLabelText('Уменьшить громкость на 5%'));
    expect(send).toHaveBeenLastCalledWith('volume', { Volume: 0.9 });
    expect((screen.getByLabelText('Видеозапись') as HTMLVideoElement).paused).toBe(true);
  } finally {
    act(() => releaseRemote());
  }
});

test('the compact video settings keep speed and autoplay accessible and close on Escape', () => {
  const change = jest.fn();
  render(<VideoPlayer src="/video.webm" onAutomatic={change} automatic next={jest.fn()} />);
  const button = screen.getByLabelText('Настройки видео');
  fireEvent.click(button);
  expect(button.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByLabelText('Автопереход'));
  expect(change).toHaveBeenCalledWith(false);
  fireEvent.keyDown(screen.getByLabelText('Скорость'), { key: 'Escape' });
  expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(button).toHaveFocus();
  fireEvent.click(button);
  fireEvent.pointerDown(screen.getByLabelText('Видеозапись'));
  expect(button).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByLabelText('Громкость устройства')).toBeNull();
});
