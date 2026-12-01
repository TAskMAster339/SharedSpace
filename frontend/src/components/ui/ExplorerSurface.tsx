import React, { useEffect, useRef, useState } from 'react';
import { useExplorerDesktop } from '../../hooks/useExplorerDesktop';

interface Props {
  children: React.ReactNode;
  selected: ReadonlySet<string>;
  onSelect: (key: string, range?: boolean, toggle?: boolean) => void;
  onClear: () => void;
  onSelectAll: () => void;
  onSelectBox: (keys: string[]) => void;
  disabled: boolean;
  onSelectionMenu?: (x: number, y: number) => void;
  onContextMenu?: React.MouseEventHandler<HTMLDivElement>;
}

type TouchSourceEvent = MouseEvent & {
  sourceCapabilities?: { firesTouchEvents: boolean } | null;
};

function isTouchEvent(event: MouseEvent) {
  return (
    (event as PointerEvent).pointerType === 'touch' ||
    (event as TouchSourceEvent).sourceCapabilities?.firesTouchEvents === true
  );
}

type Point = { x: number; y: number };
type Box = { left: number; top: number; width: number; height: number };

function isBackground(root: HTMLElement, target: EventTarget) {
  const element = target as HTMLElement;
  return (
    root.contains(element) &&
    !element.closest(
      '[data-explorer-item], [data-explorer-toolbar], button, input, a, textarea, select, [contenteditable], [role="menu"], [role="menuitem"], [role="dialog"]',
    )
  );
}

function itemKey(target: EventTarget) {
  return (target as HTMLElement).closest<HTMLElement>('[data-explorer-item]')?.dataset.explorerItem;
}

function itemLink(target: EventTarget) {
  const element = target as HTMLElement;
  if (
    element.closest(
      'button:not([data-explorer-open]):not([data-explorer-play]), input, [role="menuitem"]',
    )
  )
    return null;
  return (
    element.closest<HTMLElement>('a[href], [data-explorer-open]') ??
    element
      .closest('[data-explorer-item]')
      ?.querySelector<HTMLElement>('a[href], [data-explorer-open]')
  );
}

function adjacentItem(root: HTMLElement, current: HTMLElement | null, direction: string) {
  const elements = Array.from(root.querySelectorAll<HTMLElement>('[data-explorer-item]'));
  if (!current) return elements[0];
  const index = elements.indexOf(current);
  const step = direction === 'ArrowLeft' || direction === 'ArrowUp' ? -1 : 1;
  const horizontal = direction === 'ArrowLeft' || direction === 'ArrowRight';
  if (horizontal || current.dataset.explorerView !== 'grid') return elements[index + step];

  const bounds = current.getBoundingClientRect();
  const center = bounds.left + bounds.width / 2;
  const visualRows = elements
    .map((item) => ({ item, rect: item.getBoundingClientRect() }))
    .filter(({ rect }) =>
      step > 0 ? rect.top >= bounds.bottom - 1 : rect.bottom <= bounds.top + 1,
    )
    .sort((a, b) => step * (a.rect.top - b.rect.top));
  const nearest = visualRows[0];
  if (!nearest) return undefined;
  return visualRows
    .filter(({ rect }) => Math.abs(rect.top - nearest.rect.top) <= 1)
    .sort(
      (a, b) =>
        Math.abs(a.rect.left + a.rect.width / 2 - center) -
        Math.abs(b.rect.left + b.rect.width / 2 - center),
    )[0]?.item;
}

