/// <reference types="jest" />
import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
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
jest.mock('../api/search', () => ({
  ...jest.requireActual('../api/search'),
  globalSearch: jest.fn(),
}));
jest.mock('../store/authStore', () => ({
  useAuthStore: (selector: (state: { accessToken: string }) => unknown) =>
    selector({ accessToken: 'token' }),
}));
jest.mock('../components/SEOHead', () => () => null);
const request = globalSearch as jest.MockedFunction<typeof globalSearch>;
beforeEach(() => jest.clearAllMocks());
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
