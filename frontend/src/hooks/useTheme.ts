import { useLayoutEffect, useSyncExternalStore } from 'react';

type Theme = 'light' | 'dark';
export type ThemeChoice = Theme | 'system';
const query = '(prefers-color-scheme: dark)';
function choice(): ThemeChoice {
  const saved = localStorage.getItem('theme');
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}
function subscribe(notify: () => void) {
  const media = window.matchMedia?.(query);
  media?.addEventListener?.('change', notify);
  window.addEventListener('storage', notify);
  window.addEventListener('themechange', notify);
  return () => {
    media?.removeEventListener?.('change', notify);
    window.removeEventListener('storage', notify);
    window.removeEventListener('themechange', notify);
  };
}
export function resolveTheme(mode: ThemeChoice): Theme {
  return mode === 'system' ? (dark() ? 'dark' : 'light') : mode;
}
function dark() {
  return window.matchMedia?.(query).matches ?? false;
}
function setChoice(value: ThemeChoice) {
  localStorage.setItem('theme', value);
  window.dispatchEvent(new Event('themechange'));
}
export function useTheme() {
  const mode = useSyncExternalStore(subscribe, choice);
  const systemDark = useSyncExternalStore(subscribe, dark);
  const theme = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);
  return {
    mode,
    theme,
    setChoice,
    toggleTheme: () => setChoice(theme === 'dark' ? 'light' : 'dark'),
  };
}

function subscribeToRootTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

function readRootTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function useRootTheme() {
  return useSyncExternalStore(subscribeToRootTheme, readRootTheme);
}
