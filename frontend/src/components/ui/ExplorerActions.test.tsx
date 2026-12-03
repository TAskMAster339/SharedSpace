import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitForElementToBeRemoved } from '@testing-library/react';
import { useToastStore } from '../../hooks/useToast';
import { ExplorerActions } from './ExplorerActions';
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
  expect(screen.getAllByRole('presentation', { hidden: true })).toHaveLength(2);
  expect(screen.queryByRole('button', { name: /^Выбор:/ })).toBeNull();

  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Выбрать всё' }).disabled).toBe(
    true,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Снять выделение' }));
  expect(screen.queryByText('Выбрано: 2')).toBeNull();
  expect(screen.queryAllByRole('presentation', { hidden: true })).toHaveLength(0);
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

  await waitForElementToBeRemoved(() =>
    screen.queryByRole('button', { name: 'Убрать из избранного' }),
  );
  expect(screen.getByRole('button', { name: 'Выбрать всё' })).toBeTruthy();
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
      keys={['one', 'two']}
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

test.each([
  { width: 1440, visible: false },
  { width: 390, visible: true },
])('shows actions for a single selected file on mobile only ($width)', ({ width, visible }) => {
  const previous = window.innerWidth;
  window.innerWidth = width;
  try {
    render(
      <SelectableExplorer keys={['one']} operations={[]}>
        {(wrap) => wrap('one', 'list', <a href="/one">Первый</a>)}
      </SelectableExplorer>,
    );
    fireEvent.click(screen.getByRole('link', { name: 'Первый' }), { detail: 1 });
    expect(!!screen.queryByRole('group', { name: 'Действия с выделенным' })).toBe(visible);
  } finally {
    window.innerWidth = previous;
  }
});

test('compact directory actions reserve no toolbar before selection', () => {
  const { rerender } = render(
    <ExplorerActions
      hideInactive
      count={0}
      total={4}
      onSelectAll={jest.fn()}
      onClear={jest.fn()}
      actions={[]}
      closeMenu={jest.fn()}
    />,
  );
  expect(screen.queryByRole('group', { name: 'Действия с выделенным' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Выбрать всё' })).toBeNull();
  rerender(
    <ExplorerActions
      hideInactive
      count={2}
      total={4}
      onSelectAll={jest.fn()}
      onClear={jest.fn()}
      actions={[]}
      closeMenu={jest.fn()}
    />,
  );
  expect(screen.getByRole('group', { name: 'Действия с выделенным' })).toBeTruthy();
});

test.each(['escape', 'toggle'])('removing the selection with %s leaves no file frame', (method) => {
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
  const file = screen.getByRole('link', { name: 'Первый' });
  fireEvent.click(file, { detail: 1, ctrlKey: true });
  expect(screen.getAllByRole('presentation', { hidden: true })).toHaveLength(1);
  if (method === 'escape') fireEvent.keyDown(file, { key: 'Escape' });
  else fireEvent.click(file, { detail: 1, ctrlKey: true });
  expect(screen.queryAllByRole('presentation', { hidden: true })).toHaveLength(0);
});
