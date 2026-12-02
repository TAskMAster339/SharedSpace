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
test('keyboard selects a result and Enter without selection opens the results page', async () => {
  render(<UserSearch />);
  const input = screen.getByRole('combobox');
  fireEvent.change(input, { target: { value: 'report' } });
  await screen.findByRole('option');
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(mockNavigate).toHaveBeenCalledWith('/files/file-id');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '*.gif' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(mockNavigate).toHaveBeenLastCalledWith('/search?q=*.gif');
});
test('a found user can still be invited to a shared directory', async () => {
  request.mockResolvedValue(
    searchResponse({ users: { items: [{ ...searchItem('user', 'alex'), username: 'alex' }] } }),
  );
  (getUserSharedDirectories as jest.Mock).mockResolvedValue([{ id: 'share-id', name: 'Команда' }]);
  (inviteToDirectory as jest.Mock).mockResolvedValue(undefined);
  render(<UserSearch />);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '/u alex' } });
  fireEvent.click(await screen.findByRole('option'));
  fireEvent.click(await screen.findByRole('button', { name: 'Команда' }));
  fireEvent.click(screen.getByRole('button', { name: 'Отправить приглашение' }));
  await waitFor(() => expect(inviteToDirectory).toHaveBeenCalledWith('token', 'share-id', 'alex'));
  expect(await screen.findByText('Приглашение отправлено')).toBeVisible();
});
