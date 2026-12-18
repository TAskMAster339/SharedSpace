/// <reference types="jest" />
import { ApiError } from '../api/client';
import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  getDirectoryById,
  getDirectoryContents,
  getDirectoryPath,
  updateDirectory,
  Directory,
} from '../api/directories';
import { useAuthStore } from '../store/authStore';
import { useDirectoryStore } from '../store/directoryStore';
import DirectoryPage from './DirectoryPage';
import { useOnFileConverted } from '../hooks/useFileConversion';
import { getFileMetadata, softDeleteFile, restoreFile, moveFile } from '../api/files';
import { useToastStore } from '../hooks/useToast';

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
jest.mock('../hooks/useFileConversion', () => ({
  ...jest.requireActual('../hooks/useFileConversion'),
  useOnFileConverted: jest.fn(),
}));
jest.mock('../api/files', () => ({
  ...jest.requireActual('../api/files'),
  getFileMetadata: jest.fn(),
  softDeleteFile: jest.fn(),
  restoreFile: jest.fn(),
  moveFile: jest.fn(),
  getFilePreviewUrl: jest.fn().mockResolvedValue(null),
}));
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
  root.permissions = undefined;
  useToastStore.setState({ toasts: [] });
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

test('conversion reloads sorted contents instead of inserting the result first', async () => {
  localStorage.setItem('directoryViewMode', 'list');
  const created = {
    id: 'z-file',
    filename: 'z.pdf',
    extension: 'pdf',
    mime_type: 'application/pdf',
    size: 3,
    created_at: root.created_at,
    updated_at: root.updated_at,
    directory_id: root.id,
  };
  (getFileMetadata as jest.Mock).mockResolvedValue(created);
  render(<DirectoryPage />);
  await screen.findByRole('heading', { name: 'Личное хранилище' });
  fireEvent.click(screen.getByRole('button', { name: 'Имя: по умолчанию' }));
  await waitFor(() => expect(screen.queryByText('Сортируем…')).not.toBeInTheDocument());
  (getDirectoryContents as jest.Mock).mockClear();
  (getDirectoryContents as jest.Mock).mockResolvedValue({
    id: root.id,
    name: root.name,
    subdirectories: [],
    files: [{ ...created, id: 'a-file', filename: 'a.pdf' }, created],
  });
  const callback = (useOnFileConverted as jest.Mock).mock.calls.slice(-1)[0][0];
  await act(async () => callback({ result_file_id: created.id }, new AbortController().signal));
  await screen.findByText('z.pdf');
  expect(getDirectoryContents).toHaveBeenLastCalledWith(
    'test-token',
    root.id,
    expect.objectContaining({ sort_by: 'name', order: 'asc' }),
    expect.any(AbortSignal),
  );
  expect(
    screen
      .getAllByRole('link')
      .filter((link) => link.textContent?.includes('.pdf'))
      .map((link) => link.textContent?.slice(0, 5)),
  ).toEqual(['a.pdf', 'z.pdf']);
});
test('undo uses the latest folder sorting and resets pagination', async () => {
  localStorage.setItem('directoryViewMode', 'list');
  root.permissions = {
    view: true,
    download: true,
    upload: true,
    create_folder: true,
    delete: true,
    rename: true,
    invite: true,
    change_role: true,
    remove_member: true,
    delete_directory: true,
    create_link: true,
  };
  const file = {
    id: 'delete-id',
    filename: 'report.pdf',
    extension: 'pdf',
    mime_type: 'application/pdf',
    size: 3,
    created_at: root.created_at,
    updated_at: root.updated_at,
  };
  (getDirectoryContents as jest.Mock).mockResolvedValue({
    id: root.id,
    name: root.name,
    subdirectories: [child],
    files: [file],
  });
  (softDeleteFile as jest.Mock).mockResolvedValue(undefined);
  (restoreFile as jest.Mock).mockResolvedValue(undefined);
  const refresh = jest.fn().mockResolvedValue(undefined);
  useAuthStore.setState({ refreshUser: refresh });
  render(<DirectoryPage />);
  await screen.findByText('report.pdf');
  fireEvent.click(screen.getAllByRole('button', { name: 'Открыть меню действий' })[1]);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Удалить' }));
  await waitFor(() =>
    expect(useToastStore.getState().toasts.some((toast) => toast.actionLabel === 'Отменить')).toBe(
      true,
    ),
  );
  const undo = useToastStore
    .getState()
    .toasts.find((toast) => toast.actionLabel === 'Отменить')?.onAction;
  fireEvent.click(screen.getByRole('button', { name: 'Объём: по умолчанию' }));
  await waitFor(() => expect(screen.queryByText('Сортируем…')).not.toBeInTheDocument());
  (getDirectoryContents as jest.Mock).mockClear();
  await act(async () => {
    await undo?.();
  });
  expect(restoreFile).toHaveBeenCalledWith('test-token', file.id);
  expect(getDirectoryContents).toHaveBeenCalledWith(
    'test-token',
    root.id,
    expect.objectContaining({ sort_by: 'size', order: 'asc' }),
    expect.any(AbortSignal),
  );
  expect((getDirectoryContents as jest.Mock).mock.calls[0][2]).not.toHaveProperty('files_cursor');
  root.permissions = undefined;
});

function dragPointer(target: EventTarget, type: string, x: number, y: number) {
  fireEvent(
    target,
    Object.assign(
      new MouseEvent(type, {
        bubbles: true,
        button: 0,
        clientX: x,
        clientY: y,
      }),
      { pointerType: 'mouse', pointerId: 1 },
    ),
  );
}

