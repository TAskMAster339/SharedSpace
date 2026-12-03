import React from 'react';
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { FileItem } from './FileItem';
jest.mock(
  'react-router-dom',
  () => ({
    Link: ({ to, children, ...props }: { to: string; children: React.ReactNode }) => (
      <a href={to} {...props}>
        {children}
      </a>
    ),
  }),
  { virtual: true },
);
jest.mock('./TrackFavoriteButton', () => ({
  TrackFavoriteButton: () => <button>Быстрое избранное</button>,
}));
beforeEach(() => {
  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  });
});
test('audio in an ordinary folder has no playlist favorite shortcut', () => {
  render(
    <FileItem
      id="track"
      name="song.mp3"
      type="audio"
      date="Сегодня"
      size="1 МБ"
      to="/files/track"
      onToggleFavorite={jest.fn()}
    />,
  );
  expect(screen.queryByRole('button', { name: 'Быстрое избранное' })).not.toBeInTheDocument();
});
test('playlist audio keeps its playback and favorite shortcuts', () => {
  render(
    <FileItem
      id="track"
      name="song.mp3"
      type="audio"
      date="Сегодня"
      size="1 МБ"
      to="/files/track"
      onToggleFavorite={jest.fn()}
      onPlaybackToggle={jest.fn()}
    />,
  );
  expect(screen.getByRole('button', { name: 'Быстрое избранное' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Воспроизвести: song.mp3' })).toBeVisible();
});
