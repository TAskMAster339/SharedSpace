import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DashboardMusic } from './DashboardMusic';
import { useDirectoryStore } from '../store/directoryStore';
import { getDirectoryContents } from '../api/directories';
import { getFileContentUrl } from '../api/files';
import { toggleTrack } from '../store/audioPlaybackStore';
import { useToastStore } from '../hooks/useToast';

jest.mock('react-router-dom', () => ({ Link: 'a' }), { virtual: true });
jest.mock('../api/directories', () => ({ getDirectoryContents: jest.fn() }));
jest.mock('../api/files', () => ({ getFileContentUrl: jest.fn() }));
jest.mock('../store/audioPlaybackStore', () => ({
  useAudioPlayback: () => undefined,
  toggleTrack: jest.fn(),
}));
beforeEach(() => {
  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  });
  useDirectoryStore.setState({ musicDirectoryId: 'root' });
  (getDirectoryContents as jest.Mock)
    .mockResolvedValueOnce({
      id: 'root',
      name: 'Музыка',
      files: [],
      subdirectories: [{ id: 'p', name: 'Jazz' }],
    })
    .mockResolvedValueOnce({
      id: 'p',
      name: 'Jazz',
      files: [{ id: 'a', filename: 'a.mp3', mime_type: 'audio/mpeg' }],
    });
});
test('starts a playlist track only after explicit play', async () => {
  (getFileContentUrl as jest.Mock).mockResolvedValue({ url: 'audio-url' });
  render(<DashboardMusic token="t" revision={0} />);
  await screen.findByText('a.mp3', { selector: 'a' });
  expect(toggleTrack).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText('Включить музыку'));
  await waitFor(() =>
    expect(toggleTrack).toHaveBeenCalledWith(
      expect.objectContaining({ directoryId: 'p', id: 'a', src: 'audio-url' }),
    ),
  );
});
test('playback errors allow retry', async () => {
  (getFileContentUrl as jest.Mock).mockRejectedValue(new Error());
  render(<DashboardMusic token="t" revision={0} />);
  fireEvent.click(await screen.findByLabelText('Включить музыку'));
  await waitFor(() => expect(useToastStore.getState().toasts.length).toBeGreaterThan(0));
  expect(screen.getByLabelText('Включить музыку')).toBeEnabled();
});

test('track picker uses the site menu and supports escape and selection', async () => {
  (getFileContentUrl as jest.Mock).mockResolvedValue({ url: 'audio-url' });
  render(<DashboardMusic token="t" revision={0} />);
  const toggle = await screen.findByLabelText('Треки и плейлисты');
  fireEvent.click(toggle);
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  expect(screen.queryByRole('menu')).toBeNull();
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole('menuitem', { name: 'a.mp3' }));
  await waitFor(() =>
    expect(toggleTrack).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' })),
  );
});

test('hides an empty library until tracks are available', async () => {
  (getDirectoryContents as jest.Mock)
    .mockReset()
    .mockResolvedValue({ id: 'root', name: 'Музыка', files: [], subdirectories: [] });
  const { container } = render(<DashboardMusic token="t" revision={0} />);
  await waitFor(() => expect(getDirectoryContents).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});