test.each(['grid', 'list'])(
  'dragging a selected file moves the complete mixed selection in %s view',
  async (mode) => {
    localStorage.setItem('directoryViewMode', mode);
    root.permissions = {
      view: true,
      download: true,
      upload: true,
      create_folder: true,
      delete: true,
      rename: true,
      invite: true,
      change_role: true,
      remove_member: true,
      delete_directory: true,
      create_link: true,
    };
    const file = {
      id: 'alpha',
      filename: 'alpha.txt',
      extension: 'txt',
      mime_type: 'text/plain',
      size: 5,
      directory_id: root.id,
      created_at: root.created_at,
      updated_at: root.updated_at,
    };
    const destination = { ...child, id: 'destination', name: 'Назначение' };
    (getDirectoryContents as jest.Mock).mockResolvedValue({
      ...root,
      subdirectories: [child, destination],
      files: [file],
    });
    render(<DirectoryPage />);
    const fileLink = await screen.findByRole('link', { name: /alpha.txt/ });
    fireEvent.click(screen.getByRole('link', { name: /Тестовая папка/ }), {
      detail: 1,
      ctrlKey: true,
    });
    fireEvent.click(fileLink, { detail: 1, ctrlKey: true });
    const original = document.elementFromPoint;
    document.elementFromPoint = jest
      .fn()
      .mockReturnValue(screen.getByRole('link', { name: /Назначение/ }));
    try {
      dragPointer(fileLink, 'pointerdown', 10, 10);
      dragPointer(window, 'pointermove', 100, 100);
      dragPointer(window, 'pointerup', 100, 100);
      await waitFor(() =>
        expect(moveFile).toHaveBeenCalledWith(
          'test-token',
          'alpha',
          'destination',
          expect.objectContaining({ renameOnConflict: true }),
        ),
      );
      expect(updateDirectory).toHaveBeenCalledWith('test-token', child.id, {
        parent_id: 'destination',
      });
      expect(moveFile).toHaveBeenCalledTimes(1);
      expect(updateDirectory).toHaveBeenCalledTimes(1);
    } finally {
      document.elementFromPoint = original;
    }
  },
);

test('dragging an unselected file preserves the other selection and moves only that file', async () => {
  root.permissions = {
    view: true,
    download: true,
    upload: true,
    create_folder: true,
    delete: true,
    rename: true,
    invite: true,
    change_role: true,
    remove_member: true,
    delete_directory: true,
    create_link: true,
  };
  localStorage.setItem('directoryViewMode', 'list');
  const file = {
    id: 'alpha',
    filename: 'alpha.txt',
    extension: 'txt',
    mime_type: 'text/plain',
    size: 5,
    directory_id: root.id,
    created_at: root.created_at,
    updated_at: root.updated_at,
  };
  (getDirectoryContents as jest.Mock).mockResolvedValue({
    ...root,
    subdirectories: [child],
    files: [
      file,
      { ...file, id: 'beta', filename: 'beta.txt' },
      { ...file, id: 'gamma', filename: 'gamma.txt' },
    ],
  });
  render(<DirectoryPage />);
  fireEvent.click(await screen.findByRole('link', { name: /alpha.txt/ }), {
    detail: 1,
    ctrlKey: true,
  });
  fireEvent.click(screen.getByRole('link', { name: /beta.txt/ }), { detail: 1, ctrlKey: true });
  const original = document.elementFromPoint;
  document.elementFromPoint = jest
    .fn()
    .mockReturnValue(screen.getByRole('link', { name: /Тестовая папка/ }));
  try {
    dragPointer(screen.getByRole('link', { name: /gamma.txt/ }), 'pointerdown', 10, 10);
    dragPointer(window, 'pointermove', 100, 100);
    dragPointer(window, 'pointerup', 100, 100);
    await waitFor(() => expect(moveFile).toHaveBeenCalledTimes(1));
    expect(moveFile).toHaveBeenCalledWith(
      'test-token',
      'gamma',
      child.id,
      expect.objectContaining({ renameOnConflict: true }),
    );
    expect(updateDirectory).not.toHaveBeenCalled();
  } finally {
    document.elementFromPoint = original;
  }
});

test.each(['grid', 'list'])(
  'live changes preserve selection and coalesce bursts in %s',
  async (mode) => {
    localStorage.setItem('directoryViewMode', mode);
    render(<DirectoryPage />);
    const link = await screen.findByRole('link', { name: /Тестовая папка/ });
    fireEvent.click(link, { detail: 1, ctrlKey: true });
    const request = getDirectoryContents as jest.Mock;
    request.mockClear();
    request.mockResolvedValue({
      ...root,
      subdirectories: [{ ...child, name: 'Новое имя' }],
      files: [],
    });
    for (let i = 0; i < 8; i++)
      fireEvent(window, new CustomEvent('directory-sync', { detail: 'personal' }));
    await screen.findByRole('link', { name: /Новое имя/ });
    expect(screen.getByText('Выбрано: 1')).toBeVisible();
    expect(request).toHaveBeenCalledTimes(1);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  },
);
test('revoked access removes visible contents and leaves the directory', async () => {
  render(<DirectoryPage />);
  await screen.findByText('Тестовая папка');
  (getDirectoryById as jest.Mock).mockRejectedValueOnce(new ApiError('Нет доступа', 403));
  fireEvent(window, new CustomEvent('directory-sync'));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/directories', { replace: true }));
  expect(screen.queryByText('Тестовая папка')).toBeNull();
});