export function ExplorerSurface({
  children,
  selected,
  onSelect,
  onClear,
  onSelectAll,
  onSelectBox,
  disabled,
  onContextMenu,
  onSelectionMenu,
}: Props) {
  const hasSelection = selected.size > 0;
  const desktop = useExplorerDesktop();
  const hasGroup = selected.size >= (desktop ? 2 : 1);
  const touchStart = useRef<Point | undefined>(undefined);
  const touchTimer = useRef<number | undefined>(undefined);
  const touchClick = useRef(false);
  const held = useRef(false);
  const surface = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  const [box, setBox] = useState<Box>();

  function stopHold() {
    window.clearTimeout(touchTimer.current);
    touchStart.current = undefined;
  }

  useEffect(() => () => window.clearTimeout(touchTimer.current), []);

  const marquee = useRef({ onClear, onSelectBox, disabled });
  marquee.current = { onClear, onSelectBox, disabled };

  useEffect(() => {
    const root = surface.current;
    if (!root) return;
    const workspace = root.closest<HTMLElement>('[data-explorer-workspace]') ?? root;
    let origin: (Point & { pointerId: number }) | undefined;

    function pointerDown(event: PointerEvent) {
      if (event.pointerType !== 'mouse' || isTouchEvent(event)) return;
      dragged.current = false;
      if (
        marquee.current.disabled ||
        event.button !== 0 ||
        !isBackground(workspace, event.target!)
      ) {
        return;
      }
      origin = { x: event.clientX, y: event.clientY + window.scrollY, pointerId: event.pointerId };
      event.preventDefault();
    }

    function pointerMove(event: PointerEvent) {
      if (!origin || origin.pointerId !== event.pointerId) return;
      const y = origin.y - window.scrollY;
      if (!dragged.current && Math.hypot(event.clientX - origin.x, event.clientY - y) < 5) {
        return;
      }
      dragged.current = true;
      const left = Math.min(origin.x, event.clientX);
      const top = Math.min(y, event.clientY);
      const width = Math.abs(origin.x - event.clientX);
      const height = Math.abs(y - event.clientY);
      setBox({ left, top, width, height });
      const hits = Array.from(root!.querySelectorAll<HTMLElement>('[data-explorer-item]'))
        .filter((item) => {
          const rect = item.getBoundingClientRect();
          return (
            rect.left <= left + width &&
            rect.right >= left &&
            rect.top <= top + height &&
            rect.bottom >= top
          );
        })
        .map((item) => item.dataset.explorerItem!);
      marquee.current.onSelectBox(hits);
    }

    function cancel() {
      origin = undefined;
      setBox(undefined);
    }

    function pointerUp(event: PointerEvent) {
      if (!origin || origin.pointerId !== event.pointerId) return;
      cancel();
      if (!dragged.current) marquee.current.onClear();
      root!.focus({ preventScroll: true });
    }

    workspace.addEventListener('pointerdown', pointerDown, true);
    window.addEventListener('pointermove', pointerMove);
    window.addEventListener('pointerup', pointerUp);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    return () => {
      workspace.removeEventListener('pointerdown', pointerDown, true);
      window.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerup', pointerUp);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
    };
  }, []);

  return (
    <div
      ref={surface}
      className="relative flex flex-1 flex-col focus:outline-none [-webkit-touch-callout:none]"
      data-explorer-selecting={hasSelection || undefined}
      tabIndex={disabled ? undefined : -1}
      onContextMenu={onContextMenu}
      onPointerDownCapture={(event) => {
        if (event.pointerType === 'mouse' && !isTouchEvent(event.nativeEvent)) {
          touchClick.current = false;
          dragged.current = false;
        }
        if (event.pointerType === 'touch') {
          stopHold();
          touchClick.current = true;
          held.current = false;
          if (event.isPrimary === false) return;
        }
        if (disabled) return;
        const key = itemKey(event.target);
        const menuTrigger = (event.target as HTMLElement).closest('[data-explorer-item-menu]');
        if (event.pointerType !== 'touch' || !key || (!itemLink(event.target) && !menuTrigger)) {
          return;
        }
        event.stopPropagation();
        touchStart.current = { x: event.clientX, y: event.clientY };
        touchTimer.current = window.setTimeout(() => {
          held.current = true;
          onSelect(key, false, true);
        }, 500);
      }}
      onPointerMove={(event) => {
        const touch = touchStart.current;
        if (touch && Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 8) stopHold();
      }}
      onPointerUp={stopHold}
      onPointerCancel={stopHold}
      onContextMenuCapture={(event) => {
        if (!event.currentTarget.contains(event.target as Node)) return;
        const touch = isTouchEvent(event.nativeEvent) || touchClick.current;
        const key = itemKey(event.target);
        const groupMenu =
          !touch && hasGroup && key && selected.has(key) && !disabled && onSelectionMenu;
        if (!touch && !groupMenu) return;
        event.preventDefault();
        event.stopPropagation();
        if (groupMenu) groupMenu(event.clientX, event.clientY);
      }}
      onClickCapture={(event) => {
        if (dragged.current && event.detail > 0) {
          dragged.current = false;
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (
          held.current &&
          (isTouchEvent(event.nativeEvent) || (touchClick.current && event.detail > 0))
        ) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        const key = itemKey(event.target);
        if (!key) {
          if (!disabled && isBackground(event.currentTarget, event.target)) {
            onClear();
            event.currentTarget.focus({ preventScroll: true });
          }
          return;
        }
        const touch = touchClick.current || isTouchEvent(event.nativeEvent);
        if (
          touch &&
          hasSelection &&
          (event.target as HTMLElement).closest('[data-explorer-item-menu]')
        ) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        const link = itemLink(event.target);
        if (!link) return;
        if (event.detail === 0) {
          if (disabled) {
            event.preventDefault();
            event.stopPropagation();
          }
          return;
        }
        const playback = (event.target as HTMLElement).closest('[data-explorer-play]');
        if (playback && !disabled && !(touch && (held.current || hasSelection))) return;
        if (
          !disabled &&
          !touch &&
          !hasSelection &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          link.hasAttribute('data-explorer-open-on-click')
        ) {
          return;
        }
        if (touch && !held.current && !hasSelection && !disabled) {
          if (!link.contains(event.target as Node)) link.click();
          return;
        }
        if (
          !disabled &&
          !touch &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          selected.size === 1 &&
          selected.has(key)
        ) {
          if (!link.contains(event.target as Node)) {
            event.preventDefault();
            link.click();
          }
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (disabled || (touch && held.current)) return;
        if (!touch) link.focus({ preventScroll: true });
        onSelect(key, event.shiftKey, touch || event.ctrlKey || event.metaKey);
      }}
      onKeyDown={(event) => {
        if (
          disabled ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          !event.currentTarget.contains(event.target as Node) ||
          (event.target as HTMLElement).closest(
            'input, textarea, select, [contenteditable], dialog, [role="dialog"], [role="menu"]',
          )
        ) {
          return;
        }
        const key = itemKey(event.target);
        if (
          (event.ctrlKey || event.metaKey) &&
          !event.shiftKey &&
          !event.altKey &&
          (event.code === 'KeyA' || ['a', 'ф'].includes(event.key.toLowerCase()))
        ) {
          event.preventDefault();
          onSelectAll();
        } else if (
          ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          (event.target === event.currentTarget ||
            (event.target as HTMLElement).matches('[data-explorer-background]') ||
            (key && itemLink(event.target)))
        ) {
          const current =
            (event.target as HTMLElement).closest<HTMLElement>('[data-explorer-item]') ??
            event.currentTarget.querySelector<HTMLElement>('[data-explorer-focused]');
          const next = adjacentItem(event.currentTarget, current, event.key);
          event.preventDefault();
          if (!next?.dataset.explorerItem) return;
          onSelect(next.dataset.explorerItem, event.shiftKey);
          itemLink(next)?.focus({ preventScroll: true });
          next.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        } else if (event.key === 'Escape' && hasSelection && !event.defaultPrevented) {
          onClear();
        } else if (
          event.key === ' ' &&
          key &&
          itemLink(event.target) &&
          !(event.target as HTMLElement).closest('[data-explorer-play]')
        ) {
          event.preventDefault();
          onSelect(key, event.shiftKey, !event.shiftKey || event.ctrlKey || event.metaKey);
        }
      }}
    >
      {children}
      {box && (
        <div
          aria-hidden
          data-testid="explorer-marquee"
          className="explorer-marquee pointer-events-none fixed z-40"
          style={box}
        />
      )}
    </div>
  );
}
