/// <reference types="jest" />
import { act, renderHook, waitFor } from '@testing-library/react';
import { globalSearch, parseSearch, searchWithType, SearchResponse } from '../api/search';
import { useGlobalSearch } from './useGlobalSearch';
import { searchItem, searchResponse } from '../testUtils/searchFixtures';
jest.mock('../api/search', () => ({
  ...jest.requireActual('../api/search'),
  globalSearch: jest.fn(),
}));
jest.mock('../store/authStore', () => ({
  useAuthStore: (selector: (state: { accessToken: string }) => unknown) =>
    selector({ accessToken: 'token' }),
}));
const request = globalSearch as jest.MockedFunction<typeof globalSearch>;
beforeEach(() => request.mockReset());
test('prefix buttons preserve the query and recognize only complete flags', () => {
  expect(parseSearch('/F *.gif')).toEqual({ text: '*.gif', type: 'files' });
  expect(parseSearch('/folder')).toEqual({ text: '/folder', type: 'all' });
  expect(searchWithType('/f отчёт', 'directories')).toBe('/d отчёт');
  expect(searchWithType('/u alex', 'all')).toBe('alex');
});
test('does not request empty prefixes or a single character', async () => {
  const { rerender } = renderHook(({ q }) => useGlobalSearch(q, 2, 0), {
    initialProps: { q: '/f' },
  });
  rerender({ q: 'a' });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  expect(request).not.toHaveBeenCalled();
});
test('ignores a late response from a replaced query', async () => {
  let resolveOld!: (response: SearchResponse) => void;
  request
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValue(searchResponse({ query: 'new', files: { items: [searchItem('new')] } }));
  const { result, rerender } = renderHook(({ q }) => useGlobalSearch(q, 2, 0), {
    initialProps: { q: 'old' },
  });
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  const oldSignal = request.mock.calls[0][3];
  rerender({ q: 'new' });
  await waitFor(() => expect(result.current.data?.query).toBe('new'));
  await act(async () => {
    resolveOld(searchResponse({ query: 'old', files: { items: [searchItem('old')] } }));
  });
  expect(oldSignal?.aborted).toBe(true);
  expect(result.current.data?.files.items[0].id).toBe('new');
});
test('paginates one category without losing the others or double-loading', async () => {
  request.mockResolvedValueOnce(
    searchResponse({
      files: { items: [searchItem('f1')], next_cursor: 'next' },
      directories: { items: [searchItem('d1')] },
    }),
  );
  let resolveMore!: (value: SearchResponse) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveMore = resolve;
      }),
  );
  const { result } = renderHook(() => useGlobalSearch('report', 2, 0));
  await waitFor(() => expect(result.current.data?.files.next_cursor).toBe('next'));
  act(() => {
    void result.current.loadMore('files');
    void result.current.loadMore('files');
  });
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][2]).toEqual({ type: 'files', limit: 2, files_cursor: 'next' });
  await act(async () => {
    resolveMore(searchResponse({ files: { items: [searchItem('f1'), searchItem('f2')] } }));
  });
  expect(result.current.data?.files.items.map((item) => item.id)).toEqual(['f1', 'f2']);
  expect(result.current.data?.directories.items[0].id).toBe('d1');
});
test('keeps already-loaded data when a next page fails and can retry', async () => {
  request
    .mockResolvedValueOnce(
      searchResponse({ files: { items: [searchItem('f1')], next_cursor: 'next' } }),
    )
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(searchResponse({ files: { items: [searchItem('f2')] } }));
  const { result } = renderHook(() => useGlobalSearch('report', 2, 0));
  await waitFor(() => expect(result.current.data).not.toBeNull());
  await act(async () => {
    await result.current.loadMore('files');
  });
  expect(result.current.moreErrors.files).toBeTruthy();
  expect(result.current.data?.files.items[0].id).toBe('f1');
  await act(async () => {
    await result.current.loadMore('files');
  });
  expect(result.current.data?.files.items).toHaveLength(2);
});
