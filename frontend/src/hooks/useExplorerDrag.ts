import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { explorerKey, type ExplorerEntry } from '../utils/explorerBatch';

export function useExplorerDrag() {
  const cleanup = useRef<() => void>();
  const [preview, setPreview] = useState<{ x: number; y: number; label: string }>();

  useEffect(() => () => cleanup.current?.(), []);

  function startDrag(
    event: ReactPointerEvent,
    entries: ExplorerEntry[],
    onDrop: (entries: ExplorerEntry[], destination: string) => void,
  ) {
    if (event.button !== 0 || event.pointerType !== 'mouse' || !entries.length) return;
    cleanup.current?.();

    const origin = { x: event.clientX, y: event.clientY };
    const excluded = new Set(entries.map(explorerKey));
    const label = entries.length === 1 ? entries[0].name : `Выбрано: ${entries.length}`;
    const pointerId = event.pointerId;
    let active = false;
    let frame = 0;
    let x = origin.x;
    let y = origin.y;
    let target: HTMLElement | null = null;

    function findTarget() {
      const candidate = document
        .elementFromPoint(x, y)
        ?.closest<HTMLElement>('[data-explorer-drop]');
      const key = candidate?.dataset.explorerItem;
      const purpose = candidate?.dataset.dropPurpose;
      const next = purpose
        ? acceptsSidebarDrop(entries, purpose)
          ? candidate
          : null
        : key && !excluded.has(key)
          ? candidate
          : null;
      if (target === next) return;
      target?.removeAttribute('data-explorer-drop-active');
      target = next;
      target?.setAttribute('data-explorer-drop-active', '');
    }

    function scroll() {
      const upperEdge = 128;
      const lowerEdge = window.innerHeight - 64;
      const speed = y < upperEdge ? y - upperEdge : Math.max(0, y - lowerEdge);
      if (speed) window.scrollBy(0, Math.max(-18, Math.min(18, speed / 4)));
      findTarget();
      frame = requestAnimationFrame(scroll);
    }

    function move(next: PointerEvent) {
      if (next.pointerId !== pointerId) return;
      x = next.clientX;
      y = next.clientY;
      if (!active && Math.hypot(x - origin.x, y - origin.y) < 6) return;
      if (!active) {
        active = true;
        window.addEventListener('click', suppressClick, true);
        frame = requestAnimationFrame(scroll);
      }
      next.preventDefault();
      setPreview({ x, y, label });
    }

    function suppressClick(click: MouseEvent) {
      click.preventDefault();
      click.stopImmediatePropagation();
    }

    function preventNativeDrag(drag: DragEvent) {
      drag.preventDefault();
    }

    function stop() {
      cancelAnimationFrame(frame);
      target?.removeAttribute('data-explorer-drop-active');
      setPreview(undefined);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('blur', stop);
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('dragstart', preventNativeDrag, true);
      if (active)
        window.setTimeout(() => window.removeEventListener('click', suppressClick, true), 0);
      cleanup.current = undefined;
    }

    function finish(up: PointerEvent) {
      if (up.pointerId !== pointerId) return;
      x = up.clientX;
      y = up.clientY;
      if (active) findTarget();
      const destination = target?.dataset.explorerDrop;
      stop();
      if (destination) onDrop(entries, destination);
    }

    function escape(key: KeyboardEvent) {
      if (key.key !== 'Escape') return;
      key.stopPropagation();
      stop();
    }

    cleanup.current = stop;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
    window.addEventListener('keydown', escape, true);
    window.addEventListener('dragstart', preventNativeDrag, true);
  }

  return { startDrag, preview };
}

export function acceptsSidebarDrop(entries: ExplorerEntry[], purpose: string) {
  return (
    entries.length > 0 &&
    entries.every(
      (item) =>
        item.kind === 'file' &&
        (purpose === 'general' ||
          (purpose === 'image'
            ? ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(item.mime || '')
            : item.mime?.startsWith(purpose + '/'))),
    )
  );
}
