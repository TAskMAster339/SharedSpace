import { useSessionPlayer } from '../store/sessionPlayer';
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NotificationBell } from './Notifications';
import { apiRequest } from '../api/client';
import { acceptInvitation } from '../api/sharing';

jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn() }), { virtual: true });
jest.mock('../api/client', () => ({ apiRequest: jest.fn() }));
jest.mock('../api/sharing', () => ({ acceptInvitation: jest.fn() }));
jest.mock('../store/authStore', () => ({ useAuthStore: () => 'token' }));

test('opening keeps invitations unread and accepts them through the sharing API', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const api = apiRequest as jest.Mock;
  const item = {
    id: 7,
    kind: 'invite',
    title: 'Приглашение',
    detail: 'Тестовая папка',
    invitation: 'inv',
    seen: false,
    created: new Date().toISOString(),
  };
  api.mockResolvedValue({ items: [item], unread: 1, next: 0 });
  render(<NotificationBell />);
  fireEvent.click(screen.getByRole('button', { name: /Уведомления/ }));
  await screen.findByText('Тестовая папка');
  expect(api).toHaveBeenCalledTimes(1);
  api.mockResolvedValue({
    items: [{ ...item, seen: true, invitation: undefined, detail: 'Вы приняли приглашение' }],
    unread: 0,
    next: 0,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Принять' }));
  expect(acceptInvitation).toHaveBeenCalledWith('token', 'inv');
  await screen.findByText('Вы приняли приглашение');
  expect(screen.queryByRole('button', { name: 'Принять' })).toBeNull();
});
test('mark all uses the latest displayed id', async () => {
  const api = apiRequest as jest.Mock;
  api.mockResolvedValue({
    items: [
      {
        id: 12,
        kind: 'login',
        title: 'Вход',
        detail: 'Успешно',
        seen: false,
        created: new Date().toISOString(),
      },
    ],
    unread: 1,
    next: 0,
  });
  render(<NotificationBell />);
  fireEvent.click(screen.getByRole('button', { name: /Уведомления/ }));
  await screen.findByText('Успешно');
  fireEvent.click(screen.getByRole('button', { name: 'Прочитать все' }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith('/notifications/read', {
      method: 'POST',
      token: 'token',
      body: '{"through":12}',
    }),
  );
});

test('only the confirmed active room replaces join, including after a toast action', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const items = ['a', 'b'].map((room, i) => ({
    id: i + 1,
    kind: 'session',
    path: '/directories/d?session=' + room,
    title: 'Сеанс ' + room,
    detail: room,
    seen: true,
    created: new Date().toISOString(),
  }));
  (apiRequest as jest.Mock).mockResolvedValue({ items, unread: 0, next: 0 });
  render(<NotificationBell />);
  fireEvent.click(screen.getByRole('button', { name: /Уведомления/ }));
  expect(await screen.findAllByText('Присоединиться')).toHaveLength(2);
  act(() => {
    useSessionPlayer.setState({ joinedRoom: 'a' });
  });
  expect(within(screen.getAllByRole('article')[0]).getByText('Вы в сеансе')).toBeTruthy();
  expect(within(screen.getAllByRole('article')[1]).getByText('Присоединиться')).toBeTruthy();
  act(() => {
    useSessionPlayer.setState({ joinedRoom: undefined });
  });
  expect(screen.getAllByText('Присоединиться')).toHaveLength(2);
});
test('expired sessions collapse without marking anything read or hiding active invitations', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const items = ['', '', '/directories/d?session=active'].map((path, i) => ({
    id: i + 1,
    kind: 'session',
    path,
    title: 'Сеанс ' + i,
    detail: 'История',
    seen: false,
    created: new Date().toISOString(),
  }));
  const api = apiRequest as jest.Mock;
  api.mockClear().mockResolvedValue({ items, unread: 3, next: 0 });
  render(<NotificationBell />);
  fireEvent.click(screen.getByRole('button', { name: /Уведомления/ }));
  fireEvent.click(await screen.findByText('Завершённые и недоступные сеансы'));
  expect(screen.getByText('Присоединиться')).toBeTruthy();
  expect(screen.getAllByText('История')).toHaveLength(3);
  expect(api).toHaveBeenCalledTimes(1);
});

test.each([
  ['transfer_in', 'Принять', 'accept'],
  ['transfer_in', 'Отказаться', 'decline'],
  ['transfer_out', 'Отменить передачу', 'cancel'],
])('решение по передаче %s %s', async (kind, label, action) => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const api = apiRequest as jest.Mock;
  api.mockClear();
  api.mockResolvedValue({
    items: [
      {
        id: 21,
        kind,
        title: 'Передача',
        detail: 'Архив',
        seen: false,
        created: new Date().toISOString(),
        transfer: { id: 'transfer', count: 3, size: 1024, expires: new Date().toISOString() },
      },
    ],
    unread: 1,
    next: 0,
  });
  render(<NotificationBell />);
  fireEvent.click(screen.getByRole('button', { name: /Уведомления/ }));
  fireEvent.click(await screen.findByRole('button', { name: label }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith('/ownership-transfers', {
      method: 'POST',
      token: 'token',
      body: JSON.stringify({ action, id: 'transfer' }),
    }),
  );
});
