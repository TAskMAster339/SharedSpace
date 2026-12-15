/// <reference types="jest" />
import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PhotoGallery, PhotoViewer } from './PhotoGallery';
import { SelectableExplorer } from './SelectableExplorer';
import { useToastStore } from '../../hooks/useToast';

jest.mock('react-router-dom', () => ({ Link: 'a' }), { virtual: true });

const photos = [
  { id: 'one', filename: 'one.png', url: '/one.png' },
  { id: 'two', filename: 'two.png', url: '/two.png' },
  { id: 'three', filename: 'three.png', url: '/three.png' },
];

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  });
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

test('wraps in both directions and resets zoom on the next photo', () => {
  render(<PhotoGallery photos={photos} />);
  fireEvent.click(screen.getByRole('button', { name: 'one.png' }));
  const viewer = within(screen.getByRole('dialog'));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: '+', ctrlKey: true });
  expect(viewer.getByText('150%')).toBeTruthy();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' });
  expect(viewer.getByRole('img', { name: 'three.png' })).toBeTruthy();
  expect(viewer.getByText('100%')).toBeTruthy();
  fireEvent.click(viewer.getByRole('button', { name: 'Следующее фото' }));
  expect(viewer.getByRole('img', { name: 'one.png' })).toBeTruthy();
  fireEvent.click(viewer.getByRole('button', { name: 'Закрыть' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('persists the selected layout and hides navigation for one photo', () => {
  const { unmount } = render(<PhotoGallery photos={photos.slice(0, 1)} />);
  fireEvent.click(screen.getByRole('button', { name: 'Крупно' }));
  unmount();
  render(<PhotoGallery photos={photos.slice(0, 1)} />);
  expect(screen.getByRole('button', { name: 'Крупно' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'one.png' }));
  expect(screen.queryByRole('button', { name: 'Следующее фото' })).toBeNull();
});

test('opens a standalone image with zoom and without navigation', () => {
  const close = jest.fn();
  render(<PhotoViewer photo={photos[0]} index={0} total={1} canNavigate={false} onClose={close} />);
  const dialog = screen.getByRole('dialog');
  const viewer = within(dialog);
  expect(viewer.queryByRole('button', { name: 'Следующее фото' })).toBeNull();
  expect(viewer.queryByRole('button', { name: 'Предыдущее фото' })).toBeNull();
  fireEvent.keyDown(dialog, { key: 'ArrowRight' });
  fireEvent.click(viewer.getByRole('button', { name: 'Увеличить' }));
  expect(viewer.getByRole('img', { name: 'one.png' })).toBeVisible();
  expect(viewer.getByText('150%')).toBeVisible();
  fireEvent.click(viewer.getByRole('button', { name: 'Закрыть' }));
  expect(close).toHaveBeenCalledTimes(1);
});

test('keeps the active photo and zoom when sharing from the viewer menu', () => {
  const onShare = jest.fn();
  render(
    <PhotoGallery
      photos={photos}
      getFilePath={(photo) => `/files/${photo.id}`}
      onFavorite={jest.fn()}
      getActions={(photo) => ({ onShare: () => onShare(photo) })}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'two.png' }));
  const viewer = within(screen.getByRole('dialog'));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: '+', ctrlKey: true });
  fireEvent.click(viewer.getByRole('button', { name: 'Открыть меню действий' }));
  expect(viewer.queryByRole('menuitem', { name: 'Открыть файл' })).toBeNull();
  expect(viewer.queryByRole('menuitem', { name: 'Добавить в избранное' })).toBeNull();
  expect(viewer.getByRole('button', { name: 'Избранное' })).toBeTruthy();
  fireEvent.click(viewer.getByRole('menuitem', { name: 'Поделиться ссылкой' }));
  expect(onShare).toHaveBeenCalledWith(photos[1]);
  expect(viewer.getByRole('img', { name: 'two.png' })).toBeTruthy();
  expect(viewer.getByText('150%')).toBeTruthy();
  fireEvent.click(viewer.getByRole('button', { name: 'Сбросить масштаб' }));
  expect(viewer.getByText('100%')).toBeTruthy();
});

