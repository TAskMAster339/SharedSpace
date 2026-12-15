import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { explorerKey, type ExplorerEntry } from '../utils/explorerBatch';

export function useExplorerDrag() {
  const cleanup = useRef<() => void>();
  const [preview, setPreview] = useState<{ x: number; y: number; label: string; state?: string }>();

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

    let reason: string | undefined;
    function feedback() {
      setPreview({
        x,
        y,
        label: reason || (target ? 'Можно перенести' : label),
        state: reason ? 'blocked' : target ? 'allowed' : undefined,
      });
    }
    function findTarget() {
      const candidate = document
        .elementFromPoint(x, y)
        ?.closest<HTMLElement>('[data-explorer-drop]');
      const key = candidate?.dataset.explorerItem;
      const purpose = candidate?.dataset.dropPurpose;
      const next = candidate && (!key || !excluded.has(key)) ? candidate : null;
      if (target === next) return;
      target?.removeAttribute('data-explorer-drop-active');
      target = next;
      reason = next && purpose ? dropRejection(entries, purpose, !key) : undefined;
      target?.setAttribute('data-explorer-drop-active', reason ? 'blocked' : 'allowed');
      feedback();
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
      feedback();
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
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', stop);
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('dragstart', preventNativeDrag, true);
      if (active)
        window.setTimeout(() => window.removeEventListener('click', suppressClick, true), 0);
      cleanup.current = undefined;
    }

    function cancel(event: PointerEvent) {
      if (event.pointerId === pointerId) stop();
    }
    function finish(up: PointerEvent) {
      if (up.pointerId !== pointerId) return;
      x = up.clientX;
      y = up.clientY;
      if (active) findTarget();
      const destination = reason ? undefined : target?.dataset.explorerDrop;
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
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', stop);
    window.addEventListener('keydown', escape, true);
    window.addEventListener('dragstart', preventNativeDrag, true);
  }

  return { startDrag, preview };
}

const restrictions: Record<string, string> = {
  video: 'Только видео',
  audio: 'Только аудиофайлы',
  image: 'Только JPG, PNG, GIF и WebP',
};
export function dropRejection(entries: ExplorerEntry[], purpose: string, sidebar = false) {
  for (const item of entries) {
    if (item.kind === 'directory') {
      if (sidebar) return 'Переносите только файлы';
      if ((item.purpose ?? 'general') !== purpose) return 'Несовместимый тип папки';
      continue;
    }
    if (purpose === 'general') continue;
    const supported =
      purpose === 'image'
        ? ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(item.mime || '')
        : item.mime?.startsWith(purpose + '/');
    if (!supported) return restrictions[purpose] || 'Неподходящий формат';
  }
  return undefined;
}
