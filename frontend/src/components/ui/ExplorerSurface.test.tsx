import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useExplorerSelection } from '../../hooks/useExplorerSelection';
import { ExplorerSurface } from './ExplorerSurface';

const keys = ['directory:a', 'file:a', 'file:b'];

function Explorer({
  scope,
  onContextMenu,
  onSelectionMenu,
  onItemMenu,
}: {
  scope: string;
  onItemMenu?: () => void;
  onSelectionMenu?: (x: number, y: number) => void;
  onContextMenu?: React.MouseEventHandler<HTMLDivElement>;
}) {
  const { selected, focused, select, clear, replace } = useExplorerSelection(scope, keys);
  const [opened, setOpened] = useState(false);
  if (opened) return <h1>Открыто</h1>;
  return (
    <ExplorerSurface
      disabled={false}
      selected={selected}
      onSelect={select}
      onClear={clear}
      onSelectAll={() => replace(keys)}
      onSelectBox={replace}
      onContextMenu={onContextMenu}
      onSelectionMenu={onSelectionMenu}
    >
      {keys.map((key) => (
        <div
          key={key}
          data-explorer-item={key}
          data-testid={key}
          data-explorer-focused={focused === key || undefined}
          data-explorer-view="grid"
        >
          <a
            href="/open"
            onClick={(event) => {
              event.preventDefault();
              setOpened(true);
            }}
          >
            {key}
          </a>
          {onItemMenu && (
            <button type="button" data-explorer-item-menu onClick={onItemMenu}>
              Меню: {key}
            </button>
          )}
        </div>
      ))}
      <div data-explorer-background data-testid="background" />
      <div data-testid="workspace-gap" />
      <input aria-label="Поиск" />
      <output aria-label="Выбор">{[...selected].join(', ')}</output>
    </ExplorerSurface>
  );
}

test('selects a range across folders and files and toggles an individual item', () => {
  const { rerender } = render(<Explorer scope="one" />);
  const folder = screen.getByRole('link', { name: 'directory:a' });
  const firstFile = screen.getByRole('link', { name: 'file:a' });
  const lastFile = screen.getByRole('link', { name: 'file:b' });
  const selected = screen.getByLabelText('Выбор');

  fireEvent.click(folder, { detail: 1 });
  expect(selected.textContent).toBe('directory:a');

  fireEvent.click(lastFile, { detail: 1, shiftKey: true });
  expect(selected.textContent).toBe(keys.join(', '));

  fireEvent.click(firstFile, { detail: 1, ctrlKey: true });
  expect(selected.textContent).toBe('directory:a, file:b');
  fireEvent.click(firstFile, { detail: 2, ctrlKey: true });
  expect(selected.textContent).toBe('directory:a, file:b, file:a');

  fireEvent.keyDown(firstFile, { key: 'Escape' });
  expect(selected.textContent).toBe('');
  fireEvent.keyDown(firstFile, { key: 'a', ctrlKey: true });
  expect(selected.textContent).toBe(keys.join(', '));

  rerender(<Explorer scope="two" />);
  expect(selected.textContent).toBe('');
});

test('следующий обычный клик открывает единственный выделенный элемент', () => {
  render(<Explorer scope="one" />);
  const link = screen.getByRole('link', { name: 'directory:a' });
  fireEvent.click(link, { detail: 1 });
  expect(screen.queryByRole('heading', { name: 'Открыто' })).toBeNull();
  fireEvent.click(link, { detail: 1 });
  expect(screen.getByRole('heading', { name: 'Открыто' })).toBeTruthy();
});

test('после снятия выделения стрелка продолжает обход с последнего файла', () => {
  render(<Explorer scope="one" />);
  const firstFile = screen.getByRole('link', { name: 'file:a' });
  fireEvent.click(firstFile, { detail: 1 });
  const background = screen.getByTestId('background');
  fireEvent.click(background, { detail: 1 });
  expect(screen.getByLabelText('Выбор').textContent).toBe('');
  expect(screen.getByTestId('file:a').getAttribute('data-explorer-focused')).toBe('true');
  fireEvent.keyDown(screen.getByTestId('background'), { key: 'ArrowRight' });
  expect(screen.getByLabelText('Выбор').textContent).toBe('file:b');
});

