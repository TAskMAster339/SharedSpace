import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Toast } from './Toast';
import { useToastStore } from '../../hooks/useToast';

test('a queue notification stays visible until it is dismissed', () => {
  jest.useFakeTimers();
  try {
    const onClose = jest.fn();
    render(<Toast message="Файл в очереди" variant="pending" onClose={onClose} />);
    act(() => jest.advanceTimersByTime(20_000));
    expect(screen.getByText('Файл в очереди')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Закрыть уведомление' }));
    act(() => jest.advanceTimersByTime(300));
    expect(onClose).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

test('keeps the most recent batch action available after its notification expires', () => {
  const store = useToastStore.getState();
  const first = jest.fn();
  const latest = jest.fn();
  const firstId = store.showToast('Сначала', 'success', 'Отменить', first, true);
  const latestId = store.showToast('Группа', 'success', 'Отменить', latest, true);
  store.removeToast(firstId);
  store.removeToast(latestId);

  const retained = useToastStore.getState().lastUndo;
  expect(retained?.id).toBe(latestId);
  if (retained) store.runAction(retained);

  expect(latest).toHaveBeenCalledTimes(1);
  expect(first).not.toHaveBeenCalled();
  expect(useToastStore.getState().lastUndo).toBeUndefined();
});
