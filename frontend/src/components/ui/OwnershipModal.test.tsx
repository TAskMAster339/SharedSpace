/// <reference types="jest" />
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { searchUsers } from '../../api/users';
import { changeOwnership } from '../../api/ownership';
import { OwnershipModal } from './OwnershipModal';
jest.mock('../../api/users', () => ({ searchUsers: jest.fn() }));
jest.mock('../../api/ownership', () => ({ changeOwnership: jest.fn() }));
test('requires a selected recipient and clears a rejected password', async () => {
  HTMLDialogElement.prototype.showModal = jest.fn();
  (searchUsers as jest.Mock).mockResolvedValue({ users: [{ id: 'bob', username: 'Bob' }] });
  (changeOwnership as jest.Mock)
    .mockRejectedValueOnce(new Error('Неверный пароль'))
    .mockResolvedValueOnce(undefined);
  const close = jest.fn();
  render(
    <OwnershipModal
      target={{ kind: 'directory', id: 'folder', name: 'Архив' }}
      token="token"
      onClose={close}
    />,
  );
  fireEvent.change(screen.getByLabelText('Новый владелец'), { target: { value: 'Bo' } });
  fireEvent.click(await screen.findByText('@Bob'));
  const password = screen.getByLabelText('Ваш пароль') as HTMLInputElement;
  const send = screen.getByText('Предложить передачу');
  fireEvent.change(password, { target: { value: 'wrong' } });
  fireEvent.click(send);
  await screen.findByText('Неверный пароль');
  expect(password.value).toBe('');
  expect(close).not.toHaveBeenCalled();
  fireEvent.change(password, { target: { value: 'valid' } });
  fireEvent.click(send);
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(changeOwnership).toHaveBeenLastCalledWith('token', {
    kind: 'directory',
    action: 'create',
    id: 'folder',
    recipient: 'bob',
    password: 'valid',
  });
});