function touch(target: Element, type: string, x = 0) {
  fireEvent(
    target,
    Object.assign(new MouseEvent(type, { bubbles: true, clientX: x }), {
      pointerType: 'touch',
    }),
  );
}

test('cancels a hold during scroll and consumes the release click after a hold', () => {
  jest.useFakeTimers();
  try {
    render(<Explorer scope="one" />);
    const link = screen.getByRole('link', { name: 'directory:a' });
    const other = screen.getByRole('link', { name: 'file:a' });
    const selected = screen.getByLabelText('Выбор');

    touch(link, 'pointerdown');
    touch(link, 'pointermove', 20);
    act(() => jest.advanceTimersByTime(600));
    touch(link, 'pointercancel');
    expect(selected.textContent).toBe('');

    touch(link, 'pointerdown');
    act(() => jest.advanceTimersByTime(600));
    touch(link, 'pointerup');
    fireEvent.click(link, { detail: 1 });
    expect(selected.textContent).toBe('directory:a');

    touch(other, 'pointerdown');
    touch(other, 'pointerup');
    fireEvent.click(other, { detail: 1 });
    expect(selected.textContent).toBe('directory:a, file:a');
  } finally {
    jest.useRealTimers();
  }
});

function mousePointer(target: Element, type: string, x: number, y: number, button = 0) {
  fireEvent(
    target,
    Object.assign(new MouseEvent(type, { bubbles: true, button, clientX: x, clientY: y }), {
      pointerType: 'mouse',
      pointerId: 1,
    }),
  );
}

test('selects only items intersecting a marquee and preserves a plain context click', () => {
  const onContextMenu = jest.fn();
  render(<Explorer scope="one" onContextMenu={onContextMenu} />);
  const background = screen.getByTestId('workspace-gap');
  const selected = screen.getByLabelText('Выбор');

  keys.forEach((key, index) => {
    const item = screen.getByTestId(key);
    const left = 10 + index * 30;
    const rect = { left, top: 10, right: left + 20, bottom: 30 } as DOMRect;
    jest.spyOn(item, 'getBoundingClientRect').mockReturnValue(rect);
  });

  mousePointer(background, 'pointerdown', 0, 0);
  mousePointer(background, 'pointermove', 55, 20);
  expect(selected.textContent).toBe('directory:a, file:a');
  const marquee = screen.getByTestId('explorer-marquee');
  expect(marquee?.style.width).toBe('55px');
  expect(marquee?.style.height).toBe('20px');

  mousePointer(background, 'pointerup', 55, 20);
  expect(screen.queryByTestId('explorer-marquee')).toBeNull();
  fireEvent.click(background, { detail: 1 });
  expect(selected.textContent).toBe('directory:a, file:a');

  const last = screen.getByRole('link', { name: 'file:b' });
  mousePointer(last, 'pointerdown', 75, 20);
  fireEvent.click(last, { detail: 1, shiftKey: true });
  expect(selected.textContent).toBe(keys.join(', '));

  mousePointer(background, 'pointerdown', 0, 0, 2);
  mousePointer(background, 'pointermove', 1, 1, 2);
  fireEvent.contextMenu(background, { clientX: 0, clientY: 0, button: 2 });
  mousePointer(background, 'pointerup', 0, 0, 2);
  expect(onContextMenu).toHaveBeenCalledTimes(1);
  expect(selected.textContent).toBe(keys.join(', '));

  mousePointer(background, 'pointerdown', 0, 0);
  mousePointer(background, 'pointerup', 0, 0);
  expect(selected.textContent).toBe('');
});

