import { renderHook, waitFor } from '@testing-library/react';
import { getDirectoryContents } from '../api/directories';
import { useVideoPlaylist } from './useVideoPlaylist';
jest.mock('../api/directories');
const clip = (id: string) => ({ id, mime_type: 'video/webm' });
test('looks ahead across pages and keeps the previous video', async () => {
  const load = getDirectoryContents as jest.Mock;
  load
    .mockResolvedValueOnce({ files: [clip('a'), clip('b')], next_files_cursor: 'more' })
    .mockResolvedValueOnce({ files: [clip('c')] });
  const { result, rerender } = renderHook((id) => useVideoPlaylist('folder', id, 'token'), {
    initialProps: 'a',
  });
  await waitFor(() => expect(result.current[1]?.id).toBe('b'));
  expect(load).toHaveBeenCalledTimes(1);
  rerender('b');
  await waitFor(() => expect(result.current.map((c) => c.id)).toEqual(['a', 'b', 'c']));
  expect(load).toHaveBeenLastCalledWith(
    'token',
    'folder',
    expect.objectContaining({ files_cursor: 'more' }),
    expect.any(AbortSignal),
  );
});

jest.mock('../api/favorites');
test('the favorites queue includes video across folders and pages', async () => {
  const { getFavorites } = jest.requireMock('../api/favorites');
  getFavorites
    .mockResolvedValueOnce({
      favorites: [clip('x'), { id: 'audio', mime_type: 'audio/mp3' }],
      next_cursor: 'next',
    })
    .mockResolvedValueOnce({ favorites: [clip('y')] });
  const { result } = renderHook(() => useVideoPlaylist('favorites', 'x', 'token'));
  await waitFor(() => expect(result.current.map((c) => c.id)).toEqual(['x', 'y']));
  expect(getFavorites).toHaveBeenLastCalledWith(
    'token',
    expect.objectContaining({ purpose: 'video', cursor: 'next' }),
  );
});
