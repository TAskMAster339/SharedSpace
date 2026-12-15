import { VideoDock } from './VideoDock';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { VideoWatch } from './VideoWatch';
jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn() }), { virtual: true });
jest.mock('./SEOHead', () => () => null);
jest.mock('./ui/FilePreview', () => ({ FilePreview: () => null }));
test('plays the next clip unless automatic advance is disabled', () => {
  const select = jest.fn();
  render(
    <>
      <VideoDock />
      <VideoWatch
        id="a"
        title="Первый"
        owner="alex"
        src="/a"
        clips={[
          { id: 'a', filename: 'Первый' },
          { id: 'b', filename: 'Второй' },
        ]}
        onSelect={select}
        onBack={jest.fn()}
      />
    </>,
  );
  const video = screen.getByLabelText('Видеозапись');
  fireEvent.ended(video);
  expect(select).toHaveBeenCalledWith('b');
  fireEvent.click(screen.getByLabelText('Автопереход'));
  fireEvent.ended(video);
  expect(select).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Второй'));
  expect(select).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('Скачать')).toBeNull();
});

test('keeps the player mounted when the page closes in mini mode', () => {
  const media = window.matchMedia;
  window.matchMedia = () =>
    ({
      matches: true,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }) as unknown as MediaQueryList;
  const back = jest.fn();
  const { rerender } = render(
    <>
      <VideoDock />
      <VideoWatch id="a" title="Первый" owner="alex" src="/a" onBack={back} />
    </>,
  );
  const video = screen.getByLabelText('Видеозапись');
  fireEvent.click(screen.getByLabelText('Свернуть в мини-плеер'));
  expect(back).toHaveBeenCalledTimes(1);
  rerender(
    <>
      <VideoDock />
    </>,
  );
  expect(screen.getByLabelText('Видеозапись')).toBe(video);
  fireEvent.click(screen.getByLabelText('Закрыть мини-плеер'));
  expect(screen.queryByLabelText('Видеозапись')).toBeNull();
  window.matchMedia = media;
});

test('starting either media pauses the other without a second sound stream', () => {
  render(
    <>
      <audio aria-label="Музыка" />
      <VideoDock />
      <VideoWatch id="v" title="Ролик" owner="alex" src="/v" onBack={jest.fn()} />
    </>,
  );
  const audio = screen.getByLabelText('Музыка') as HTMLAudioElement;
  const video = screen.getByLabelText('Видеозапись') as HTMLVideoElement;
  for (const el of [audio, video]) {
    Object.defineProperty(el, 'paused', { value: false });
    el.pause = jest.fn();
  }
  fireEvent.play(video);
  expect(audio.pause).toHaveBeenCalledTimes(1);
  fireEvent.play(audio);
  expect(video.pause).toHaveBeenCalledTimes(1);
});
