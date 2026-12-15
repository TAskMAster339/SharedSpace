import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Invitations from './Invitations';
import { getMyInvitations, acceptInvitation, declineInvitation, Invitation } from '../api/sharing';
jest.mock('../store/authStore', () => ({ useAuthStore: () => 'token' }));
jest.mock('../api/sharing');
const invite = {
  id: 'a',
  status: 'pending',
  directory_name: 'Видео',
  invited_by_username: 'user',
} as Invitation;
test('accept refreshes directories, decline removes the final invitation', async () => {
  (getMyInvitations as jest.Mock).mockResolvedValue({ items: [invite, { ...invite, id: 'b' }] });
  const accepted = jest.fn();
  render(<Invitations onAccepted={accepted} />);
  fireEvent.click((await screen.findAllByText('Принять'))[0]);
  await waitFor(() => expect(accepted).toHaveBeenCalledTimes(1));
  expect(acceptInvitation).toHaveBeenCalledWith('token', 'a');
  fireEvent.click(screen.getByText('Отклонить'));
  await waitFor(() => expect(screen.queryByText('Приглашения')).toBeNull());
  expect(declineInvitation).toHaveBeenCalledWith('token', 'b');
});
test('keeps the invitation after a failed request', async () => {
  (getMyInvitations as jest.Mock).mockResolvedValue({ items: [invite] });
  (acceptInvitation as jest.Mock).mockRejectedValueOnce(new Error());
  const accepted = jest.fn();
  render(<Invitations onAccepted={accepted} />);
  fireEvent.click(await screen.findByText('Принять'));
  expect((await screen.findByRole('alert')).textContent).toContain('Не удалось');
  expect(screen.getByText('Принять')).toBeTruthy();
  expect(accepted).not.toHaveBeenCalled();
});
