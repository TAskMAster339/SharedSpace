/// <reference types="jest" />
import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  getDirectoryById,
  getDirectoryContents,
  getDirectoryPath,
  Directory,
} from '../api/directories';
import { useAuthStore } from '../store/authStore';
import { useDirectoryStore } from '../store/directoryStore';
import DirectoryPage from './DirectoryPage';

const mockNavigate = jest.fn();
let mockDirectoryId = 'root-id';
const mockLocation = { pathname: '/directories/root-id', state: null };
const mockShared = { isShared: () => false, isLoading: false, sharedDirectories: [] };
const mockFavorites = {
  isFavorite: () => false,
  toggleFavorite: jest.fn(),
  loadFavorites: jest.fn(),
};
jest.mock(
  'react-router-dom',
  () => ({
    useParams: () => ({ id: mockDirectoryId }),
    useNavigate: () => mockNavigate,
    useLocation: () => mockLocation,
    Link: ({ to, children, ...props }: { to: string; children: React.ReactNode }) => (
      <a href={to} {...props}>
        {children}
      </a>
    ),
  }),
  { virtual: true },
);
jest.mock('../api/directories');
jest.mock('../hooks/useSharedDirectories', () => ({ useSharedDirectories: () => mockShared }));
jest.mock('../hooks/useFavorites', () => ({ useFavorites: () => mockFavorites }));
jest.mock('../components/SEOHead', () => () => null);

const root: Directory = {
  id: 'root-id',
  name: 'Root',
  owner_id: 'user-id',
  parent_id: null,
  type: 'root',
  size_bytes: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-02T00:00:00Z',
};
const child: Directory = {
  ...root,
  id: 'folder-id',
  parent_id: root.id,
  type: 'regular',
  name: 'Тестовая папка',
};
beforeEach(() => {
  jest.clearAllMocks();
  mockDirectoryId = root.id;
  mockLocation.pathname = '/directories/' + root.id;
  localStorage.clear();
  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  });
  useAuthStore.setState({
    accessToken: 'test-token',
    user: {
      id: 'user-id',
      email: 'review@example.test',
      username: 'review',
      activated: true,
      storage_quota: 1000000,
      storage_used: 0,
      shared_dirs_count: 0,
      shared_dirs_quota: 10,
      share_links_count: 0,
      share_links_quota: 10,
      created_at: root.created_at,
    },
  });
  useDirectoryStore.setState({
    personalStorageId: root.id,
    currentSection: null,
    directorySorts: {},
  });
  (getDirectoryById as jest.Mock).mockResolvedValue(root);
  (getDirectoryContents as jest.Mock).mockResolvedValue({
    id: root.id,
    name: root.name,
    subdirectories: [child],
    files: [],
  });
  (getDirectoryPath as jest.Mock).mockResolvedValue({
    path: [{ id: root.id, name: root.name, type: 'root', is_shared: false }],
  });
});
test.each(['grid', 'list'])('opens populated personal storage in %s view', async (mode) => {
  localStorage.setItem('directoryViewMode', mode);
  render(<DirectoryPage />);
  expect(await screen.findByRole('heading', { name: 'Личное хранилище' })).toBeVisible();
  expect(screen.getByText('Тестовая папка')).toBeVisible();
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Сортировка: по умолчанию' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: mode === 'grid' ? 'Список' : 'Сетка' }));
  expect(screen.getByText('Тестовая папка')).toBeVisible();
});
test('changing order on the loaded page requests sorted contents and keeps the page open', async () => {
  localStorage.setItem('directoryViewMode', 'list');
  render(<DirectoryPage />);
  await screen.findByRole('heading', { name: 'Личное хранилище' });
  fireEvent.click(screen.getByRole('button', { name: 'Объём: по умолчанию' }));
  await waitFor(() =>
    expect(getDirectoryContents).toHaveBeenLastCalledWith(
      'test-token',
      root.id,
      expect.objectContaining({ sort_by: 'size', order: 'asc' }),
      expect.any(AbortSignal),
    ),
  );
  expect(await screen.findByText('Тестовая папка')).toBeVisible();
});

