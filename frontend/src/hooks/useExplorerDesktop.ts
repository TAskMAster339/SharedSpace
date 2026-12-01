import { useSyncExternalStore } from 'react';

const desktopQuery = '(min-width: 768px)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia?.(desktopQuery);
  if (!media) return () => undefined;
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function getSnapshot() {
  return window.matchMedia?.(desktopQuery)?.matches ?? window.innerWidth >= 768;
}

export function useExplorerDesktop() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
