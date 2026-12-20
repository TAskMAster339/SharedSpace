import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import AudioWorkspacePage from './AudioWorkspacePage';

const mockNavigate = jest.fn();
jest.mock(
  'react-router-dom',
  () => ({
    useLocation: () => ({ state: { returnPath: '/files/music' } }),
    useNavigate: () => mockNavigate,
    Link: () => null,
  }),
  { virtual: true },
);
jest.mock('../components/SEOHead', () => () => null);

test('Escape leaves the player only after its dialog has closed', () => {
  render(
    <>
      <AudioWorkspacePage />
      <dialog open>Устройства</dialog>
    </>,
  );
  const dialog = screen.getByRole('dialog');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(mockNavigate).not.toHaveBeenCalled();
  dialog.removeAttribute('open');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(mockNavigate).toHaveBeenCalledWith('/files/music', { replace: true });
});