test('routes a right click to group actions only for multiple selected elements on desktop', () => {
  const ordinary = jest.fn();
  const group = jest.fn();
  render(<Explorer scope="one" onContextMenu={ordinary} onSelectionMenu={group} />);
  const link = screen.getByRole('link', { name: 'file:a' });
  fireEvent.contextMenu(link);
  expect(ordinary).toHaveBeenCalledTimes(1);

  fireEvent.click(link, { detail: 1 });
  fireEvent.contextMenu(link);
  expect(group).not.toHaveBeenCalled();
  expect(ordinary).toHaveBeenCalledTimes(2);

  fireEvent.click(screen.getByRole('link', { name: 'directory:a' }), { detail: 1, ctrlKey: true });
  fireEvent.contextMenu(link, { clientX: 45, clientY: 72 });
  expect(group).toHaveBeenCalledWith(45, 72);
  fireEvent.contextMenu(screen.getByRole('link', { name: 'file:b' }));
  expect(group).toHaveBeenCalledTimes(1);
  expect(ordinary).toHaveBeenCalledTimes(3);
});

test('долгое касание трех точек выделяет файл без открытия меню', () => {
  jest.useFakeTimers();
  try {
    const pageMenu = jest.fn();
    const itemMenu = jest.fn();
    render(<Explorer scope="one" onContextMenu={pageMenu} onItemMenu={itemMenu} />);
    const trigger = screen.getByRole('button', { name: 'Меню: file:a' });

    touch(trigger, 'pointerdown');
    fireEvent.contextMenu(screen.getByTestId('background'));
    act(() => jest.advanceTimersByTime(600));
    touch(trigger, 'pointerup');
    fireEvent(
      screen.getByTestId('background'),
      Object.assign(new MouseEvent('pointerdown', { bubbles: true }), {
        pointerType: 'mouse',
        sourceCapabilities: { firesTouchEvents: true },
      }),
    );
    fireEvent(
      screen.getByTestId('background'),
      Object.assign(new MouseEvent('contextmenu', { bubbles: true }), {
        sourceCapabilities: { firesTouchEvents: true },
      }),
    );
    fireEvent(
      screen.getByTestId('background'),
      Object.assign(new MouseEvent('click', { bubbles: true }), {
        sourceCapabilities: { firesTouchEvents: true },
      }),
    );
    fireEvent.click(trigger, { detail: 1 });

    expect(screen.getByLabelText('Выбор').textContent).toBe('file:a');
    expect(pageMenu).not.toHaveBeenCalled();
    expect(itemMenu).not.toHaveBeenCalled();

    touch(trigger, 'pointerdown');
    touch(trigger, 'pointerup');
    fireEvent.click(trigger, { detail: 1 });
    expect(itemMenu).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Выбор').textContent).toBe('file:a');

    const link = screen.getByRole('link', { name: 'file:a' });
    touch(link, 'pointerdown');
    touch(link, 'pointerup');
    fireEvent.click(link, { detail: 1 });
    expect(screen.getByLabelText('Выбор').textContent).toBe('');

    touch(trigger, 'pointerdown');
    touch(trigger, 'pointerup');
    fireEvent.click(trigger, { detail: 1 });
    expect(itemMenu).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

test('стрелка вниз выбирает элемент в том же столбце следующего ряда', () => {
  render(<Explorer scope="one" />);
  keys.forEach((key, index) => {
    const left = index === 1 ? 110 : 0;
    const top = index === 2 ? 110 : 0;
    jest.spyOn(screen.getByTestId(key), 'getBoundingClientRect').mockReturnValue({
      left,
      top,
      bottom: top + 100,
      right: left + 100,
      width: 100,
      height: 100,
    } as DOMRect);
  });
  const start = screen.getByRole('link', { name: 'directory:a' });
  fireEvent.click(start, { detail: 1 });
  fireEvent.keyDown(start, { key: 'ArrowDown' });
  expect(screen.getByLabelText('Выбор').textContent).toBe('file:b');
});

test.each([
  { code: 'KeyA', key: 'ф', ctrlKey: true },
  { key: 'Ф', metaKey: true },
])('selects all with the Russian keyboard layout (%j)', (shortcut) => {
  render(<Explorer scope="one" />);
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Поиск' }), shortcut);
  expect(screen.getByLabelText('Выбор').textContent).toBe('');
  fireEvent.keyDown(screen.getByRole('link', { name: 'file:a' }), shortcut);
  expect(screen.getByLabelText('Выбор').textContent).toBe(keys.join(', '));
});
