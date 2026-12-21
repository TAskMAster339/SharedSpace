import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { useAuthStore } from '../store/authStore';
import { apiRequest } from '../api/client';
import SubscriptionPage, { PremiumTeaser } from './SubscriptionPage';
jest.mock('../api/client');
jest.mock('../components/SEOHead', () => () => null);
jest.mock('../store/authStore', () => ({ useAuthStore: jest.fn() }));
jest.mock(
  'react-router-dom',
  () => ({
    Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
      <a href={to}>{children}</a>
    ),
  }),
  { virtual: true },
);
const plan = {
  monthly_price: -299,
  storage_gb: 100,
  shared_dirs_quota: 50,
  share_links_quota: 10000,
};
const request = apiRequest as jest.Mock;
beforeEach(() => {
  window.scrollTo = jest.fn();
  request.mockReset();
  (useAuthStore as unknown as jest.Mock).mockReturnValue(null);
});
test('compares periods without creating a subscription', async () => {
  request.mockResolvedValue(plan);
  render(<SubscriptionPage />);
  expect(await screen.findAllByText('−299 ₽ в месяц')).toHaveLength(2);
  fireEvent.click(screen.getByText('Год'));
  expect(screen.getByText(/−3\s?588 ₽ в год/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Выбрать Premium'));
  expect(screen.getByText(/Вы выбрали Premium на год/)).toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe('/plans');
});
test('landing retries without showing a stale price', async () => {
  request
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue({ ...plan, monthly_price: 315, storage_gb: 50 });
  render(<PremiumTeaser />);
  fireEvent.click(await screen.findByText('Загрузить цену ещё раз'));
  expect(await screen.findByText('315 ₽ в месяц')).toBeInTheDocument();
  expect(screen.getByText('Сравнить тарифы')).toHaveAttribute('href', '/subscription');

  const music = screen.getByRole('button', { name: /^Музыка,/ });
  fireEvent.focus(music);
  expect(screen.getByText('6 ГБ', { selector: 'figcaption b' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^Premium, Видео/ }));
  expect(screen.getByText('25 ГБ', { selector: 'figcaption b' })).toBeInTheDocument();
  fireEvent.keyDown(music, { key: 'Escape' });
  expect(screen.getByText(/Пример заполнения/)).toBeInTheDocument();
});
test('separates personal storage from the illustrative comparison', async () => {
  (useAuthStore as unknown as jest.Mock).mockReturnValue('session');
  request.mockImplementation((path: string) =>
    Promise.resolve(
      path === '/plans'
        ? plan
        : path === '/users/me/subscription'
          ? { role: 'premium', used_bytes: 2048, quota_bytes: 100 * 1024 ** 3 }
          : {
              used_bytes: 2048,
              quota_bytes: 100 * 1024 ** 3,
              type_bytes: { audio: 1024 },
              trash_bytes: 1024,
            },
    ),
  );
  render(<SubscriptionPage />);
  expect(await screen.findByText('Ваши файлы')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: /Музыка · 1.0 КБ/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Корзина · 1.0 КБ/ })).toBeInTheDocument();
  expect(screen.getByText(/Пример заполнения/)).toBeInTheDocument();
});
