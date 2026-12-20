import { renderHook, waitFor, act } from '@testing-library/react';
import { media } from '../api/media';
import { useProgress } from './useProgress';
jest.mock('../api/media', () => ({ media: jest.fn() }));
jest.mock('../store/authStore', () => ({
  useAuthStore: { getState: () => ({ user: { id: 'u' } }) },
}));
test('resume, seek backwards and clear on end with revisions', async () => {
  const api = media as jest.Mock;
  api
    .mockResolvedValueOnce({ Revision: 2, Position: 31 })
    .mockResolvedValueOnce({ Revision: 3 })
    .mockResolvedValueOnce({ Revision: 4 });
  const current = document.createElement('video');
  const ref = { current };
  const { result } = renderHook(() => useProgress(ref, 'f'));
  await waitFor(() => expect(result.current).toBe(31));
  await act(async () => {
    current.currentTime = 5;
    current.dispatchEvent(new Event('seeked'));
  });
  expect(api).toHaveBeenCalledWith('save', { File: 'f', Revision: 2, Position: 5 }, true);
  Object.defineProperty(current, 'ended', { value: true });
  await act(async () => {
    current.dispatchEvent(new Event('ended'));
  });
  expect(api).toHaveBeenCalledWith('save', { File: 'f', Revision: 3, Position: 0 }, true);
});
