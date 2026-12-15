import React from 'react';
import { render, screen } from '@testing-library/react';
import ProfileSettingsPage from './ProfileSettingsPage';

const mockEmail = 'long.address.for.a.narrow.profile@example.com';
jest.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { username: 'tester', email: mockEmail }, isActivated: true }),
}));
jest.mock('../components/SEOHead', () => () => null);
jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn() }), { virtual: true });

test('long profile values wrap without truncating the email or hiding actions', () => {
  render(<ProfileSettingsPage />);
  const email = screen.getByText(mockEmail);
  expect(email.classList.contains('truncate')).toBe(false);
  for (const name of ['Изменить пароль', 'Удалить аккаунт']) {
    const action = screen.getByRole('button', { name });
    expect(action).toBeTruthy();
  }
});
