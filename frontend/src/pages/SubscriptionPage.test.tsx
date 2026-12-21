import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { apiRequest } from '../api/client';
import SubscriptionPage, { PremiumTeaser } from './SubscriptionPage';
jest.mock('../api/client');
jest.mock('../components/SEOHead', () => () => null);
jest.mock('../store/authStore', () => ({ useAuthStore: () => null }));
jest.mock(
  'react-router-dom',
  () => ({
    Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
      <a href={to}>{children}</a>
    ),
  }),
  { virtual: true },
);
const request = apiRequest as jest.Mock;
beforeEach(() => {
  window.scrollTo = jest.fn();
  request.mockReset();
});
test('compares periods without creating a subscription', async () => {
  request.mockResolvedValue({ monthly_price: -200 });
  render(<SubscriptionPage />);
  expect(await screen.findAllByText('−200 ₽ в месяц')).toHaveLength(2);
  fireEvent.click(screen.getByText('Год'));
  expect(screen.getByText(/−2\s?400 ₽ в год/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Выбрать Premium'));
  expect(screen.getByText(/Вы выбрали Premium на год/)).toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe('/plans');
});
test('landing retries without showing a stale price', async () => {
  request.mockRejectedValueOnce(new Error()).mockResolvedValue({ monthly_price: 315 });
  render(<PremiumTeaser />);
  fireEvent.click(await screen.findByText('Загрузить цену ещё раз'));
  expect(await screen.findByText('315 ₽ в месяц')).toBeInTheDocument();
  expect(screen.getByText('Сравнить тарифы')).toHaveAttribute('href', '/subscription');
  fireEvent.change(screen.getByRole('slider'), { target: { value: '1' } });
  expect(screen.getByText(/Один альбом/)).toBeInTheDocument();
});
