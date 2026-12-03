import { RefObject, useLayoutEffect, useState } from 'react';

type Position = { left: number; width: number; bottom: number };

export function useExplorerToolbarPosition(
  toolbar: RefObject<HTMLDivElement | null>,
  active: boolean,
) {
  const [position, setPosition] = useState<Position>();
  useLayoutEffect(() => {
    const element = toolbar.current;
    if (!active || !element) return;
    const workspace = element.closest<HTMLElement>('[data-explorer-workspace]');
    let frame = 0;
    const observed = new Set<Element>();
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
    function update() {
      const area = workspace?.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const leftEdge = Math.max(16, area?.left || 0);
      const rightEdge = Math.min(viewportWidth - 16, area?.right || viewportWidth);
      const maxWidth = window.innerWidth < 768 ? viewportWidth : 672;
      const width = Math.max(0, Math.min(maxWidth, rightEdge - leftEdge));
      const left = leftEdge + (rightEdge - leftEdge - width) / 2;
      let bottom = 16;
      document.querySelectorAll<HTMLElement>('[data-explorer-obstacle]').forEach((obstacle) => {
        if (!observed.has(obstacle)) {
          observer?.observe(obstacle);
          observed.add(obstacle);
        }
        const bounds = obstacle.getBoundingClientRect();
        if (
          bounds.height > 0 &&
          bounds.width > 0 &&
          bounds.top >= window.innerHeight / 2 &&
          bounds.top < window.innerHeight &&
          bounds.right > left &&
          bounds.left < left + width
        ) {
          bottom = Math.max(bottom, window.innerHeight - bounds.top + 12);
        }
      });
      setPosition((previous) =>
        previous?.left === left && previous.width === width && previous.bottom === bottom
          ? previous
          : { left, width, bottom },
      );
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    observer?.observe(document.documentElement);
    if (workspace) observer?.observe(workspace);
    observer?.observe(element);
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    update();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      mutations.disconnect();
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [active, toolbar]);
  return position;
}
