/// <reference types="jest" />
import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import MainPage from './MainPage';
import { pauseTrack, toggleTrack } from '../store/audioPlaybackStore';

jest.mock(
  'react-router-dom',
  () => ({
    useLocation: () => ({ hash: globalThis.location.hash }),
    Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
      <a href={to}>{children}</a>
    ),
  }),
  { virtual: true },
);
jest.mock('../components/SEOHead', () => () => null);
jest.mock('../store/audioPlaybackStore', () => ({
  pauseTrack: jest.fn(),
  toggleTrack: jest.fn(),
  useAudioPlayback: () => false,
}));
beforeEach(() => {
  window.location.hash = '';
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = jest.fn();
  HTMLMediaElement.prototype.pause = jest.fn();
});
test('public demo album supports previous, next and close', () => {
  window.location.hash = '#demo-album';
  render(<MainPage />);
  expect(screen.getByText('1 / 3')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Предыдущее фото'));
  expect(screen.getByText('3 / 3')).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole('dialog', { hidden: true }), { key: 'ArrowRight' });
  expect(screen.getByText('1 / 3')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Закрыть'));
  expect(screen.queryByText('1 / 3')).not.toBeInTheDocument();
});
test('recipient sees the public sample and role changes affect only the demo', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  render(<MainPage />);
  fireEvent.click(screen.getByText('Скопировать ссылку'));
  expect(await screen.findByText('Скопировано')).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith(window.location.origin + '/#demo-album');
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('По приглашению'));
  expect(screen.queryByRole('button', { name: 'Скопировано' })).not.toBeInTheDocument();
  expect(screen.getByRole('combobox')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Права Анны'), { target: { value: 'edit' } });
  expect(screen.getByText('Анна добавила Лес.jpg')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Права Анны'), { target: { value: 'view' } });
  expect(screen.getByText('Анна может смотреть файлы')).toBeInTheDocument();
});
test('blocked clipboard provides a manual link', async () => {
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  render(<MainPage />);
  fireEvent.click(screen.getByText('Скопировать ссылку'));
  expect(await screen.findByLabelText('Скопируйте ссылку вручную')).toHaveValue(
    window.location.origin + '/#demo-album',
  );
});
test('registration, audio playback and video failure', () => {
  render(<MainPage />);
  expect(screen.getByText('Начать бесплатно')).toHaveAttribute('href', '/register');
  fireEvent.click(screen.getByText('На рассвете'));
  expect(toggleTrack).toHaveBeenCalledWith(expect.objectContaining({ src: '/demo/dawn.mp3' }));
  fireEvent.click(screen.getByText('Лето в горах'));
  expect(pauseTrack).toHaveBeenCalled();
  fireEvent.error(screen.getByLabelText('Демонстрационный ролик'));
  expect(screen.getByText(/Не удалось загрузить видео/)).toBeInTheDocument();
});

test('scroll cue opens gallery without animation when reduced motion is enabled', () => {
  const scrollIntoView = jest.fn();
  const previous = window.matchMedia;
  window.matchMedia = jest.fn().mockReturnValue({ matches: true });
  render(<MainPage />);
  const previousScroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
  fireEvent.click(screen.getByRole('button', { name: 'Смотреть дальше' }));
  expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant' });
  window.matchMedia = previous;
  HTMLElement.prototype.scrollIntoView = previousScroll;
});
