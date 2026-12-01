import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ToastContainer } from './ToastContainer';
import type { ToastVariant } from './Toast';
import { useToastStore } from '../../hooks/useToast';

beforeEach(() => {
  jest.useFakeTimers();
  window.matchMedia = jest.fn().mockReturnValue({ matches: false });
  useToastStore.setState({ toasts: [] });
});

afterEach(() => {
  useToastStore.setState({ toasts: [] });
  jest.useRealTimers();
});

const cases: [ToastVariant, number][] = [
  ['success', 5000],
  ['error', 5000],
  ['info', 5000],
  ['undo', 5000],
  ['favorite', 5000],
  ['move', 5000],
  ['pending', 20_000],
];

function showToast(message: string, variant: ToastVariant, onAction?: () => void) {
  useToastStore.getState().showToast(message, variant, onAction && 'Отменить', onAction);
}

test.each(cases)('automatically removes a %s notification', (variant, duration) => {
  showToast('Результат операции', variant);
  render(<ToastContainer />);

  act(() => jest.advanceTimersByTime(duration - 1));
  expect(screen.getByRole('button', { name: 'Закрыть уведомление' })).toBeEnabled();

  act(() => jest.advanceTimersByTime(1));
  act(() => jest.advanceTimersByTime(300));

  expect(useToastStore.getState().toasts).toHaveLength(0);
  expect(screen.queryByText('Результат операции')).toBeNull();
});

test('allows undo for 15 seconds and does not restore an expired batch notification', () => {
  const undo = jest.fn();
  showToast('Перемещено: 10', 'success', undo);
  render(<ToastContainer />);

  act(() => jest.advanceTimersByTime(14_999));
  expect(screen.getByRole('button', { name: 'Отменить' })).toBeEnabled();

  act(() => jest.advanceTimersByTime(1));
  act(() => jest.advanceTimersByTime(300));

  expect(screen.queryByText('Перемещено: 10')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Отменить' })).toBeNull();
  expect(undo).not.toHaveBeenCalled();
});

test('runs undo when clicked and removes the notification', () => {
  const undo = jest.fn();
  showToast('Перемещено: 10', 'move', undo);
  render(<ToastContainer />);

  fireEvent.click(screen.getByRole('button', { name: 'Отменить' }));
  act(() => jest.advanceTimersByTime(300));

  expect(undo).toHaveBeenCalledTimes(1);
  expect(useToastStore.getState().toasts).toHaveLength(0);
});
