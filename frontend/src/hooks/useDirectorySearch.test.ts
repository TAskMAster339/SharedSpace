import { act, renderHook } from '@testing-library/react';
import { filenameMatcher, useDirectoryQuery, useDirectorySearch } from './useDirectorySearch';
import { useExplorerSelection } from './useExplorerSelection';

test('matches literal filenames, file prefixes and masks only', () => {
  expect(filenameMatcher('Фото.')?.('моё фото.jpg')).toBe(true);
  expect(filenameMatcher('/f *-?.jpg')?.('Фото-1.JPG')).toBe(true);
  expect(filenameMatcher('/f *-?.jpg')?.('Фото-12.jpg')).toBe(false);
  expect(filenameMatcher('/d фото')).toBeUndefined();
  expect(filenameMatcher('/u фото')).toBeUndefined();
});

test('scopes matches to the directory and restores manual selection', () => {
  const files = [
    { id: 'a', filename: 'clip1.mp4' },
    { id: 'b', filename: 'clip2.mp4' },
  ];
  const { result } = renderHook(() => {
    const selection = useExplorerSelection('dir', ['file:a', 'file:b']);
    const key = useDirectorySearch('/dir', files, selection, undefined, async () => false, false);
    return { selection, key };
  });
  act(() => result.current.selection.replace(['file:b']));
  act(() => useDirectoryQuery.setState({ path: '/elsewhere', query: 'clip' }));
  expect(result.current.selection.selected.size).toBe(1);
  act(() => useDirectoryQuery.setState({ path: '/dir', query: 'clip1' }));
  expect(result.current.key).toBe('file:a');
  act(() => useDirectoryQuery.setState({ query: 'clip' }));
  expect([...result.current.selection.selected]).toEqual(['file:a', 'file:b']);
  act(() => useDirectoryQuery.setState({ query: '' }));
  expect([...result.current.selection.selected]).toEqual(['file:b']);
});
