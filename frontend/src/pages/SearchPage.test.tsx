/// <reference types="jest" />
import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { removeFavorite } from '../api/favorites';
import { globalSearch } from '../api/search';
import { searchItem, searchResponse } from '../testUtils/searchFixtures';
import SearchPage from './SearchPage';
const mockSetParams = jest.fn();
jest.mock(
  'react-router-dom',
  () => ({
    useSearchParams: () => [new URLSearchParams({ q: 'report' }), mockSetParams],
    Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
      <a href={to}>{children}</a>
    ),
  }),
  { virtual: true },
);
jest.mock('../api/favorites', () => ({
  ...jest.requireActual('../api/favorites'),
  addFavorite: jest.fn().mockResolvedValue(undefined),
  removeFavorite: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../api/search', () => ({
  ...jest.requireActual('../api/search'),
  globalSearch: jest.fn(),
}));
jest.mock('../store/authStore', () => ({
  useAuthStore: (selector: (state: { accessToken: string }) => unknown) =>
    selector({ accessToken: 'token' }),
}));
jest.mock('../components/SEOHead', () => () => null);
const mockFavorites = {
  isFavorite: jest.fn().mockReturnValue(false),
  toggleFavorite: jest.fn(),
  loadFavorites: jest.fn(),
};
jest.mock('../hooks/useFavorites', () => ({ useFavorites: () => mockFavorites }));
const request = globalSearch as jest.MockedFunction<typeof globalSearch>;
beforeEach(() => {
  jest.clearAllMocks();
  mockFavorites.isFavorite.mockReturnValue(false);
  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  });
});
test('loads the next file page and keeps folders visible', async () => {
  request
    .mockResolvedValueOnce(
      searchResponse({
        files: { items: [searchItem('f1')], next_cursor: 'next' },
        directories: { items: [searchItem('d1')] },
      }),
    )
    .mockResolvedValueOnce(searchResponse({ files: { items: [searchItem('f2')] } }));
  render(<SearchPage />);
  await screen.findByText('f1');
  fireEvent.click(
    within(screen.getByRole('region', { name: 'Файлы' })).getByRole('button', {
      name: 'Показать ещё',
    }),
  );
  await screen.findByText('f2');
  expect(screen.getByText('d1')).toBeVisible();
  expect(
    within(screen.getByRole('region', { name: 'Файлы' })).queryByRole('button', {
      name: 'Показать ещё',
    }),
  ).not.toBeInTheDocument();
});
test('selecting a category updates the URL query flag', async () => {
  request.mockResolvedValue(searchResponse());
  render(<SearchPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Папки', exact: true }));
  await waitFor(() => expect(mockSetParams).toHaveBeenCalledWith({ q: '/d report' }));
});

test('search results expose permitted row actions and disable forbidden batch mutations', async () => {
  request.mockResolvedValue(
    searchResponse({
      files: {
        items: [
          {
            ...searchItem('f1', 'report.txt'),
            permissions: {
              view: true,
              download: true,
              upload: false,
              create_folder: false,
              delete: false,
              rename: false,
              invite: false,
              change_role: false,
              remove_member: false,
              delete_directory: false,
              create_link: true,
            },
          },
        ],
      },
    }),
  );
  render(<SearchPage />);
  await screen.findByText('report.txt');
  fireEvent.click(screen.getByRole('button', { name: 'Открыть меню действий' }));
  expect(screen.getByRole('menuitem', { name: 'Поделиться ссылкой' })).toBeVisible();
  expect(screen.queryByRole('menuitem', { name: 'Удалить' })).not.toBeInTheDocument();
  expect(screen.queryByRole('menuitem', { name: 'Переименовать' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать всё' }));
  fireEvent.click(screen.getByRole('button', { name: 'Действия с выделенным' }));
  expect(screen.getByRole('menuitem', { name: 'Переместить', exact: true })).toBeDisabled();
  expect(screen.getByRole('menuitem', { name: 'В корзину', exact: true })).toBeDisabled();
});

test('bulk remove from favorites reaches the API even before favorite flags are loaded', async () => {
  request.mockResolvedValue(searchResponse({ files: { items: [searchItem('f1', 'report.txt')] } }));
  mockFavorites.isFavorite.mockReturnValue(true);
  render(<SearchPage />);
  await screen.findByText('report.txt');
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать всё' }));
  mockFavorites.isFavorite.mockReturnValue(false);
  fireEvent.click(screen.getByRole('button', { name: 'Убрать из избранного', exact: true }));
  await waitFor(() => expect(removeFavorite).toHaveBeenCalledWith('token', 'f1'));
});

test('people-only results have no empty file categories or selection toolbar', async () => {
  request.mockResolvedValue(
    searchResponse({
      users: { items: [{ ...searchItem('person', 'Vafeaw'), username: 'Vafeaw' }] },
    }),
  );
  render(<SearchPage />);
  await screen.findByText('@Vafeaw');
  expect(screen.queryByRole('region', { name: 'Файлы' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Папки' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Выбрать всё' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Пригласить' })).toBeVisible();
});
test('selection offers one favorite action and opens secondary commands from More', async () => {
  request.mockResolvedValue(
    searchResponse({
      files: { items: [searchItem('f1', 'one.txt'), searchItem('f2', 'two.txt')] },
    }),
  );
  render(<SearchPage />);
  await screen.findByText('one.txt');
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать всё' }));
  expect(screen.getByRole('button', { name: 'В избранное', exact: true })).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Убрать из избранного', exact: true }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'В корзину', exact: true })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Действия с выделенным' }));
  expect(screen.getByRole('menuitem', { name: 'В корзину', exact: true })).toBeInTheDocument();
});

test('secondary selection menu supports Escape and returns focus to More', async () => {
  request.mockResolvedValue(
    searchResponse({
      files: { items: [searchItem('f1', 'one.txt'), searchItem('f2', 'two.txt')] },
    }),
  );
  render(<SearchPage />);
  await screen.findByText('one.txt');
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать всё' }));
  const more = screen.getByRole('button', { name: 'Действия с выделенным' });
  fireEvent.click(more);
  expect(screen.getByRole('menu')).toBeVisible();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(more).toHaveFocus();
});
