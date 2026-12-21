import { AdminPlans } from './AdminSubscriptions';
import { AdminFeedback } from './AdminFeedback';
import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MantineProvider } from '@mantine/core';
import { Account } from '../../api/admin';
import { apiRequest } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { AdminAccounts } from './AdminAccounts';
import { AdminFiles } from './AdminFiles';

jest.mock('../../api/client');

const request = apiRequest as jest.Mock;
const account: Account = {
  id: 'account-id',
  username: 'test-account',
  email: 'account@example.net',
  first_name: null,
  second_name: null,
  activated: true,
  role: 'common',
  storage_quota: '100',
  storage_used: '12',
  shared_dirs_quota: 5,
  shared_dirs_count: 0,
  share_links_quota: 100,
  share_links_count: 1,
  created_at: '2026-11-01T09:00:00Z',
  updated_at: '2026-11-01T09:00:00Z',
};

beforeAll(() => {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  request.mockReset();
  useAuthStore.setState({ accessToken: 'test-session' });
});

afterEach(() => {
  useAuthStore.setState({ accessToken: null });
});

function show(element: React.ReactNode) {
  return render(<MantineProvider env="test">{element}</MantineProvider>);
}

test('does not update an account until the administrator confirms the displayed change', async () => {
  request.mockResolvedValue({ items: [account], has_more: false });
  show(<AdminAccounts onBrowse={jest.fn()} />);
  userEvent.click(await screen.findByRole('button', { name: 'Карточка test-account' }));
  const email = screen.getByRole('textbox', { name: 'Email' });
  userEvent.clear(email);
  userEvent.type(email, 'new@example.net');
  userEvent.click(screen.getByRole('button', { name: 'Проверить изменения' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('account@example.net')).toBeInTheDocument();
  expect(within(dialog).getByText(/new@example.net/)).toBeInTheDocument();
  expect(request.mock.calls.some(([, options]) => options.method === 'PATCH')).toBe(false);

  userEvent.click(within(dialog).getByRole('button', { name: 'Назад' }));
  userEvent.click(screen.getByRole('button', { name: 'Проверить изменения' }));
  userEvent.click(screen.getByRole('button', { name: 'Подтвердить' }));
  expect(await screen.findByText('Изменения сохранены')).toBeInTheDocument();
  const [path, options] = request.mock.calls.find(([, options]) => options.method === 'PATCH')!;
  expect(path).toBe('/admin/users/account-id');
  expect(JSON.parse(options.body)).toMatchObject({
    before: { email: 'account@example.net' },
    after: { email: 'new@example.net' },
    confirmed: true,
  });
});

test('requires a reason and confirmation to delete the selected version of a file', async () => {
  const file = {
    id: 'file-id',
    kind: 'file',
    name: 'report.txt',
    owner_id: account.id,
    owner_username: account.username,
    size: '12',
    updated_at: '2026-11-01T09:00:00.123456Z',
  };
  request.mockImplementation((_path, options) => {
    if (options.method === 'DELETE') return Promise.resolve(null);
    return Promise.resolve({
      items: [file],
      path: [{ id: 'root-id', name: 'Хранилище' }],
      has_more: false,
    });
  });
  show(<AdminFiles account={account} onBack={jest.fn()} />);
  userEvent.click(await screen.findByRole('button', { name: 'Удалить report.txt' }));
  let dialog = screen.getByRole('dialog');
  expect(within(dialog).getByRole('button', { name: 'Удалить окончательно' })).toBeDisabled();
  userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
  expect(request.mock.calls.some(([, options]) => options.method === 'DELETE')).toBe(false);

  userEvent.click(screen.getByRole('button', { name: 'Удалить report.txt' }));
  dialog = screen.getByRole('dialog');
  userEvent.type(within(dialog).getByRole('textbox', { name: 'Причина удаления' }), 'Проверено');
  userEvent.click(within(dialog).getByRole('button', { name: 'Удалить окончательно' }));
  expect(await screen.findByText('Файл «report.txt» удалён')).toBeInTheDocument();
  const [path, options] = request.mock.calls.find(([, options]) => options.method === 'DELETE')!;
  expect(path).toBe('/admin/users/account-id/files/file-id');
  expect(JSON.parse(options.body)).toEqual({
    directory_id: 'root-id',
    updated_at: file.updated_at,
    reason: 'Проверено',
    confirmed: true,
  });
});

test('requests only the selected file when the administrator opens it', async () => {
  const file = {
    id: 'image-id',
    kind: 'file',
    name: 'report.png',
    owner_id: account.id,
    owner_username: account.username,
    size: '12',
    updated_at: account.updated_at,
  };
  const downloadURL = 'https://storage.example.net/signed-download';
  request.mockImplementation((path: string) => {
    if (path.includes('/files/')) {
      return Promise.resolve({
        url: downloadURL,
        filename: file.name,
        mime_type: 'image/png',
        size: '12',
      });
    }
    return Promise.resolve({
      items: [file],
      path: [{ id: 'root-id', name: 'Хранилище' }],
      has_more: false,
    });
  });
  show(<AdminFiles account={account} onBack={jest.fn()} />);
  const open = await screen.findByRole('button', { name: 'Открыть report.png' });
  expect(request).toHaveBeenCalledTimes(1);
  userEvent.click(open);
  const preview = await screen.findByRole('img', { name: 'report.png' });
  expect(preview).toHaveAttribute('src', downloadURL);
  expect(screen.getByRole('link', { name: 'Скачать файл' })).toHaveAttribute('href', downloadURL);
  expect(request).toHaveBeenCalledWith(
    '/admin/users/account-id/files/image-id/content?directory_id=root-id',
    expect.objectContaining({ token: 'test-session' }),
  );
});

test('shows owned files outside the root without a destructive action', async () => {
  request.mockResolvedValue({ items: [], path: [], has_more: false });
  show(<AdminFiles account={account} onBack={jest.fn()} />);
  await screen.findByText('Ничего не найдено');
  request.mockResolvedValue({
    items: [
      {
        id: 'one',
        name: 'other.txt',
        kind: 'file',
        location: 'Общая',
        directory_id: 'foreign',
        updated_at: account.updated_at,
        size: '10',
      },
    ],
    path: [],
    has_more: false,
  });
  userEvent.click(screen.getByText('Все файлы пользователя'));
  expect(await screen.findByText(/Общая/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Удалить other.txt' })).toBeNull();
  expect(request.mock.calls.at(-1)[0]).toContain('mode=owned');
});

test('opens a new ticket, inserts placeholders and closes without sending mail', async () => {
  const ticket = {
    id: 7,
    name: 'Анна',
    status: 'new',
    email: 'guest@example.net',
    subject: 'Поиск',
    message: 'Вопрос о поиске',
    category: 'question',
    created_at: account.created_at,
    replies: [],
    receipt_sent: true,
  };
  request.mockImplementation((_path, options) => {
    if (options.method === 'PATCH') {
      ticket.status = JSON.parse(options.body).status;
      return Promise.resolve(null);
    }
    return Promise.resolve({
      items: [ticket],
      templates: [{ id: 1, title: 'Приветствие', message: 'Здравствуйте, {name}! №{id}' }],
    });
  });
  show(<AdminFeedback refresh={jest.fn()} />);
  userEvent.click(await screen.findByText('Поиск'));
  const template = await screen.findByLabelText('Шаблон ответа');
  userEvent.selectOptions(template, '1');
  expect(screen.getByLabelText('Ответ')).toHaveValue('Здравствуйте, Анна! №7');
  expect(ticket.status).toBe('read');
  userEvent.click(screen.getByText('Закрыть без ответа'));
  await screen.findByText('Вопрос о поиске');
  expect(ticket.status).toBe('closed');
  expect(request.mock.calls.some(([, o]) => o.method === 'POST')).toBe(false);
});

test('updates signed Premium price in rubles', async () => {
  request.mockResolvedValue({
    monthly_price: -299,
    storage_gb: 100,
    shared_dirs_quota: 50,
    share_links_quota: 10000,
  });
  show(<AdminPlans />);
  const input = await screen.findByLabelText('Цена за месяц, ₽');
  userEvent.clear(input);
  userEvent.type(input, '0');
  userEvent.click(screen.getByRole('button', { name: 'Сохранить условия' }));
  expect(request).toHaveBeenCalledWith(
    '/admin/plans/premium',
    expect.objectContaining({ method: 'PATCH', body: '{"monthly_price":0}' }),
  );
  await screen.findByLabelText('Цена за месяц, ₽');
});

test('requires confirmation before changing limits for existing subscribers', async () => {
  request.mockResolvedValue({
    monthly_price: -299,
    storage_gb: 100,
    shared_dirs_quota: 50,
    share_links_quota: 10000,
  });
  show(<AdminPlans />);
  const input = await screen.findByLabelText('Хранилище, ГБ');
  userEvent.clear(input);
  userEvent.type(input, '4');
  expect(screen.getByRole('button', { name: 'Сохранить условия' })).toBeDisabled();
  userEvent.type(input, '0');
  userEvent.click(screen.getByText('Сохранить условия'));
  expect(request.mock.calls.some(([, o]) => o.method === 'PATCH')).toBe(false);
  userEvent.click(screen.getByText('Подтвердить снижение'));
  expect(request).toHaveBeenCalledWith(
    '/admin/plans/premium',
    expect.objectContaining({ method: 'PATCH', body: '{"storage_gb":40}' }),
  );
  await screen.findByText('Сохранить условия');
});
