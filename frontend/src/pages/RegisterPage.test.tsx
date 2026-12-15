import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import RegisterPage from './RegisterPage';
const mockRegister = jest.fn();
jest.mock('../hooks/useAuth', () => ({ useAuth: () => ({ register: mockRegister }) }));
jest.mock('../components/SEOHead', () => () => null);
jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn(), Link: 'a' }), {
  virtual: true,
});
test('registration keeps one field, validates steps and submits empty profile names', async () => {
  render(<RegisterPage />);
  const enter = (value: string) =>
    fireEvent.change(screen.getByRole('textbox'), { target: { value } });
  const next = () => fireEvent.click(screen.getByText('Далее'));
  next();
  expect(screen.getByRole('alert').textContent).toContain('Проверьте');
  enter('test@example.com');
  next();
  fireEvent.click(screen.getByRole('button', { name: 'Вернуться на шаг «Электронная почта»' }));
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('test@example.com');
  next();
  enter('tester');
  next();
  fireEvent.click(screen.getByText('Назад'));
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('tester');
  next();
  fireEvent.change(screen.getByLabelText('Придумайте пароль'), { target: { value: 'Secure!A' } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByText('Зарегистрироваться'));
  await waitFor(() =>
    expect(mockRegister).toHaveBeenCalledWith({
      username: 'tester',
      email: 'test@example.com',
      password: 'Secure!A',
      firstName: '',
      lastName: '',
    }),
  );
});
