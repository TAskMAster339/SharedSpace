import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemePicker } from './ThemePicker';

test('cycles through all three themes and names the current theme on hover', () => {
  localStorage.removeItem('theme');
  render(<ThemePicker />);
  for (const [current, next] of [
    ['Системная', 'light'],
    ['Светлая', 'dark'],
    ['Тёмная', 'system'],
  ]) {
    const button = screen.getByRole('button', { name: new RegExp('^' + current) });
    expect(button.title).toContain(current + ' тема');
    fireEvent.click(button);
    expect(localStorage.getItem('theme')).toBe(next);
  }
  expect(screen.queryByRole('combobox')).toBeNull();
});

test('allows the editor to defer a change until the document is saved', () => {
  localStorage.setItem('theme', 'dark');
  const onSelect = jest.fn();
  render(<ThemePicker onSelect={onSelect} />);
  fireEvent.click(screen.getByRole('button'));
  expect(onSelect).toHaveBeenCalledWith('system');
  expect(localStorage.getItem('theme')).toBe('dark');
});
