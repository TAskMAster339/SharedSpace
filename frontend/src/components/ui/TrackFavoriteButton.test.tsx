/// <reference types="jest" />
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { addFavorite, removeFavorite } from '../../api/favorites';
import { useToastStore } from '../../hooks/useToast';
import { useAuthStore } from '../../store/authStore';
import { useFavoritesStore } from '../../store/favoritesStore';
import { TrackFavoriteButton } from './TrackFavoriteButton';

jest.mock('../../api/favorites');

afterEach(() => {
  useAuthStore.setState({ accessToken: null });
  useFavoritesStore.getState().reset();
  jest.resetAllMocks();
});

test('updates each control for the same track and restores the state on a failed change', async () => {
  useAuthStore.setState({ accessToken: 'test-token' });
  useFavoritesStore.setState({ loadedToken: 'test-token' });
  jest.mocked(addFavorite).mockResolvedValue(undefined);
  jest.mocked(removeFavorite).mockRejectedValue(new Error('offline'));

  render(
    <>
      <TrackFavoriteButton fileId="track" />
      <TrackFavoriteButton fileId="track" />
    </>,
  );

  fireEvent.click(screen.getAllByRole('button', { name: 'Добавить в избранное' })[0]);
  await waitFor(() => expect(addFavorite).toHaveBeenCalledWith('test-token', 'track'));
  const [first, second] = screen.getAllByRole('button', { name: 'Убрать из избранного' });
  expect(first.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(second);
  await waitFor(() => expect(removeFavorite).toHaveBeenCalledWith('test-token', 'track'));
  await waitFor(() =>
    expect(screen.getAllByRole('button', { name: 'Убрать из избранного' })).toHaveLength(2),
  );
  expect(useToastStore.getState().toasts.at(-1)?.message).toBe('Не удалось обновить избранное');
});
