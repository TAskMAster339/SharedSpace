import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useToastStore } from '../../hooks/useToast';
import { SelectableExplorer } from './SelectableExplorer';

jest.mock('./ContextMenu', () => ({ ContextMenu: () => null }));

test('выбрать всё и снять выделение остаются разными действиями', () => {
  render(
    <SelectableExplorer keys={['one', 'two']} operations={[]}>
      {(wrap) => (
        <>
          {wrap('one', 'list', <a href="/one">Первый</a>)}
          {wrap('two', 'list', <a href="/two">Второй</a>)}
        </>
      )}
    </SelectableExplorer>,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Выбрать всё' }));

  expect(screen.getByText('Выбрано: 2')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Выбор:/ })).toBeNull();

  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Выбрать всё' }).disabled).toBe(
    true,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Снять выделение' }));
  expect(screen.queryByText('Выбрано: 2')).toBeNull();
  expect(screen.getByRole('button', { name: 'Выбрать всё' })).toBeTruthy();
});

test('offers one undo for the successfully changed elements of a partial selection', async () => {
  useToastStore.setState({ toasts: [] });
  const run = jest.fn().mockResolvedValue(['one']);
  const undo = jest.fn().mockResolvedValue(['one']);

  render(
    <SelectableExplorer
      keys={['one', 'two']}
      operations={[{ kind: 'unfavorite', label: 'Убрать из избранного', run, undo }]}
    >
      {() => null}
    </SelectableExplorer>,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Выбрать всё' }));
  fireEvent.click(screen.getByRole('button', { name: 'Убрать из избранного' }));

  expect(await screen.findByText('Выбрано: 1')).toBeTruthy();
  const action = useToastStore.getState().toasts[0].onAction;
  expect(useToastStore.getState().toasts[0].actionLabel).toBe('Отменить');
  await act(async () => {
    action?.();
    action?.();
  });

  expect(run).toHaveBeenCalledWith(['one', 'two']);
  expect(undo).toHaveBeenCalledTimes(1);
  expect(undo).toHaveBeenCalledWith(['one']);
  expect(useToastStore.getState().toasts[1]?.message).toBe('Отменено: 1');
  useToastStore.setState({ toasts: [] });
});

test('uses a filled yellow star when the selected files are already favorites', () => {
  render(
    <SelectableExplorer
      keys={['one']}
      operations={[{ kind: 'unfavorite', label: 'Убрать из избранного', run: jest.fn() }]}
    >
      {() => null}
    </SelectableExplorer>,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Выбрать всё' }));

  const command = screen.getByRole('button', { name: 'Убрать из избранного' });
  expect(command.innerHTML).toContain('fill="currentColor"');
  expect(command.innerHTML).toContain('text-yellow-400');
});
