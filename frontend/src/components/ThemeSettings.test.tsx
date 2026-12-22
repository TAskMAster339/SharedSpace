/// <reference types="jest" />
import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeSettings } from './ThemeSettings';
import { WinterScene } from './WinterScene';
import { useAuthStore } from '../store/authStore';
import { useToastStore } from '../hooks/useToast';
import { activeTheme } from '../utils/appearance';
import { updateProfile } from '../api/users';
import { AuthUser } from '../api/auth';

jest.mock('../api/users');
jest.mock(
  'react-router-dom',
  () => ({
    Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
      <a href={to}>{children}</a>
    ),
  }),
  { virtual: true },
);
const user = {
  id: '1',
  theme: 'classic',
  theme_access: { premium: false, classic: true, winter: true },
} as AuthUser;
beforeEach(() => {
  localStorage.clear();
  useAuthStore.setState({ user, accessToken: 'token' });
  useToastStore.setState({ toasts: [] });
});

test('saves only the theme and keeps light and dark mode local', async () => {
  localStorage.setItem('theme', 'dark');
  (updateProfile as jest.Mock).mockResolvedValueOnce({ ...user, theme: 'winter' });
  render(<ThemeSettings />);
  expect(screen.getByRole('radio', { name: 'Premium' })).toBeDisabled();
  expect(screen.getByRole('link')).toHaveAttribute('href', '/subscription');
  const winter = screen.getByRole('radio', { name: 'Новогодняя' });
  fireEvent.click(winter);
  await waitFor(() => expect(winter).toBeChecked());
  expect(JSON.stringify((updateProfile as jest.Mock).mock.calls[0][1])).toBe('{"theme":"winter"}');
  expect(localStorage.getItem('theme')).toBe('dark');
});
test('ignores unknown or hidden themes and retains current selection after failed save', async () => {
  const profile = {
    ...user,
    theme: 'winter',
    premium: true,
    theme_access: { classic: true, premium: true, future: true },
  };
  expect(activeTheme({ ...profile, theme: 'future' })).toBe('classic');
  expect(activeTheme({ ...profile, premium: false, theme: 'premium' })).toBe('classic');
  useAuthStore.setState({ user: profile });
  (updateProfile as jest.Mock).mockRejectedValueOnce(new Error('Ошибка сохранения'));
  render(<ThemeSettings />);
  expect(screen.queryByText('Новогодняя')).toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: 'Premium' }));
  await waitFor(() =>
    expect(useToastStore.getState().toasts[0]?.message).toBe('Ошибка сохранения'),
  );
  expect(screen.getByRole('radio', { name: /Классическая/ })).toBeChecked();
});
test('sheds snow on button activation and removes effects when disabled or unmounted', () => {
  useAuthStore.setState({ user: { ...user, theme: 'winter' } });
  const view = render(
    <>
      <ThemeSettings />
      <WinterScene />
      <button className="snow-button">
        <span>Загрузить</span>
      </button>
    </>,
  );
  const button = screen.getByRole('button');
  fireEvent.click(screen.getByText('Загрузить'));
  expect(button).toHaveAttribute('data-shed');
  fireEvent.click(screen.getByRole('checkbox'));
  expect(button).not.toHaveAttribute('data-shed');
  fireEvent.click(button);
  expect(button).not.toHaveAttribute('data-shed');
  fireEvent.click(screen.getByRole('checkbox'));
  expect(document.documentElement).toHaveAttribute('data-snowfall');
  view.unmount();
  expect(document.documentElement).not.toHaveAttribute('data-snowfall');
});

