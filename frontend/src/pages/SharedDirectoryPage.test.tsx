import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { resolveDirectoryShareLink } from '../api/sharelinks';
import { useDirectoryStore } from '../store/directoryStore';
import { useAuthStore } from '../store/authStore';
import SharedDirectoryPage from './SharedDirectoryPage';
const mockParams = new URLSearchParams();
const mockSetParams = jest.fn();
const mockNavigate = jest.fn();
jest.mock(
  'react-router-dom',
  () => ({
    useParams: () => ({ token: 'public-token' }),
    useSearchParams: () => [mockParams, mockSetParams],
    useNavigate: () => mockNavigate,
    Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
      <a href={to}>{children}</a>
    ),
  }),
  { virtual: true },
);
jest.mock('../api/sharelinks', () => ({
  ...jest.requireActual('../api/sharelinks'),
  resolveDirectoryShareLink: jest.fn(),
}));
jest.mock('../components/SEOHead', () => () => null);
const fixture = {
  id: 'folder',
  name: 'Публичная папка',
  token: 'public-token',
  purpose: 'general',
  owner_username: 'owner',
  subdirectories: [],
  files: [
    {
      id: 'one',
      filename: 'report.txt',
      extension: 'txt',
      mime_type: 'text/plain',
      size: 5,
      url: 'https://example.test/one',
      created_at: '2026-01-01',
      updated_at: '2026-01-02',
    },
  ],
};
beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  mockParams.delete('path');
  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  });
  useAuthStore.setState({ accessToken: null, user: null });
  useDirectoryStore.setState({ directorySorts: {} });
  (resolveDirectoryShareLink as jest.Mock).mockResolvedValue(fixture);
});
test('public folder sorting uses the shared controls and sorted server request', async () => {
  render(<SharedDirectoryPage />);
  await screen.findByText('report.txt');
  fireEvent.click(screen.getByRole('button', { name: 'Сортировка: по умолчанию' }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Объём' }));
  await waitFor(() =>
    expect(resolveDirectoryShareLink).toHaveBeenLastCalledWith(
      'public-token',
      expect.objectContaining({ sortBy: 'size', order: 'asc' }),
      null,
      expect.anything(),
      expect.any(AbortSignal),
    ),
  );
  await screen.findByText('report.txt');
  fireEvent.contextMenu(screen.getByRole('heading', { name: 'Публичная папка' }), {
    clientX: 20,
    clientY: 100,
  });
  expect(screen.getByRole('menuitemradio', { name: 'Объём' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'По убыванию' }));
  await waitFor(() =>
    expect(resolveDirectoryShareLink).toHaveBeenLastCalledWith(
      'public-token',
      expect.objectContaining({ sortBy: 'size', order: 'desc' }),
      null,
      expect.anything(),
      expect.any(AbortSignal),
    ),
  );
});
test('changing a public-folder sort ignores a late page and starts without its cursor', async () => {
  let resolveOld!: (value: typeof fixture) => void;
  (resolveDirectoryShareLink as jest.Mock).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
  );
  render(<SharedDirectoryPage />);
  await waitFor(() => expect(resolveDirectoryShareLink).toHaveBeenCalledTimes(1));
  const signal = (resolveDirectoryShareLink as jest.Mock).mock.calls[0][4];
  await act(async () =>
    useDirectoryStore
      .getState()
      .setDirectorySort('share:public-token:root', { field: 'name', order: 'desc' }),
  );
  await screen.findByText('report.txt');
  await act(async () => resolveOld({ ...fixture, name: 'Устаревший ответ' }));
  expect(signal.aborted).toBe(true);
  expect(screen.queryByText('Устаревший ответ')).not.toBeInTheDocument();
  const params = (resolveDirectoryShareLink as jest.Mock).mock.calls.slice(-1)[0][1];
  expect(params).toMatchObject({ sortBy: 'name', order: 'desc' });
  expect(params).not.toHaveProperty('filesCursor');
});
