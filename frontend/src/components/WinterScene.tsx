import React, { useEffect, useSyncExternalStore } from 'react';

const snowKey = 'sharedspace-winter-motion';
function subscribe(notify: () => void) {
  window.addEventListener('storage', notify);
  window.addEventListener(snowKey, notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener(snowKey, notify);
  };
}
function enabled() {
  return localStorage.getItem(snowKey) !== 'off';
}
export function useWinterMotion() {
  const motion = useSyncExternalStore(subscribe, enabled);
  return [
    motion,
    () => {
      localStorage.setItem(snowKey, motion ? 'off' : 'on');
      window.dispatchEvent(new Event(snowKey));
    },
  ] as const;
}

export function WinterScene() {
  const [motion] = useWinterMotion();
  useEffect(() => {
    if (!motion) return;
    const root = document.documentElement;
    root.toggleAttribute('data-snowfall', true);
    function shed(event: MouseEvent) {
      const button =
        event.target instanceof Element && event.target.closest('button.snow-button:enabled');
      if (button && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
        button.setAttribute('data-shed', '');
    }
    function clear(event: AnimationEvent) {
      if (event.animationName === 'snow-return' && event.target instanceof Element)
        event.target.removeAttribute('data-shed');
    }
    document.addEventListener('click', shed, true);
    document.addEventListener('animationend', clear);
    return () => {
      root.removeAttribute('data-snowfall');
      document
        .querySelectorAll('[data-shed]')
        .forEach((button) => button.removeAttribute('data-shed'));
      document.removeEventListener('click', shed, true);
      document.removeEventListener('animationend', clear);
    };
  }, [motion]);
  return (
    <div aria-hidden="true" className="winter-scene">
      <div className="winter-forest" />
      <div className="winter-flakes" />
      <div className="winter-flakes winter-near" />
    </div>
  );
}
