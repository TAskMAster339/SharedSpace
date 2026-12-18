import { act, renderHook } from '@testing-library/react';
import { useTheme } from './useTheme';

test('follows OS changes until an explicit choice and restores system mode', () => {
  const media = new EventTarget();
  let dark = false;
  Object.defineProperty(media, 'matches', { get: () => dark });
  window.matchMedia = () => media as MediaQueryList;
  localStorage.removeItem('theme');
  const { result, unmount } = renderHook(useTheme);
  expect(result.current.mode).toBe('system');
  dark = true;
  act(() => {
    media.dispatchEvent(new Event('change'));
  });
  expect(document.documentElement.classList.contains('dark')).toBe(true);
  act(() => result.current.setChoice('light'));
  expect(result.current.theme).toBe('light');
  unmount();
  const view = renderHook(useTheme);
  expect(view.result.current.mode).toBe('light');
  act(() => view.result.current.setChoice('system'));
  expect(view.result.current.theme).toBe('dark');
  expect(localStorage.getItem('theme')).toBe('system');
});
