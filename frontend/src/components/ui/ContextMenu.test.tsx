import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ContextMenu } from './ContextMenu';

test('новое контекстное меню закрывает предыдущее, а обычный клик закрывает текущее', () => {
  function Example() {
    const [item, setItem] = useState(false);
    const [group, setGroup] = useState(false);
    const position = { x: 10, y: 30 };
    return (
      <>
        <button onContextMenu={() => setItem(true)}>Обычный файл</button>
        <button onContextMenu={() => setGroup(true)}>Выделенный файл</button>
        <ContextMenu isOpen={item} position={position} onClose={() => setItem(false)}>
          <button role="menuitem">Переименовать</button>
        </ContextMenu>
        <ContextMenu isOpen={group} position={position} onClose={() => setGroup(false)}>
          <button role="menuitem">Скачать выделенное</button>
        </ContextMenu>
      </>
    );
  }

  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  });
  render(<Example />);

  fireEvent.contextMenu(screen.getByRole('button', { name: 'Обычный файл' }));
  expect(screen.getByRole('menuitem', { name: 'Переименовать' })).toBeTruthy();
  fireEvent.contextMenu(screen.getByRole('button', { name: 'Выделенный файл' }));
  expect(screen.getAllByRole('menu')).toHaveLength(1);
  expect(screen.getByRole('menuitem', { name: 'Скачать выделенное' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Обычный файл' }));
  expect(screen.queryByRole('menu')).toBeNull();
});
