import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { SelectableExplorer } from './SelectableExplorer';

jest.mock('./ContextMenu', () => ({ ContextMenu: () => null }));

test('выбор всех строк показывает рамки и повторное нажатие снимает выделение', () => {
  render(
    <SelectableExplorer keys={['one', 'two']} operations={[]}>
      {(wrap) => (
        <>
          {wrap('one', 'Первый', 'list', <a href="/one">Первый</a>)}
          {wrap('two', 'Второй', 'list', <a href="/two">Второй</a>)}
        </>
      )}
    </SelectableExplorer>,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Выбрать всё' }));

  expect(screen.getByText('Выбрано: 2')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Выбор: «Первый»', pressed: true })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Выбор: «Второй»', pressed: true })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Снять выделение', pressed: true }));
  expect(screen.queryByText('Выбрано: 2')).toBeNull();
  expect(screen.getByRole('button', { name: 'Выбрать всё', pressed: false })).toBeTruthy();
});
