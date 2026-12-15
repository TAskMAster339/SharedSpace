import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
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
