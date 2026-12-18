import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import ProfileSettingsPage from './ProfileSettingsPage';

const mockEmail = 'long.address.for.a.narrow.profile@example.com';
jest.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { username: 'tester', email: mockEmail }, isActivated: true }),
}));
jest.mock('../components/SEOHead', () => () => null);
jest.mock(
  'react-router-dom',
  () => ({ useNavigate: () => jest.fn(), useLocation: () => ({ hash: '' }) }),
  { virtual: true },
);

test('long profile values wrap without truncating the email or hiding actions', () => {
  render(<ProfileSettingsPage />);
  const email = screen.getByText(mockEmail);
  expect(email.classList.contains('truncate')).toBe(false);
  window.location.hash = 'security';
  fireEvent(window, new Event('hashchange'));
  for (const name of ['Изменить пароль', 'Удалить аккаунт']) {
    const action = screen.getByRole('button', { name });
    expect(action).toBeTruthy();
  }
});
