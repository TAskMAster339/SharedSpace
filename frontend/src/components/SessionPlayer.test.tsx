import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { useSessionPlayer, SessionPlayer } from '../store/sessionPlayer';
import { VideoPlayer } from './VideoPlayer';
import { AudioPreview } from './ui/AudioPreview';
import { useAudioPlayback } from '../store/audioPlaybackStore';

const initial = useAudioPlayback.getState();
function session(audio: boolean, control: boolean) {
  const current: SessionPlayer = {
    audio,
    control,
    file: 'f',
    count: 2,
    queue: [
      { id: 'f', filename: 'File' },
      { id: 'next', filename: 'Next' },
    ],
    playing: false,
    blocked: false,
    busy: false,
    play: jest.fn(),
    step: jest.fn(),
    unlock: jest.fn(),
    participants: jest.fn(),
  };
  useSessionPlayer.setState({ current });
  return current;
}
afterEach(() => {
  useSessionPlayer.setState({ current: undefined });
  useAudioPlayback.setState(initial);
});
test('standard video controls send commands and still offer fullscreen and participants', () => {
  const room = session(false, true);
  render(<VideoPlayer fileId="f" src="/movie.webm" />);
  fireEvent.click(screen.getByLabelText('Воспроизвести'));
  expect(room.play).toHaveBeenCalledWith(true);
  fireEvent.click(screen.getByLabelText('Следующее видео'));
  expect(room.step).toHaveBeenCalledWith(1);
  fireEvent.click(screen.getByLabelText('Участники сеанса'));
  expect(room.participants).toHaveBeenCalled();
  expect(screen.getByLabelText('Полный экран')).toBeEnabled();
  expect(screen.queryByLabelText('Скорость')).toBeNull();
});
test('participant cannot seek with keyboard or slider but can mute video', () => {
  const room = session(false, false);
  render(<VideoPlayer fileId="f" src="/movie.webm" />);
  fireEvent.keyDown(screen.getByLabelText('Видеоплеер'), { key: 'ArrowRight' });
  expect(room.play).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Позиция видео')).toBeDisabled();
  expect(screen.getByLabelText('Выключить звук')).toBeEnabled();
});
test.each([false, true])(
  'audio sessions use the transport controls (fullscreen %s)',
  (fullScreen) => {
    const room = session(true, true);
    const track = { id: 'f', directoryId: 'd', src: '/audio', name: 'Music' };
    useAudioPlayback.setState({ track, duration: 120 });
    render(
      <AudioPreview
        session={track}
        name={track.name}
        fullScreen={fullScreen}
        onCollapse={jest.fn()}
        onExpand={fullScreen ? undefined : jest.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText('Воспроизвести'));
    expect(room.play).toHaveBeenCalledWith(true);
    fireEvent.change(screen.getByLabelText('Позиция воспроизведения'), { target: { value: '12' } });
    expect(room.play).toHaveBeenCalledWith(false, 12);
    expect(screen.getByRole('group', { name: 'Управление воспроизведением' })).toContainElement(
      screen.getByLabelText('Участники сеанса'),
    );
    expect(screen.queryByLabelText('Устройства воспроизведения')).toBeNull();
    expect(screen.getByLabelText('Участники сеанса')).toHaveTextContent('2');
  },
);
