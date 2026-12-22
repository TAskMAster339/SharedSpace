import React, { useEffect, useSyncExternalStore } from 'react';
import { snowBursts } from './snowfall';

const snowKey = 'sharedspace-winter-motion';
const preview = '.item-grid-preview, .item-list-thumbnail, .photo-gallery__tile';

function snowTarget(target: Element) {
  const control = target.closest(
    'button, a, summary, .snow-widget, [data-explorer-open], [data-explorer-item]',
  );
  if (!control || control.matches(':disabled')) return;
  if (control.matches('.snow-widget, .snow-button, ' + preview)) return control;
  return control.closest('.snow-button') ?? control.querySelector(preview);
}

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
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    root.toggleAttribute('data-snowfall', true);
    const bursts = snowBursts();
    function scatter(element: Element | null | undefined, pointer?: number) {
      if (!element || element.hasAttribute('data-shed')) return;
      bursts.release(element, pointer);
      element.setAttribute('data-shed', '');
    }
    function shed(event: MouseEvent) {
      if (reducedMotion?.matches || !(event.target instanceof Element) || event.button !== 0)
        return;
      scatter(snowTarget(event.target), event.detail ? event.clientX : undefined);
    }
    function clear(event: AnimationEvent) {
      if (event.animationName === 'snow-return' && event.target instanceof Element) {
        event.target.removeAttribute('data-shed');
        event.target.setAttribute('data-collected', '');
      }
    }
    function resetCaps() {
      bursts.reset();
      document
        .querySelectorAll('[data-shed]')
        .forEach((element) => element.removeAttribute('data-shed'));
    }
    const selection = new MutationObserver((changes) => {
      if (reducedMotion?.matches) return;
      for (const { target } of changes) {
        if (target instanceof Element && target.hasAttribute('data-explorer-selected'))
          scatter(target.querySelector(preview));
      }
    });
    selection.observe(root, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-explorer-selected'],
    });
    reducedMotion?.addEventListener?.('change', resetCaps);
    document.addEventListener('click', shed, true);
    document.addEventListener('animationend', clear);
    document.addEventListener('animationcancel', clear);
    return () => {
      selection.disconnect();
      root.removeAttribute('data-snowfall');
      resetCaps();
      reducedMotion?.removeEventListener?.('change', resetCaps);
      document.removeEventListener('click', shed, true);
      document.removeEventListener('animationend', clear);
      document.removeEventListener('animationcancel', clear);
      document
        .querySelectorAll('[data-collected]')
        .forEach((element) => element.removeAttribute('data-collected'));
    };
  }, [motion]);
  return (
    <div aria-hidden="true" className="winter-scene">
      <div className="winter-flakes winter-far" />
      <div className="winter-flakes" />
      <div className="winter-flakes winter-near" />
    </div>
  );
}
