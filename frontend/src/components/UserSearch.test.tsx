/// <reference types="jest" />
import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { globalSearch } from '../api/search';
import { getUserSharedDirectories, inviteToDirectory } from '../api/sharing';
import { UserSearch } from './UserSearch';
import { searchItem, searchResponse } from '../testUtils/searchFixtures';
const mockNavigate = jest.fn();
jest.mock(
  'react-router-dom',
  () => ({ useNavigate: () => mockNavigate, useLocation: () => ({ pathname: '/', search: '' }) }),
  { virtual: true },
);
jest.mock('../api/search', () => ({
  ...jest.requireActual('../api/search'),
  globalSearch: jest.fn(),
}));
jest.mock('../api/sharing', () => ({
  getUserSharedDirectories: jest.fn(),
  inviteToDirectory: jest.fn(),
}));
jest.mock('../store/authStore', () => ({
  useAuthStore: (selector: (state: { accessToken: string }) => unknown) =>
    selector({ accessToken: 'token' }),
}));
const request = globalSearch as jest.MockedFunction<typeof globalSearch>;
beforeEach(() => {
  jest.clearAllMocks();
  request.mockResolvedValue(
    searchResponse({ files: { items: [searchItem('file-id', 'report.gif')] } }),
  );
});
test('category buttons insert prefixes without losing the name', () => {
  render(<UserSearch />);
  const input = screen.getByRole('combobox');
  fireEvent.change(input, { target: { value: 'report' } });
  fireEvent.click(screen.getByRole('button', { name: 'Файлы', exact: true }));
  expect(input).toHaveValue('/f report');
  fireEvent.click(screen.getByRole('button', { name: 'Все', exact: true }));
  expect(input).toHaveValue('report');
});
test('Enter opens the first result and modified Enter opens all results', async () => {
  render(<UserSearch />);
  const input = screen.getByRole('combobox');
  fireEvent.change(input, { target: { value: 'report' } });
  await screen.findByRole('option');
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(mockNavigate).toHaveBeenCalledWith('/files/file-id');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '*.gif' } });
  fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
  expect(mockNavigate).toHaveBeenLastCalledWith('/search?q=*.gif');
});
test('a found user can still be invited to a shared directory', async () => {
  request.mockResolvedValue(
    searchResponse({ users: { items: [{ ...searchItem('user', 'alex'), username: 'alex' }] } }),
  );
  (getUserSharedDirectories as jest.Mock).mockResolvedValue([{ id: 'share-id', name: 'Команда' }]);
  (inviteToDirectory as jest.Mock).mockResolvedValue(undefined);
  const dismiss = jest.fn();
  render(<UserSearch mode="mobile" onDismiss={dismiss} />);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '/u alex' } });
  fireEvent.click(await screen.findByRole('option'));
  const directory = await screen.findByRole('button', { name: 'Команда' });
  fireEvent.pointerDown(directory, { pointerType: 'touch' });
  fireEvent.click(directory);
  fireEvent.click(screen.getByRole('button', { name: 'Отправить приглашение' }));
  await waitFor(() => expect(inviteToDirectory).toHaveBeenCalledWith('token', 'share-id', 'alex'));
  expect(await screen.findByText('Приглашение отправлено')).toBeVisible();
  expect(dismiss).not.toHaveBeenCalled();
});

test('magnifier focuses search, clear removes the query, and focus request opens it', () => {
  render(<UserSearch />);
  const input = screen.getByRole('combobox');
  fireEvent.click(screen.getByRole('button', { name: 'Открыть поиск' }));
  expect(input).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Папки', exact: true })).toBeVisible();
  fireEvent.change(input, { target: { value: 'report' } });
  fireEvent.click(screen.getByRole('button', { name: 'Очистить поиск' }));
  expect(input).toHaveValue('');
  fireEvent.keyDown(input, { key: 'Escape' });
  fireEvent(window, new CustomEvent('sharedspace:focus-search', { detail: 'desktop' }));
  expect(input).toHaveFocus();
  expect(input).toHaveAttribute('aria-expanded', 'true');
});
test.each([' ', '\t', '\u00a0'])('category parsing agrees for separator %p', (separator) => {
  render(<UserSearch />);
  const input = screen.getByRole('combobox');
  fireEvent.change(input, { target: { value: '/f' + separator + 'report' } });
  expect(screen.getByRole('button', { name: 'Файлы', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Папки', exact: true }));
  expect(input).toHaveValue('/d report');
});

test('people keep server relevance order and show the invite action at the right of each row', async () => {
  request.mockResolvedValue(
    searchResponse({
      users: {
        items: [
          { ...searchItem('best', 'Vafeaw'), username: 'Vafeaw' },
          { ...searchItem('email-match', 'Меркулова'), username: 'rrinna' },
        ],
      },
    }),
  );
  render(<UserSearch />);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '/u va' } });
  const options = await screen.findAllByRole('option');
  expect(options[0]).toHaveTextContent('Vafeaw');
  expect(options[0]).toHaveAttribute('aria-selected', 'true');
  expect(options[1]).toHaveTextContent('rrinna');
  expect(options[0]).toHaveTextContent('Пригласить');
});