test('only the activated file or folder sheds snow and the preview can be activated again', () => {
  const select = jest.fn();
  render(
    <>
      <WinterScene />
      <div data-explorer-item="folder" onClick={select}>
        <a href="#folder" className="item-grid-preview" aria-label="Папка">
          <svg role="img" aria-label="Значок папки" />
        </a>
        <span>Поездка</span>
        <button>Действия</button>
      </div>
      <a href="#file">
        <span className="item-list-thumbnail" role="img" aria-label="Миниатюра файла" />
        <span>Билеты.txt</span>
      </a>
      <button className="photo-gallery__tile">Фото</button>
    </>,
  );
  const folder = screen.getByRole('link', { name: 'Папка' });
  const file = screen.getByRole('img', { name: 'Миниатюра файла' });
  fireEvent.mouseOver(folder);
  fireEvent.click(screen.getByText('Действия'));
  expect(folder).not.toHaveAttribute('data-shed');
  fireEvent.click(screen.getByRole('img', { name: 'Значок папки' }));
  expect(select).toHaveBeenCalledTimes(2);
  expect(folder).toHaveAttribute('data-shed');
  expect(file).not.toHaveAttribute('data-shed');
  fireEvent.click(screen.getByText('Билеты.txt'));
  expect(file).toHaveAttribute('data-shed');
  fireEvent(
    folder,
    Object.assign(new Event('animationend', { bubbles: true }), { animationName: 'snow-return' }),
  );
  expect(folder).not.toHaveAttribute('data-shed');
  fireEvent.click(screen.getByText('Поездка'));
  expect(folder).toHaveAttribute('data-shed');
  fireEvent.click(screen.getByText('Фото'));
  expect(screen.getByText('Фото')).toHaveAttribute('data-shed');
});

test('resets snow when reduced motion is enabled during a fall', () => {
  const matchMedia = window.matchMedia;
  const preference = Object.assign(new EventTarget(), { matches: false });
  window.matchMedia = jest.fn().mockReturnValue(preference);
  try {
    render(
      <>
        <WinterScene />
        <button className="item-grid-preview">Папка</button>
      </>,
    );
    const folder = screen.getByRole('button');
    fireEvent.click(folder);
    expect(folder).toHaveAttribute('data-shed');
    preference.matches = true;
    preference.dispatchEvent(new Event('change'));
    expect(folder).not.toHaveAttribute('data-shed');
    fireEvent.click(folder);
    expect(folder).not.toHaveAttribute('data-shed');
  } finally {
    window.matchMedia = matchMedia;
  }
});

test('сбрасывает снег со всех объектов при групповом выделении', async () => {
  localStorage.removeItem('sharedspace-winter-motion');
  const tiles = (selected: boolean) => (
    <>
      <WinterScene />
      {['a', 'b'].map((id) => (
        <div key={id} data-explorer-item={id} data-explorer-selected={selected || undefined}>
          <span role="img" aria-label={id} className="item-grid-preview" />
        </div>
      ))}
    </>
  );
  const { rerender } = render(tiles(false));
  rerender(tiles(true));
  await waitFor(() =>
    screen.getAllByRole('img').forEach((item) => expect(item).toHaveAttribute('data-shed')),
  );
});

test('переключение вида сбрасывает снег с общей рамки', () => {
  localStorage.removeItem('sharedspace-winter-motion');
  const change = jest.fn();
  render(
    <>
      <WinterScene />
      <div className="snow-button" role="group" aria-label="Вид">
        <button onClick={change}>Список</button>
      </div>
    </>,
  );
  fireEvent.click(screen.getByText('Список'));
  expect(change).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('group', { name: 'Вид' })).toHaveAttribute('data-shed');
});

test('снег осыпается только с выбранного виджета или пункта меню', () => {
  localStorage.removeItem('sharedspace-winter-motion');
  render(
    <>
      <WinterScene />
      <section className="snow-widget" aria-label="Ваше хранилище">
        <h3>Хранилище</h3>
        <button className="snow-button">Открыть</button>
      </section>
      <a href="#links" className="snow-button account-quota">
        <span>Ссылки</span>
      </a>
      <a href="#dashboard" className="snow-button snow-tab">
        <span>Дашборд</span>
      </a>
    </>,
  );
  const card = screen.getByRole('region', { name: 'Ваше хранилище' });
  fireEvent.click(screen.getByText('Открыть'));
  expect(card).not.toHaveAttribute('data-shed');
  fireEvent.click(screen.getByText('Хранилище'));
  expect(card).toHaveAttribute('data-shed');
  fireEvent.click(screen.getByText('Ссылки'));
  expect(screen.getByRole('link', { name: 'Ссылки' })).toHaveAttribute('data-shed');
  expect(screen.getByRole('link', { name: 'Дашборд' })).not.toHaveAttribute('data-shed');
  fireEvent.click(screen.getByText('Дашборд'));
  expect(screen.getByRole('link', { name: 'Дашборд' })).toHaveAttribute('data-shed');
});
