/// <reference types="jest" />
import React, { useState } from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { DirectorySortHeaders, DirectorySortMenu, DirectorySortState } from './DirectorySort';
const Harness = () => {
  const [value, setValue] = useState<DirectorySortState>({ field: null, order: 'asc' });
  return (
    <>
      <DirectorySortHeaders value={value} onChange={setValue} />
      <DirectorySortMenu value={value} onChange={setValue} />
      <button>Вне меню</button>
    </>
  );
};
beforeEach(() => {
  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  });
});
test('column click cycles ascending, descending and default', () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Имя: по умолчанию' }));
  expect(screen.getByRole('button', { name: 'Имя: по возрастанию' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Имя: по возрастанию' }));
  fireEvent.click(screen.getByRole('button', { name: 'Имя: по убыванию' }));
  expect(screen.getByRole('button', { name: 'Сортировка: по умолчанию' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});
test('sorting menu and columns share the field and direction and can reset', () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Сортировка: по умолчанию' }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Объём' }));
  const trigger = screen.getByRole('button', { name: 'Сортировка: Объём, по возрастанию' });
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  fireEvent.click(trigger);
  expect(screen.getByRole('menuitemradio', { name: 'Объём' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'По убыванию' }));
  expect(screen.getByRole('button', { name: 'Объём: по убыванию' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Дата создания: по умолчанию' }));
  fireEvent.click(
    screen.getByRole('button', { name: 'Сортировка: Дата создания, по возрастанию' }),
  );
  expect(screen.getByRole('menuitemradio', { name: 'Дата создания' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'По умолчанию' }));
  expect(screen.getByRole('button', { name: 'Сортировка: по умолчанию' })).toHaveFocus();
});
test('keyboard opens the menu, navigates options and Escape returns focus', () => {
  render(<Harness />);
  const trigger = screen.getByRole('button', { name: 'Сортировка: по умолчанию' });
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  expect(screen.getByRole('menuitemradio', { name: 'Имя' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
  expect(screen.getByRole('menuitemradio', { name: 'Дата изменения' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('button', { name: 'Вне меню' }));
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});
test('mobile sorting uses the bottom menu and retains selection', () => {
  (window.matchMedia as jest.Mock).mockReturnValue({
    matches: true,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  });
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Сортировка: по умолчанию' }));
  expect(screen.getByRole('menu')).toHaveClass('bottom-0');
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Дата изменения' }));
  expect(screen.getByRole('button', { name: 'Дата изменения: по возрастанию' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('minimal sorting trigger has no visible text and describes the current order in a tooltip', () => {
  render(<Harness />);
  const trigger = screen.getByRole('button', { name: 'Сортировка: по умолчанию' });
  expect(trigger).not.toHaveTextContent(/\S/);
  expect(trigger).toHaveAttribute('title', 'Сортировка: по умолчанию');
  fireEvent.click(screen.getByRole('button', { name: 'Имя: по умолчанию' }));
  expect(trigger).not.toHaveTextContent(/\S/);
  expect(trigger).toHaveAttribute('title', 'Сортировка: Имя, по возрастанию');
});

test('снег лежит на кнопке сортировки', () => {
  render(<Harness />);
  expect(screen.getByRole('button', { name: /Сортировка: по умолчанию/ })).toHaveClass(
    'snow-button',
  );
});
