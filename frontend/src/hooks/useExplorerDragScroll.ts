import { useEffect, useRef } from 'react';

export function useExplorerDragScroll() {
  const cleanup = useRef<() => void>();
  useEffect(() => () => cleanup.current?.(), []);

  return function startDragScroll() {
    cleanup.current?.();

    let frame = 0;
    let speed = 0;
    let lastDragOver = 0;

    function scroll(now: number) {
      frame = 0;
      if (!speed || now - lastDragOver > 500) return;
      window.scrollBy(0, speed);
      frame = requestAnimationFrame(scroll);
    }

    function onDragOver(event: DragEvent) {
      const edge = 72;
      const top = 64;
      const bottom = window.innerHeight;
      const proximity = Math.max(0, top + edge - event.clientY, event.clientY - bottom + edge);
      speed = Math.min(20, (proximity / edge) * 16);
      if (event.clientY < top + edge) speed *= -1;
      lastDragOver = performance.now();
      if (speed && !frame) frame = requestAnimationFrame(scroll);
    }

    function onWheel(event: WheelEvent) {
      if (!event.cancelable || event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      window.scrollBy(0, event.deltaY * unit);
    }

    function stop() {
      cancelAnimationFrame(frame);
      window.removeEventListener('dragover', onDragOver, true);
      window.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('dragend', stop, true);
      window.removeEventListener('drop', stop, true);
      window.removeEventListener('blur', stop);
      cleanup.current = undefined;
    }

    cleanup.current = stop;
    window.addEventListener('dragover', onDragOver, true);
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    window.addEventListener('dragend', stop, true);
    window.addEventListener('drop', stop, true);
    window.addEventListener('blur', stop);
  };
}
