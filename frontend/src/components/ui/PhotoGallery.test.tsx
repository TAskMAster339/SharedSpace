/// <reference types="jest" />
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PhotoGallery } from './PhotoGallery';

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
