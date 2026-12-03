import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

test('background menu switches public folder views and keeps sortable list headings', async () => {
  render(<SharedDirectoryPage />);
  await screen.findByText('report.txt');
  const heading = screen.getByRole('heading', { name: 'Публичная папка' });
  fireEvent.contextMenu(heading, { clientX: 20, clientY: 100 });
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Список', exact: true }));
  expect(localStorage.getItem('sharedDirViewMode')).toBe('list');
  const column = screen.getByRole('button', { name: 'Имя: по умолчанию' });
  fireEvent.click(column);
  await waitFor(() =>
    expect(resolveDirectoryShareLink).toHaveBeenLastCalledWith(
      'public-token',
      expect.objectContaining({ sortBy: 'name', order: 'asc' }),
      null,
      expect.anything(),
      expect.any(AbortSignal),
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Имя: по возрастанию' }));
  await waitFor(() =>
    expect(resolveDirectoryShareLink).toHaveBeenLastCalledWith(
      'public-token',
      expect.objectContaining({ sortBy: 'name', order: 'desc' }),
      null,
      expect.anything(),
      expect.any(AbortSignal),
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Имя: по убыванию' }));
  await waitFor(() =>
    expect(resolveDirectoryShareLink).toHaveBeenLastCalledWith(
      'public-token',
      expect.not.objectContaining({ sortBy: expect.anything() }),
      null,
      expect.anything(),
      expect.any(AbortSignal),
    ),
  );
  fireEvent.contextMenu(heading, { clientX: 20, clientY: 100 });
  expect(screen.getByRole('menuitemradio', { name: 'Список', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Сетка', exact: true }));
  expect(localStorage.getItem('sharedDirViewMode')).toBe('grid');
  expect(screen.queryByRole('button', { name: 'Имя: по умолчанию' })).not.toBeInTheDocument();
});

test.each(['audio', 'image'])(
  'background menu preserves the dedicated %s presentation',
  async (purpose) => {
    (resolveDirectoryShareLink as jest.Mock).mockResolvedValue({ ...fixture, purpose });
    render(<SharedDirectoryPage />);
    const heading = await screen.findByRole('heading', { name: 'Публичная папка' });
    expect(screen.queryByRole('region', { name: 'Содержимое папки' })).not.toBeInTheDocument();
    fireEvent.contextMenu(heading, { clientX: 20, clientY: 100 });
    expect(
      screen.queryByRole('menuitemradio', { name: 'Список', exact: true }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('menuitemradio', { name: 'Сетка', exact: true }),
    ).not.toBeInTheDocument();
  },
);

test('public selection, save, sorting and view controls share one toolbar', async () => {
  useAuthStore.setState({ accessToken: 'test-token' });
  render(<SharedDirectoryPage />);
  await screen.findByText('report.txt');
  const controls = screen.getByRole('group', { name: 'Управление содержимым папки' });
  const selectAll = within(controls).getByRole('button', { name: 'Выбрать всё' });
  expect(within(controls).getByRole('button', { name: 'Сохранить к себе' })).toBeVisible();
  const views = within(controls).getByRole('group', { name: 'Сортировка и вид' });
  expect(within(views).getByRole('button', { name: 'Сортировка: по умолчанию' })).toBeVisible();
  expect(within(views).getByRole('button', { name: 'Список', exact: true })).toBeVisible();
  expect(screen.getAllByRole('button', { name: 'Выбрать всё' })).toHaveLength(1);
  fireEvent.click(selectAll);
  expect(screen.getByRole('toolbar', { name: 'Выделенные элементы' })).toHaveTextContent(
    'Выбрано: 1',
  );
  expect(within(controls).queryByRole('button', { name: 'Выбрать всё' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Снять выделение' }));
  expect(within(controls).getByRole('button', { name: 'Выбрать всё' })).toBeVisible();
});

const subdirectory = {
  id: 'child',
  name: 'z-папка',
  size_bytes: 10,
  created_at: '2026-01-01',
  updated_at: '2026-01-02',
};

test('public list has one sorting header, folders first and selection across item types', async () => {
  localStorage.setItem('sharedDirViewMode', 'list');
  (resolveDirectoryShareLink as jest.Mock).mockResolvedValue({
    ...fixture,
    subdirectories: [subdirectory],
  });
  render(<SharedDirectoryPage />);
  const contents = await screen.findByRole('region', { name: 'Содержимое папки' });
  expect(within(contents).getAllByRole('button', { name: 'Имя: по умолчанию' })).toHaveLength(1);
  expect(screen.queryByRole('heading', { name: 'Папки', exact: true })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Файлы', exact: true })).not.toBeInTheDocument();
  const links = within(contents).getAllByRole('link');
  expect(links).toHaveLength(2);
  expect(links[0]).toHaveTextContent('z-папка');
  expect(links[1]).toHaveTextContent('report.txt');
  fireEvent.click(links[0], { detail: 1, ctrlKey: true });
  fireEvent.click(links[1], { detail: 1, ctrlKey: true });
  expect(screen.getByRole('toolbar', { name: 'Выделенные элементы' })).toHaveTextContent(
    'Выбрано: 2',
  );
  fireEvent.click(within(contents).getByRole('button', { name: 'Объём: по умолчанию' }));
  await waitFor(() =>
    expect(resolveDirectoryShareLink).toHaveBeenLastCalledWith(
      'public-token',
      expect.objectContaining({ sortBy: 'size', order: 'asc' }),
      null,
      expect.anything(),
      expect.any(AbortSignal),
    ),
  );
  expect(screen.getAllByRole('button', { name: 'Объём: по возрастанию' })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Снять выделение' }));
  fireEvent.click(screen.getByRole('button', { name: 'Сетка', exact: true }));
  expect(screen.queryByRole('region', { name: 'Содержимое папки' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Папки', exact: true })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Файлы', exact: true })).toBeVisible();
});

test('public table keeps independent sorted pagination for folders and files', async () => {
  localStorage.setItem('sharedDirViewMode', 'list');
  useDirectoryStore
    .getState()
    .setDirectorySort('share:public-token:root', { field: 'name', order: 'asc' });
  (resolveDirectoryShareLink as jest.Mock).mockImplementation(async (_token, params) => {
    if (params.dirsCursor)
      return {
        ...fixture,
        files: [],
        subdirectories: [{ ...subdirectory, id: 'child-two', name: 'zz-папка' }],
      };
    if (params.filesCursor)
      return {
        ...fixture,
        subdirectories: [],
        files: [{ ...fixture.files[0], id: 'two', filename: 'second.txt' }],
      };
    return {
      ...fixture,
      subdirectories: [subdirectory],
      next_dirs_cursor: 'dirs-page-two',
      next_files_cursor: 'files-page-two',
    };
  });
  render(<SharedDirectoryPage />);
  const contents = await screen.findByRole('region', { name: 'Содержимое папки' });
  fireEvent.scroll(window);
  await within(contents).findByText('zz-папка');
  await within(contents).findByText('second.txt');
  expect(resolveDirectoryShareLink).toHaveBeenCalledWith(
    'public-token',
    expect.objectContaining({ dirsCursor: 'dirs-page-two', sortBy: 'name', order: 'asc' }),
    null,
    expect.anything(),
    expect.any(AbortSignal),
  );
  expect(resolveDirectoryShareLink).toHaveBeenCalledWith(
    'public-token',
    expect.objectContaining({ filesCursor: 'files-page-two', sortBy: 'name', order: 'asc' }),
    null,
    expect.anything(),
    expect.any(AbortSignal),
  );
  const links = within(contents).getAllByRole('link');
  expect(links).toHaveLength(4);
  expect(links[0]).toHaveTextContent('z-папка');
  expect(links[1]).toHaveTextContent('zz-папка');
  expect(links[2]).toHaveTextContent('report.txt');
  expect(links[3]).toHaveTextContent('second.txt');
  expect(within(contents).getAllByRole('button', { name: 'Имя: по возрастанию' })).toHaveLength(1);
});

test('empty public folder has no redundant table header', async () => {
  localStorage.setItem('sharedDirViewMode', 'list');
  (resolveDirectoryShareLink as jest.Mock).mockResolvedValue({ ...fixture, files: [] });
  render(<SharedDirectoryPage />);
  expect(await screen.findByText('Директория пуста')).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Содержимое папки' })).not.toBeInTheDocument();
});