test('opens the viewer actions as a bottom sheet on phones and returns focus on Escape', () => {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches: query === '(max-width: 639px)',
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
  render(<PhotoGallery photos={photos} getActions={() => ({ onShare: jest.fn() })} />);
  fireEvent.click(screen.getByRole('button', { name: 'one.png' }));
  const viewer = within(screen.getByRole('dialog'));
  const trigger = viewer.getByRole('button', { name: 'Открыть меню действий' });

  fireEvent.click(trigger);
  const menu = viewer.getByRole('menu');
  expect(menu).toHaveClass('bottom-0');
  const share = viewer.getByRole('menuitem', { name: 'Поделиться ссылкой' });
  expect(share).toHaveFocus();
  fireEvent.keyDown(share, { key: 'Escape' });
  expect(viewer.queryByRole('menu')).toBeNull();
  expect(trigger).toHaveFocus();
  expect(viewer.getByRole('img', { name: 'one.png' })).toBeTruthy();
});

test('uses the right-clicked tile for file actions', () => {
  const onDownload = jest.fn();
  render(
    <PhotoGallery
      photos={photos}
      getActions={(photo) => ({ onDownload: () => onDownload(photo.id) })}
    />,
  );
  fireEvent.contextMenu(screen.getByRole('button', { name: 'two.png' }), {
    clientX: 120,
    clientY: 100,
  });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Скачать файл' }));
  expect(onDownload).toHaveBeenCalledWith('two');
  expect(screen.queryByRole('dialog')).toBeNull();
});

function selectableGallery(
  run: (keys: string[]) => Promise<string[] | void>,
  undo?: (keys: string[]) => Promise<string[]>,
) {
  return render(
    <SelectableExplorer
      keys={photos.map(({ id }) => id)}
      operations={[{ kind: 'download', label: 'Скачать', run, undo }]}
    >
      {(wrap) => <PhotoGallery photos={photos} renderTile={(id, tile) => wrap(id, 'grid', tile)} />}
    </SelectableExplorer>,
  );
}

test('opens a photo outside selection and keeps viewer shortcuts local', () => {
  selectableGallery(jest.fn());
  fireEvent.click(screen.getByRole('button', { name: 'one.png' }), { detail: 1 });
  const viewer = screen.getByRole('dialog');
  fireEvent.keyDown(viewer, { key: 'a', ctrlKey: true });
  fireEvent.click(within(viewer).getByRole('button', { name: 'Закрыть' }));
  expect(screen.queryByText('Выбрано: 3')).toBeNull();
});

test('selects a range, keeps failed photos selected and undoes successful changes', async () => {
  useToastStore.setState({ toasts: [] });
  const run = jest.fn().mockResolvedValue(['one', 'three']);
  const undo = jest.fn().mockResolvedValue(['one', 'three']);
  selectableGallery(run, undo);
  fireEvent.click(screen.getByRole('button', { name: 'one.png' }), { detail: 1, ctrlKey: true });
  fireEvent.click(screen.getByRole('button', { name: 'three.png' }), { detail: 1, shiftKey: true });
  expect(screen.getByText('Выбрано: 3')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.contextMenu(screen.getByRole('button', { name: 'two.png' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Скачать' }));
  expect(run).toHaveBeenCalledWith(['one', 'two', 'three']);
  await screen.findByText('Выбрано: 1');
  await act(async () => useToastStore.getState().toasts[0].onAction?.());
  expect(undo).toHaveBeenCalledWith(['one', 'three']);
  fireEvent.keyDown(screen.getByRole('button', { name: 'two.png' }), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByText('Выбрано: 1')).toBeNull());
  useToastStore.setState({ toasts: [] });
});

test('selects photos by touch after a long press', () => {
  jest.useFakeTimers();
  try {
    selectableGallery(jest.fn());
    const photo = (name: string) => screen.getByRole('button', { name });
    const touch = (element: HTMLElement, type: string) => {
      fireEvent(
        element,
        Object.assign(new MouseEvent(type, { bubbles: true }), { pointerType: 'touch' }),
      );
    };
    touch(photo('one.png'), 'pointerdown');
    act(() => jest.advanceTimersByTime(510));
    touch(photo('one.png'), 'pointerup');
    fireEvent.click(photo('one.png'), { detail: 1 });
    touch(photo('two.png'), 'pointerdown');
    touch(photo('two.png'), 'pointerup');
    fireEvent.click(photo('two.png'), { detail: 1 });
    expect(screen.getByText('Выбрано: 2')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});

test.each([
  [300, 600],
  [900, 300],
])('preserves %s by %s in the collage', (width, height) => {
  render(<PhotoGallery photos={photos.slice(0, 1)} />);
  const tile = screen.getByRole('button', { name: 'one.png' });
  const image = within(tile).getByAltText('');
  Object.defineProperties(image, {
    naturalWidth: { value: width },
    naturalHeight: { value: height },
  });
  fireEvent.load(image);
  expect(tile.style.getPropertyValue('--ratio')).toBe(String(width / height));
});