test.each(['pointerDown', 'click'] as const)(
  'outside %s closes search even when bubbling is stopped',
  (eventName) => {
    const outsideClick = jest.fn();
    render(
      <>
        <UserSearch />
        <button
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            outsideClick();
          }}
        >
          Вне поиска
        </button>
      </>,
    );
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'report' } });
    expect(input).toHaveAttribute('aria-expanded', 'true');
    fireEvent[eventName](screen.getByRole('button', { name: 'Вне поиска' }), {
      pointerType: 'touch',
    });
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).toHaveValue('report');
    expect(outsideClick).toHaveBeenCalledTimes(eventName === 'click' ? 1 : 0);
  },
);

test('Escape from a category closes the panel and notifies the mobile shell', () => {
  const dismiss = jest.fn();
  render(<UserSearch onDismiss={dismiss} />);
  const input = screen.getByRole('combobox');
  fireEvent.change(input, { target: { value: 'report' } });
  fireEvent.keyDown(screen.getByRole('button', { name: 'Папки', exact: true }), { key: 'Escape' });
  expect(input).toHaveAttribute('aria-expanded', 'false');
  expect(input).toHaveValue('report');
  expect(dismiss).toHaveBeenCalledTimes(1);
});

test('mobile full results dismisses the shell and keyboard before navigation', () => {
  const dismiss = jest.fn();
  render(<UserSearch mode="mobile" onDismiss={dismiss} />);
  const input = screen.getByRole('combobox');
  fireEvent.click(screen.getByRole('button', { name: 'Открыть поиск' }));
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: 'report' } });
  fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
  expect(input).not.toHaveFocus();
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledWith('/search?q=report');
});

test('opening a file on mobile dismisses search', async () => {
  const dismiss = jest.fn();
  render(<UserSearch mode="mobile" onDismiss={dismiss} />);
  const input = screen.getByRole('combobox');
  fireEvent.change(input, { target: { value: 'report' } });
  fireEvent.click(await screen.findByRole('option'));
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledWith('/files/file-id');
});

test('desktop search advertises its keyboard shortcut and preserves clear control', () => {
  render(<UserSearch />);
  const input = screen.getByRole('combobox');
  expect(input).toHaveAttribute('aria-keyshortcuts', 'Control+f Meta+f');
  expect(screen.getByText('Нажмите')).toBeInTheDocument();
  expect(screen.getByText('для поиска')).toBeInTheDocument();
  expect(input).toHaveAttribute('placeholder', '');
  expect(screen.getByText('Ctrl')).toBeInTheDocument();
  expect(screen.getByText('F')).toBeInTheDocument();
  fireEvent.change(input, { target: { value: 'report' } });
  expect(screen.queryByText('Ctrl')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Очистить поиск' })).toBeVisible();
});

test.each([
  { platform: 'Win32', modifier: 'Ctrl' },
  { platform: 'MacIntel', modifier: '⌘' },
])('search shows the correct keycaps on $platform', ({ platform, modifier }) => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'platform');
  Object.defineProperty(navigator, 'platform', { configurable: true, value: platform });
  try {
    render(<UserSearch />);
    expect(screen.getByText(modifier)).toBeInTheDocument();
    expect(screen.getByText('F')).toBeInTheDocument();
  } finally {
    if (original) Object.defineProperty(navigator, 'platform', original);
    else Reflect.deleteProperty(navigator, 'platform');
  }
});
