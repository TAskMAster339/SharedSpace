import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NotificationSettings } from './NotificationSettings';
import { apiRequest } from '../api/client';
jest.mock('../store/authStore', () => ({ useAuthStore: () => 'token' }));
jest.mock('../api/client', () => ({ apiRequest: jest.fn() }));
test('failed save restores the previous preference without changing email', async () => {
  const api = apiRequest as jest.Mock;
  api.mockResolvedValue({ app: { invite: true }, email: { invite: true }, toasts: true });
  render(<NotificationSettings />);
  const input = (await screen.findByLabelText('Приглашения в папки, на сайте')) as HTMLInputElement;
  api.mockRejectedValueOnce(new Error());
  fireEvent.click(input);
  expect(JSON.parse(api.mock.calls[1][1].body)).toEqual({
    app: { invite: false },
    email: { invite: true },
    toasts: true,
  });
  await waitFor(() => expect(input.checked).toBe(true));
});
