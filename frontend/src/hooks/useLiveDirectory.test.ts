import { act, renderHook } from '@testing-library/react';
import { getDirectoryContents } from '../api/directories';
import { readDirectoryWindow, signalDirectoryChange, useLiveDirectory } from './useLiveDirectory';
jest.mock('../api/directories');

test('refreshes independent file and folder cursors with the same sort', async () => {
  const get = getDirectoryContents as jest.Mock;
  get.mockResolvedValueOnce({
    files: [{ id: 'a' }, { id: 'b' }],
    subdirectories: [{ id: 'folder' }],
    next_files_cursor: 'next',
    next_dirs_cursor: 'later',
  });
  get.mockResolvedValueOnce({
    files: [{ id: 'c' }],
    subdirectories: [],
    next_files_cursor: 'more',
  });
  const signal = new AbortController().signal;
  const page = await readDirectoryWindow(
    'token',
    'folder',
    { sort_by: 'name', order: 'desc' },
    2,
    3,
    1,
    signal,
  );
  expect(get).toHaveBeenLastCalledWith(
    'token',
    'folder',
    expect.objectContaining({ files_cursor: 'next', sort_by: 'name', order: 'desc' }),
    signal,
  );
  expect(page.files.map((f) => f.id)).toEqual(['a', 'b', 'c']);
  expect(page.next_dirs_cursor).toBe('later');
  expect(page.next_files_cursor).toBe('more');
});
test('ignores other scopes, resyncs on reconnect and aborts on navigation', () => {
  jest.useFakeTimers();
  try {
    const load = jest.fn(async (signal: AbortSignal) => !signal.aborted);
    const { rerender } = renderHook((id: string) => useLiveDirectory(id, 'token', 'team', load), {
      initialProps: 'folder',
    });
    act(() => {
      signalDirectoryChange('personal');
      jest.advanceTimersByTime(200);
    });
    expect(load).not.toHaveBeenCalled();
    act(() => {
      signalDirectoryChange();
      jest.advanceTimersByTime(200);
    });
    expect(load).toHaveBeenCalledTimes(1);
    rerender('another');
    expect(load.mock.calls[0][0].aborted).toBe(true);
  } finally {
    jest.useRealTimers();
  }
});

test('keeps a selected item pushed onto the next page by a new file', async () => {
  const get = getDirectoryContents as jest.Mock;
  get.mockResolvedValueOnce({
    files: [{ id: 'new' }, { id: 'a' }],
    subdirectories: [],
    next_files_cursor: 'more',
  });
  get.mockResolvedValueOnce({ files: [{ id: 'b' }], subdirectories: [] });
  const page = await readDirectoryWindow(
    'token',
    'folder',
    {},
    2,
    2,
    0,
    new AbortController().signal,
    ['file:b'],
  );
  expect(page.files.map((f) => f.id)).toEqual(['new', 'a', 'b']);
});
