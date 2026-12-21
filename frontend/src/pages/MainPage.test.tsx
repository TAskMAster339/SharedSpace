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
jest.mock('../api/subscriptions', () => ({
  usePlanData: () => ({
    data: { monthly_price: -299, storage_gb: 100, shared_dirs_quota: 50, share_links_quota: 10000 },
  }),
  rubles: () => '−299 ₽',
}));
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
  expect(screen.queryByRole('combobox', { name: 'Права Анны' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('По приглашению'));
  expect(screen.queryByRole('button', { name: 'Скопировано' })).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Права Анны' })).toBeInTheDocument();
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

test('demo uses supported targets and cancels pending conversions when the format changes', async () => {
  render(<MainPage />);
  const format = screen.getByRole('combobox', { name: 'Формат' });
  expect(format).toHaveValue('webp');
  expect(screen.queryByRole('option', { name: 'MP3' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Конвертировать'));
  expect(screen.getByText('Конвертировать')).toBeDisabled();
  fireEvent.change(format, { target: { value: 'png' } });
  expect(screen.getByText('Конвертировать')).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Видео' }));
  expect(screen.getByRole('combobox', { name: 'Формат' })).toHaveValue('gif');
  fireEvent.click(screen.getByText('Конвертировать'));
  expect(await screen.findByText('Поход.gif', {}, { timeout: 3000 })).toBeInTheDocument();
  expect(screen.getByText('Далее · GIF → MP4')).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'GIF' })).not.toBeInTheDocument();
});
test('audio demo shows the result immediately with reduced motion', () => {
  const previous = window.matchMedia;
  window.matchMedia = jest.fn().mockReturnValue({ matches: true });
  try {
    render(<MainPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Аудио' }));
    fireEvent.click(screen.getByText('Конвертировать'));
    expect(screen.getByRole('status')).toHaveTextContent('Рассвет.mp3');
    expect(screen.getByText('Далее · MP3 → WAV')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Фото' }));
    fireEvent.click(screen.getByText('Конвертировать'));
    expect(screen.getByText('Новый файл')).toBeVisible();
    expect(screen.getByText('Озеро.webp')).toBeVisible();
    expect(screen.getByText('Далее · WEBP → JPG')).toBeVisible();
    const format = screen.getByRole('combobox', { name: 'Формат' });
    fireEvent.change(format, { target: { value: 'gif' } });
    expect(screen.getByText('Пример · WEBP → GIF')).toBeVisible();
    fireEvent.click(screen.getByText('Конвертировать'));
    expect(screen.getByText('Озеро.gif')).toBeVisible();
    expect(format).toHaveValue('mp4');
  } finally {
    window.matchMedia = previous;
  }
});
test('office demo switches between shared documents and replays edits', () => {
  render(<MainPage />);
  expect(screen.getByText('Маршрут.docx')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Таблица'));
  expect(screen.getByRole('table')).toHaveTextContent('12 000 ₽');
  fireEvent.click(screen.getByText('Слайды'));
  fireEvent.click(screen.getByText('Повторить'));
  expect(screen.getByText('Алтай.pptx')).toBeInTheDocument();
  expect(screen.getByText('Слайды')).toHaveAttribute('aria-pressed', 'true');
});
test('FAQ explains ownership and links to the noncommercial license', () => {
  render(<MainPage />);
  fireEvent.click(screen.getByText('Кому принадлежат мои файлы?'));
  expect(screen.getByText(/SharedSpace на них не претендует/)).toBeVisible();
  fireEvent.click(screen.getByText('Где посмотреть исходный код SharedSpace?'));
  expect(screen.getByRole('link', { name: 'PolyForm Noncommercial 1.0.0' })).toHaveAttribute(
    'href',
    'https://github.com/TAskMAster339/SharedSpace/blob/main/LICENSE',
  );
});
