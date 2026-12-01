import React from 'react';
import { Toast, ToastVariant } from './Toast';
import { useToastStore } from '../../hooks/useToast';
import { useAuthStore } from '../../store/authStore';

export type { ToastVariant };

export interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
  actionLabel?: string;
  onAction?: () => void;
}

type ToastPopover = HTMLDivElement & {
  showPopover: () => void;
  hidePopover: () => void;
};

export const ToastContainer: React.FC = () => {
  const toasts = useToastStore((state) => state.toasts);
  const lastUndo = useToastStore((state) => state.lastUndo);
  const dismiss = useToastStore((state) => state.dismissToast);
  const runAction = useToastStore((state) => state.runAction);
  const userId = useAuthStore((state) => state.user?.id);
  const previousUser = React.useRef(userId);
  React.useEffect(() => {
    if (previousUser.current !== userId) useToastStore.setState({ lastUndo: undefined });
    previousUser.current = userId;
  }, [userId]);
  const onRemove = useToastStore((state) => state.removeToast);
  const stack = React.useRef<ToastPopover>(null);
  const retained =
    lastUndo && !toasts.some((toast) => toast.id === lastUndo.id) ? lastUndo : undefined;
  const shown = toasts.length > 0 || !!retained;
  const supportsPopover =
    typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;

  React.useLayoutEffect(() => {
    const element = stack.current;
    if (!element || !supportsPopover) return;
    if (shown && !element.matches(':popover-open')) element.showPopover();
    if (!shown && element.matches(':popover-open')) element.hidePopover();
  }, [shown, supportsPopover]);

  React.useLayoutEffect(() => {
    const element = stack.current;
    if (!element || !shown) return;
    const update = () => {
      const bounds = element.getBoundingClientRect();
      useToastStore
        .getState()
        .setToastDesktopTopOffsetPx(
          bounds.height ? Math.ceil(window.innerHeight - bounds.top + 12) : 0,
        );
    };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    observer?.observe(element);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
      useToastStore.getState().setToastDesktopTopOffsetPx(0);
    };
  }, [shown]);

  React.useLayoutEffect(() => {
    const element = stack.current;
    if (!element || !shown) return;
    const mobile = window.matchMedia('(width < 768px)');
    let frame = 0;
    let observedToolbar: HTMLElement | null = null;
    const sizeObserver =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }

    function update() {
      const toolbar = mobile.matches
        ? document.querySelector<HTMLElement>('[data-explorer-toolbar]')
        : null;
      if (toolbar !== observedToolbar) {
        if (observedToolbar) sizeObserver?.unobserve(observedToolbar);
        if (toolbar) sizeObserver?.observe(toolbar);
        observedToolbar = toolbar;
      }

      const bounds = toolbar?.getBoundingClientRect();
      if (bounds?.width) {
        element!.style.setProperty('--toast-left', `${bounds.left}px`);
        element!.style.setProperty(
          '--toast-right',
          `${document.documentElement.clientWidth - bounds.right}px`,
        );
      } else {
        element!.style.removeProperty('--toast-left');
        element!.style.removeProperty('--toast-right');
      }

      const gap = 8;
      const top = Number.parseFloat(window.getComputedStyle(element!).top);
      const overlaps =
        toolbar?.hasAttribute('data-explorer-toolbar-active') &&
        bounds &&
        bounds.bottom > top &&
        bounds.top < top + element!.offsetHeight + gap;
      const offset = overlaps ? Math.ceil(bounds.bottom + gap - top) : 0;
      element!.style.setProperty('--toast-selection-offset', `${offset}px`);
    }

    update();
    sizeObserver?.observe(element);
    const toolbarObserver = new MutationObserver(schedule);
    toolbarObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-explorer-toolbar-active'],
      childList: true,
      subtree: true,
    });
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      sizeObserver?.disconnect();
      toolbarObserver.disconnect();
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      element.style.removeProperty('--toast-selection-offset');
      element.style.removeProperty('--toast-left');
      element.style.removeProperty('--toast-right');
    };
  }, [shown]);

  return (
    <>
      <div className="sr-only" role="status" aria-relevant="additions">
        {toasts.map(({ id, message }) => (
          <span key={id}>{message}</span>
        ))}
      </div>
      <div
        ref={stack}
        {...(supportsPopover ? { popover: 'manual' } : {})}
        role="region"
        aria-label="Уведомления"
        className={`pointer-events-none fixed left-[var(--toast-left,1rem)] right-[var(--toast-right,1rem)] top-[calc(var(--app-header-height)+env(safe-area-inset-top)+0.5rem)] bottom-auto z-[60] m-0 mt-[var(--toast-selection-offset,0px)] max-h-[min(50dvh,24rem)] w-auto max-w-none flex-col gap-2 overflow-y-auto border-0 bg-transparent p-0 sm:left-[var(--toast-left,1.5rem)] sm:right-[var(--toast-right,1.5rem)] md:bottom-4 md:left-auto md:right-4 md:top-auto md:mt-0 md:w-96 ${shown ? 'flex' : 'hidden'}`}
      >
        {toasts.map((toast) => (
          <div className="pointer-events-auto shrink-0" key={toast.id}>
            <Toast
              message={toast.message}
              variant={toast.variant}
              onClose={() => onRemove(toast.id)}
              onDismiss={() => dismiss(toast.id)}
              duration={5000}
              actionLabel={toast.actionLabel}
              onAction={toast.onAction ? () => runAction(toast) : undefined}
            />
          </div>
        ))}
        {retained && (
          <div className="pointer-events-auto shrink-0" key={'retained:' + retained.id}>
            <Toast
              message={retained.message}
              variant={retained.variant}
              persistent
              actionLabel={retained.actionLabel}
              onAction={() => runAction(retained)}
              onDismiss={() => dismiss(retained.id)}
              onClose={() => dismiss(retained.id)}
            />
          </div>
        )}
      </div>
    </>
  );
};
