import { getFileMetadata } from '../api/files';
import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DashboardHome } from './DashboardHome';
import { overview, recentlyOpened, discover } from '../api/dashboard';
import { getStorageUsage } from '../api/users';
import { apiRequest } from '../api/client';
import { useUploadStore } from '../store/uploadStore';
jest.mock('../api/files', () => ({ getFileMetadata: jest.fn().mockResolvedValue({}) }));

jest.mock(
  'react-router-dom',
  () => ({
    Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
      <a href={to}>{children}</a>
    ),
  }),
  { virtual: true },
);
jest.mock('../api/dashboard', () => ({
  overview: jest.fn(),
  recentlyOpened: jest.fn(),
  discover: jest.fn(),
}));
jest.mock('../api/users', () => ({ getStorageUsage: jest.fn() }));
jest.mock('../api/client', () => ({ apiRequest: jest.fn(), setAuthHandlers: jest.fn() }));
jest.mock('./Invitations', () => () => null);
jest.mock('./Together', () => ({ invitePath: jest.fn() }));
jest.mock('./ui/FilePreview', () => ({
  FilePreview: ({ fileId, fill }: { fileId: string; fill: boolean }) =>
    fill ? <span data-testid={'preview-' + fileId} /> : null,
}));
jest.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u', username: 'Алиса' } }),
}));
const base = { hasFiles: false, activity: [], sessions: [], videos: [] };
beforeEach(() => {
  (getFileMetadata as jest.Mock).mockResolvedValue({});
  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  });
  (apiRequest as jest.Mock).mockResolvedValue({ items: [] });
  (recentlyOpened as jest.Mock).mockResolvedValue([]);
  (overview as jest.Mock).mockResolvedValue(base);
  (discover as jest.Mock).mockResolvedValue(null);
  (getStorageUsage as jest.Mock).mockResolvedValue({
    folders: [],
    used_bytes: 0,
    quota_bytes: 0,
    trash_bytes: 0,
  });
  useUploadStore.getState().reset();
});
function show() {
  render(<DashboardHome token="t" root="root" revision={0} refresh={jest.fn()} />);
}
test('first upload uses personal root from dashboard without routing', async () => {
  show();
  await screen.findByText('Начните с первого файла');
  expect(screen.queryByText('Случайный файл')).toBeNull();
  const input = screen.getByLabelText('Выбрать файлы');
  const click = jest.spyOn(input, 'click');
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить первый файл' }));
  expect(click).toHaveBeenCalled();
  fireEvent.change(input, { target: { files: [new File(['test'], 'hello.txt')] } });
  const { tasks, order } = useUploadStore.getState();
  expect(tasks[order[0]].targetDirId).toBe('root');
});
test('failed storage does not hide active sessions or continuation', async () => {
  (getStorageUsage as jest.Mock).mockRejectedValue(new Error());
  (overview as jest.Mock).mockResolvedValue({
    ...base,
    hasFiles: true,
    videos: [{ id: 'v', name: 'Film', position: 42 }],
    sessions: [{ room: 'r', name: 'Music', count: 2 }],
  });
  show();
  expect(await screen.findByText(/Не удалось получить статистику/)).toBeVisible();
  expect(screen.getByText('Продолжить с 0:42')).toBeVisible();
  expect(screen.getByText('Присоединиться')).toBeVisible();
});
test('roulette keeps the result private until opened and excludes it on the next spin', async () => {
  (overview as jest.Mock).mockResolvedValue({ ...base, hasFiles: true });
  (discover as jest.Mock)
    .mockResolvedValueOnce({
      id: 'a',
      mime: 'audio/mpeg',
      name: 'Track.mp3',
      directory: 'root',
      size: 10,
    })
    .mockResolvedValueOnce(null);
  show();
  expect(await screen.findByText('Открыть', {}, { timeout: 2000 })).toHaveAttribute(
    'href',
    '/files/a',
  );
  expect(discover).toHaveBeenLastCalledWith('t', '', '', expect.any(AbortSignal));
  fireEvent.change(screen.getByLabelText('Тип случайного файла'), { target: { value: 'audio' } });
  expect(discover).toHaveBeenLastCalledWith('t', 'audio', 'a', expect.any(AbortSignal));
  await screen.findByText('Нет файлов этого типа', {}, { timeout: 2000 });
});

test('shared activity keeps an established account out of onboarding', async () => {
  (overview as jest.Mock).mockResolvedValue({
    ...base,
    hasFolder: true,
    sessions: [{ room: 'r', name: 'Доска', count: 1 }],
  });
  (getStorageUsage as jest.Mock).mockResolvedValue({
    folders: [{ id: 'one', name: 'Видео', size_bytes: 1 }],
    used_bytes: 1,
    quota_bytes: 2000,
    trash_bytes: 0,
    shared_files_bytes: 1,
  });
  show();
  expect(await screen.findByText('Сейчас вместе')).toBeVisible();
  expect(screen.queryByText('Начните с первого файла')).toBeNull();
  expect(screen.getByText('<1%')).toBeVisible();
  expect(screen.getByRole('link', { name: /Видео/ })).toHaveAttribute('href', '/directories/one');
});

test('shared-only accounts can spin and only actual opens appear in recents', async () => {
  (overview as jest.Mock).mockResolvedValue({
    ...base,
    activity: [{ id: 'one', name: 'uploaded.mp3', created: '2026-01-01' }],
  });
  (recentlyOpened as jest.Mock).mockResolvedValue([
    { id: 'two', filename: 'opened.pdf', mime_type: 'application/pdf', extension: 'pdf', size: 10 },
  ]);
  show();
  expect(await screen.findByText('Случайный файл')).toBeVisible();
  expect(screen.getByRole('list')).toHaveTextContent('opened.pdf');
  expect(screen.getByRole('list')).not.toHaveTextContent('uploaded.mp3');
});

