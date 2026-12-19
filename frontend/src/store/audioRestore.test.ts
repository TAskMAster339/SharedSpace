import { waitFor } from '@testing-library/react';
import {
  bindAudioPlayer,
  rememberAudio,
  stopTrack,
  useAudioPlayback,
  queueOrder,
} from './audioPlaybackStore';
import { getFileContentUrl, getFileMetadata } from '../api/files';
import { ApiError } from '../api/client';
jest.mock('./authStore', () => ({
  useAuthStore: { getState: () => ({ user: { id: 'alice' }, accessToken: 'token' }) },
}));
jest.mock('../api/files', () => ({ getFileMetadata: jest.fn(), getFileContentUrl: jest.fn() }));
test('restores a private queue on pause, then drops revoked audio', async () => {
  const id = '21111111-2222-4333-8444-555555555555';
  const audio = document.createElement('audio');
  jest.spyOn(audio, 'pause').mockImplementation(() => {});
  jest.spyOn(audio, 'load').mockImplementation(() => {});
  bindAudioPlayer(audio);
  localStorage.setItem(
    'sharedspace-queue:alice',
    JSON.stringify({ id, position: 23, order: [id] }),
  );
  (getFileMetadata as jest.Mock)
    .mockResolvedValueOnce({ id, filename: 'test', mime_type: 'audio/mp3', directory_id: 'folder' })
    .mockRejectedValueOnce(new ApiError('revoked', 403));
  (getFileContentUrl as jest.Mock).mockResolvedValueOnce({ url: '/fresh-signed-url' });
  const close = rememberAudio('alice');
  await waitFor(() => expect(useAudioPlayback.getState().position).toBe(23));
  expect(audio.paused).toBe(true);
  expect(queueOrder()).toEqual([id]);
  expect(localStorage.getItem('sharedspace-queue:alice')).not.toContain('signed');
  window.dispatchEvent(new Event('directory-sync'));
  await waitFor(() => expect(useAudioPlayback.getState().track).toBeUndefined());
  expect(audio.hasAttribute('src')).toBe(false);
  expect(localStorage.getItem('sharedspace-queue:alice')).toBeNull();
  close();
  stopTrack();
  bindAudioPlayer(null);
});
