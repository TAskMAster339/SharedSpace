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
  fireEvent.click(viewer.getByRole('button', { name: 'Увеличить' }));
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

test('keeps the active photo and zoom when sharing', () => {
  const onShare = jest.fn();
  render(<PhotoGallery photos={photos} onShare={onShare} />);
  fireEvent.click(screen.getByRole('button', { name: 'two.png' }));
  const viewer = within(screen.getByRole('dialog'));
  fireEvent.click(viewer.getByRole('button', { name: 'Увеличить' }));
  fireEvent.click(viewer.getByRole('button', { name: 'Поделиться' }));
  expect(onShare).toHaveBeenCalledWith(photos[1]);
  expect(viewer.getByRole('img', { name: 'two.png' })).toBeTruthy();
  expect(viewer.getByText('150%')).toBeTruthy();
});
