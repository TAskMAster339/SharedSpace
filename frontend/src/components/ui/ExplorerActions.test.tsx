import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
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
