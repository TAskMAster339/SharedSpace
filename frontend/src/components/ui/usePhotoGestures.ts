import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';

interface Point {
  x: number;
  y: number;
}

interface Position extends Point {
  zoom: number;
}

const initialPosition: Position = { zoom: 1, x: 0, y: 0 };

function midpoint([a, b]: Point[]) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function distance([a, b]: Point[]) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function usePhotoGestures(onSwipe: (direction: number) => void, reveal: () => void) {
  const viewport = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<{ point: Point; position: Position; canSwipe: boolean }>();
  const pinch = useRef<{ center: Point; distance: number; position: Position }>();
  const current = useRef(initialPosition);
  const [position, setPosition] = useState(initialPosition);

  const update = useCallback((zoom: number, x: number, y: number) => {
    const frame = viewport.current;
    const photo = image.current;
    const maxX =
      frame && photo ? Math.max(0, (photo.offsetWidth * zoom - frame.clientWidth) / 2) : 0;
    const maxY =
      frame && photo ? Math.max(0, (photo.offsetHeight * zoom - frame.clientHeight) / 2) : 0;
    const next =
      zoom === 1
        ? initialPosition
        : {
            zoom,
            x: Math.max(-maxX, Math.min(maxX, x)),
            y: Math.max(-maxY, Math.min(maxY, y)),
          };
    current.current = next;
    setPosition(next);
  }, []);
  const reset = useCallback(() => update(1, 0, 0), [update]);

  useEffect(() => {
    const target = viewport.current;
    if (!target || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const { zoom, x, y } = current.current;
      update(zoom, x, y);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [update]);

  const setZoom = useCallback(
    (value: number, origin?: Point, center = origin, start = current.current) => {
      const zoom = Math.max(1, Math.min(4, value));
      const bounds = viewport.current?.getBoundingClientRect();
      const ratio = zoom / start.zoom;
      const x =
        bounds && origin && center
          ? center.x - origin.x + (origin.x - bounds.left - bounds.width / 2) * (1 - ratio)
          : 0;
      const y =
        bounds && origin && center
          ? center.y - origin.y + (origin.y - bounds.top - bounds.height / 2) * (1 - ratio)
          : 0;
      update(zoom, start.x * ratio + x, start.y * ratio + y);
    },
    [update],
  );

  useEffect(() => {
    const target = viewport.current;
    if (!target) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const delta = Math.max(-100, Math.min(100, event.deltaY));
      setZoom(current.current.zoom * Math.exp(-delta / 250), {
        x: event.clientX,
        y: event.clientY,
      });
    };
    target.addEventListener('wheel', onWheel, { passive: false });
    return () => target.removeEventListener('wheel', onWheel);
  }, [setZoom]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || pointers.current.size >= 2) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointers.current.size === 1) {
      drag.current = { point, position: current.current, canSwipe: event.pointerType !== 'mouse' };
    } else {
      const pair = Array.from(pointers.current.values());
      pinch.current = {
        center: midpoint(pair),
        distance: Math.max(1, distance(pair)),
        position: current.current,
      };
      drag.current = undefined;
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse') reveal();
    if (!pointers.current.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    if (pinch.current) {
      const pair = Array.from(pointers.current.values());
      const start = pinch.current;
      setZoom(
        (start.position.zoom * distance(pair)) / start.distance,
        start.center,
        midpoint(pair),
        start.position,
      );
    } else if (drag.current && current.current.zoom > 1) {
      const start = drag.current;
      update(
        start.position.zoom,
        start.position.x + point.x - start.point.x,
        start.position.y + point.y - start.point.y,
      );
    }
  };

  const end = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!pointers.current.delete(event.pointerId)) return;
    const start = drag.current;
    if (pinch.current) {
      pinch.current = undefined;
      const remaining = pointers.current.values().next().value;
      drag.current = remaining
        ? { point: remaining, position: current.current, canSwipe: false }
        : undefined;
      return;
    }
    drag.current = undefined;
    if (cancelled || !start) return;
    const x = event.clientX - start.point.x;
    const y = event.clientY - start.point.y;
    if (
      start.canSwipe &&
      current.current.zoom === 1 &&
      Math.abs(x) > 40 &&
      Math.abs(x) > Math.abs(y)
    ) {
      onSwipe(x < 0 ? 1 : -1);
    } else if (Math.hypot(x, y) < 10) {
      reveal();
    }
  };

  return {
    viewport,
    image,
    position,
    setZoom,
    reset,
    onPointerDown,
    onPointerMove,
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => end(event, false),
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => end(event, true),
  };
}
