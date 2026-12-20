import { waitFor } from '@testing-library/react';
import {
  bindAudioPlayer,
  suspendQueue,
  loadGroupTrack,
  playTrack,
  seekTrack,
  rememberAudio,
  resumeTrack,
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
  expect(audio.hasAttribute('src')).toBe(false);
  jest.spyOn(audio, 'play').mockResolvedValue(undefined);
  resumeTrack();
  expect(audio.getAttribute('src')).toBe('/fresh-signed-url');
  expect(audio.currentTime).toBe(23);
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

test('leaving a group restores the previous personal track without saving group media', async () => {
  const id = '21111111-2222-4333-8444-555555555555';
  const audio = document.createElement('audio');
  jest.spyOn(audio, 'pause').mockImplementation(() => {});
  jest.spyOn(audio, 'load').mockImplementation(() => {});
  bindAudioPlayer(audio);
  const close = rememberAudio('alice');
  playTrack({ id, name: 'Личный', src: '/mine' }, false, false);
  seekTrack(27);
  const restore = suspendQueue();
  loadGroupTrack({ id: 'group', name: 'Общий', src: '/together' });
  expect(useAudioPlayback.getState().track?.id).toBe('group');
  expect(JSON.parse(localStorage.getItem('sharedspace-queue:alice')!).id).toBe(id);
  (getFileMetadata as jest.Mock).mockResolvedValueOnce({
    id,
    filename: 'Личный',
    mime_type: 'audio/mp3',
    directory_id: 'folder',
  });
  (getFileContentUrl as jest.Mock).mockResolvedValueOnce({ url: '/new' });
  restore();
  await waitFor(() => expect(useAudioPlayback.getState().position).toBe(27));
  expect(useAudioPlayback.getState().track?.id).toBe(id);
  expect(audio.paused).toBe(true);
  close();
  stopTrack();
  bindAudioPlayer(null);
});