test('root, photo and music folders keep separate sorting without cross-folder requests', async () => {
  const photo: Directory = { ...child, id: 'photo-id', name: 'Фотографии', purpose: 'image' };
  const music: Directory = { ...child, id: 'music-id', name: 'Музыка', purpose: 'audio' };
  const directories: Record<string, Directory> = {
    [root.id]: root,
    [photo.id]: photo,
    [music.id]: music,
  };
  (getDirectoryById as jest.Mock).mockImplementation(async (_token, id) => directories[id]);
  (getDirectoryContents as jest.Mock).mockImplementation(async (_token, id) => ({
    id,
    name: directories[id].name,
    subdirectories: id === root.id ? [child] : [],
    files: [],
  }));
  (getDirectoryPath as jest.Mock).mockImplementation(async (_token, id) => ({
    path: [{ ...directories[id], is_shared: false }],
  }));
  localStorage.setItem('directoryViewMode', 'list');
  const { rerender } = render(<DirectoryPage />);
  await screen.findByRole('heading', { name: 'Личное хранилище' });
  fireEvent.click(screen.getByRole('button', { name: 'Объём: по умолчанию' }));
  await waitFor(() => expect(screen.queryByText('Сортируем…')).not.toBeInTheDocument());

  const navigateTo = async (directory: Directory, heading: string) => {
    (getDirectoryContents as jest.Mock).mockClear();
    mockDirectoryId = directory.id;
    mockLocation.pathname = '/directories/' + directory.id;
    rerender(<DirectoryPage />);
    await screen.findByRole('heading', { name: heading });
    // No transitional request may use the previous folder ID or its cursor.
    expect(getDirectoryContents).toHaveBeenCalledTimes(1);
    const request = (getDirectoryContents as jest.Mock).mock.calls[0];
    expect(request[1]).toBe(directory.id);
    expect(request[2]).not.toHaveProperty('files_cursor');
    expect(request[2]).not.toHaveProperty('dirs_cursor');
    return request[2];
  };
  const chooseField = async (label: string) => {
    fireEvent.click(screen.getByRole('button', { name: /^Сортировка:/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: label }));
    await waitFor(() => expect(screen.queryByText('Сортируем…')).not.toBeInTheDocument());
  };

  expect(await navigateTo(photo, photo.name)).not.toHaveProperty('sort_by');
  expect(screen.getByRole('button', { name: 'Сортировка: по умолчанию' })).toBeVisible();
  await chooseField('Имя');
  expect((getDirectoryContents as jest.Mock).mock.calls.slice(-1)[0][2]).toMatchObject({
    sort_by: 'name',
    order: 'asc',
  });
  expect(await navigateTo(music, music.name)).not.toHaveProperty('sort_by');
  await chooseField('Дата изменения');
  fireEvent.click(screen.getByRole('button', { name: /^Сортировка:/ }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'По убыванию' }));
  await waitFor(() => expect(screen.queryByText('Сортируем…')).not.toBeInTheDocument());
  expect(await navigateTo(root, 'Личное хранилище')).toMatchObject({
    sort_by: 'size',
    order: 'asc',
  });
  expect(await navigateTo(photo, photo.name)).toMatchObject({ sort_by: 'name', order: 'asc' });
  expect(await navigateTo(music, music.name)).toMatchObject({
    sort_by: 'updated_at',
    order: 'desc',
  });
});

test('remembers the folder order after leaving the directory page and returning', async () => {
  localStorage.setItem('directoryViewMode', 'list');
  const { unmount } = render(<DirectoryPage />);
  await screen.findByRole('heading', { name: 'Личное хранилище' });
  fireEvent.click(screen.getByRole('button', { name: 'Объём: по умолчанию' }));
  fireEvent.click(screen.getByRole('button', { name: 'Объём: по возрастанию' }));
  await waitFor(() => expect(screen.queryByText('Сортируем…')).not.toBeInTheDocument());
  unmount();
  (getDirectoryContents as jest.Mock).mockClear();
  render(<DirectoryPage />);
  await screen.findByRole('heading', { name: 'Личное хранилище' });
  expect(screen.getByRole('button', { name: 'Сортировка: Объём, по убыванию' })).toBeVisible();
  expect(getDirectoryContents).toHaveBeenCalledTimes(1);
  expect(getDirectoryContents).toHaveBeenCalledWith(
    'test-token',
    root.id,
    expect.objectContaining({ sort_by: 'size', order: 'desc' }),
    expect.any(AbortSignal),
  );
});
test('account reset clears remembered folder sorting', async () => {
  useDirectoryStore.getState().setDirectorySort(root.id, { field: 'name', order: 'desc' });
  useDirectoryStore.getState().reset();
  useDirectoryStore.setState({ personalStorageId: root.id });
  render(<DirectoryPage />);
  await screen.findByRole('heading', { name: 'Личное хранилище' });
  expect(screen.getByRole('button', { name: 'Сортировка: по умолчанию' })).toBeVisible();
  expect((getDirectoryContents as jest.Mock).mock.calls[0][2]).not.toHaveProperty('sort_by');
});
