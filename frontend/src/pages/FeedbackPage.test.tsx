import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { apiRequest } from '../api/client';
import FeedbackPage from './FeedbackPage';
jest.mock('../api/client');
test('guest retains the form on failure and receives a ticket number on retry', async () => {
  const request = apiRequest as jest.Mock;
  request.mockRejectedValueOnce(new Error('Ошибка сети')).mockResolvedValueOnce({ id: 42 });
  render(<FeedbackPage />);
  for (const [label, value] of [
    ['Почта для ответа', 'a@example.net'],
    ['Категория', 'bug'],
    ['Тема', 'Ошибка'],
    ['Сообщение', 'Описание'],
  ]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  const button = screen.getByRole('button', { name: 'Отправить обращение' });
  fireEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Ошибка сети');
  expect(screen.getByLabelText('Сообщение')).toHaveValue('Описание');
  fireEvent.click(button);
  expect(await screen.findByRole('status')).toHaveTextContent('№42');
  expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({
    email: 'a@example.net',
    category: 'bug',
  });
});