test('roulette retries a failed automatic selection and excludes the last winner', async () => {
  (overview as jest.Mock).mockResolvedValue({ ...base, hasFiles: true });
  (discover as jest.Mock)
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ id: 'b', name: 'pic.png', mime: 'image/png', size: 1 })
    .mockResolvedValueOnce(null);
  show();
  fireEvent.click(await screen.findByText('Повторить'));
  expect(await screen.findByText('Открыть')).toHaveAttribute('href', '/files/b');
  const card = screen.getByRole('link', { name: /^1.0 Б pic[.]png/ });
  expect(within(card).getByTestId('preview-b')).toBeVisible();
  expect(card).toHaveAttribute('href', '/files/b');
  expect(card).toHaveTextContent('pic.png');
  expect(card).toHaveTextContent('1.0 Б');
  fireEvent.click(screen.getByText('Ещё раз'));
  expect(discover).toHaveBeenLastCalledWith('t', '', 'b', expect.any(AbortSignal));
  await screen.findByText('Нет файлов этого типа');
  expect(screen.queryByTestId('preview-b')).toBeNull();
});

test('dashboard shows memories and pins, saves visibility and moves between columns', async () => {
  (overview as jest.Mock).mockResolvedValue({
    ...base,
    hasFiles: true,
    pins: [{ id: 'p', name: 'Проект', shared: true }],
    memories: [
      { id: 'photo', mime: 'image/png', name: 'Озеро.png', created: '2022-01-03T10:00:00Z' },
    ],
  });
  show();
  expect(await screen.findByText('Озеро.png')).toBeVisible();
  expect(screen.getByText('2022')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Проект' })).toHaveAttribute('href', '/directories/p');
  fireEvent.click(screen.getByLabelText('Настроить дашборд'));
  expect(
    screen.getAllByTitle('Перетащить: Музыка').some((handle) => handle.textContent === 'Музыка'),
  ).toBe(true);
  fireEvent.click(screen.getByLabelText('Музыка влево'));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Случайный файл' }));
  fireEvent.click(screen.getByText('Сохранить'));
  await waitFor(() => expect(screen.queryByText('Сохранить')).toBeNull());
  const call = (apiRequest as jest.Mock).mock.calls.find(([path]) => path === '/dashboard/layout');
  expect(JSON.parse(call[1].body)).toMatchObject({
    left: expect.arrayContaining(['music']),
    hidden: ['roulette'],
  });
  expect(screen.queryByText('Случайный файл')).toBeNull();
});

test('many pins expand, collapse and preview can be cancelled', async () => {
  (overview as jest.Mock).mockResolvedValue({
    ...base,
    hasFiles: true,
    pins: Array.from({ length: 100 }, (_, i) => ({ id: String(i), name: 'Папка ' + i })),
  });
  show();
  fireEvent.click(await screen.findByText('Показать все (100)'));
  expect(screen.getByText('Папка 99')).toBeVisible();
  fireEvent.click(screen.getByText('Свернуть'));
  expect(screen.queryByText('Папка 99')).toBeNull();
  fireEvent.click(screen.getByLabelText('Настроить дашборд'));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Закреплённые папки' }));
  expect(screen.queryByText('Папка 0')).toBeNull();
  fireEvent.click(screen.getByText('Отмена'));
  expect(screen.getByText('Папка 0')).toBeVisible();
});

test('onboarding starts compact and expands to show actions', async () => {
  (overview as jest.Mock).mockResolvedValue({ ...base, hasFiles: true });
  show();
  const summary = await screen.findByText('Начало работы');
  expect(screen.getByText('Создать общую папку')).not.toBeVisible();
  fireEvent.click(summary);
  expect(screen.getByText('Создать общую папку')).toBeVisible();
  expect(screen.getByText('2 из 4')).toBeVisible();
});

test('returning restores the winner and filter, revoked access replaces it', async () => {
  (overview as jest.Mock).mockResolvedValue({ ...base, hasFiles: true });
  (discover as jest.Mock)
    .mockReset()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({
      id: 'winner',
      directory: 'root',
      name: 'test.pdf',
      mime: 'application/pdf',
      size: 10,
    })
    .mockResolvedValue(null);
  (getFileMetadata as jest.Mock)
    .mockResolvedValueOnce({
      filename: 'test.pdf',
      directory_id: 'root',
      mime_type: 'application/pdf',
      size: 10,
    })
    .mockRejectedValueOnce({ status: 403 });
  const dashboard = <DashboardHome token="t" root="root" revision={0} refresh={jest.fn()} />;
  const { unmount: leave } = render(dashboard);
  await screen.findByText('Нет файлов этого типа');
  fireEvent.change(screen.getByLabelText('Тип случайного файла'), {
    target: { value: 'document' },
  });
  await screen.findByText('Открыть');
  leave();
  const { unmount: leaveAgain } = render(dashboard);
  expect(await screen.findByText('Открыть')).toHaveAttribute('href', '/files/winner');
  expect(screen.getByLabelText('Тип случайного файла')).toHaveValue('document');
  expect(discover).toHaveBeenCalledTimes(2);
  leaveAgain();
  render(dashboard);
  await screen.findByText('Нет файлов этого типа');
  expect(discover).toHaveBeenCalledTimes(3);
  expect(screen.queryByText('test.pdf')).toBeNull();
});
