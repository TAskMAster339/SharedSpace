import React from 'react';
import { Toast, ToastVariant } from './Toast';
import { useToastStore } from '../../hooks/useToast';
import { useAuthStore } from '../../store/authStore';
import { useUploadStore } from '../../store/uploadStore';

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
  const toastDesktopBottomPx = useToastStore((s) => s.toastDesktopBottomPx);

  const toastMobileBottomPx = useToastStore((state) => state.toastMobileBottomPx);
  const uploadsMinimized = useUploadStore((s) => s.isMinimized);
  const bottomClass = uploadsMinimized
    ? 'md:bottom-[max(var(--toast-desktop-bottom),4.25rem)]'
    : 'md:bottom-[var(--toast-desktop-bottom)]';

  const stack = React.useRef<ToastPopover>(null);
  const retained =
    lastUndo && !toasts.some((toast) => toast.id === lastUndo.id) ? lastUndo : undefined;
  const shown = toasts.length > 0 || !!retained;
  const [placement, setPlacement] = React.useState<{ top: number; left: number; width: number }>();
  const supportsPopover =
    typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;

  React.useEffect(() => {
    const element = stack.current;
    if (!element || !supportsPopover) return;
    if (shown && !element.matches(':popover-open')) element.showPopover();
    if (!shown && element.matches(':popover-open')) element.hidePopover();
  }, [shown, supportsPopover]);

  React.useLayoutEffect(() => {
    if (!shown) return;
    let frame = 0;
    function updatePlacement() {
      const area = document.querySelector<HTMLElement>(
        '[data-explorer-root], [data-explorer-page]',
      );
      const workspace = area?.closest('[data-explorer-workspace]');
      if (!area || !workspace) {
        setPlacement(undefined);
        return;
      }
      const bounds = area.getBoundingClientRect();
      const toolbar = area.querySelector<HTMLElement>('[data-explorer-toolbar-active]');
      const top = Math.min(
        window.innerHeight - 80,
        Math.max(72, (toolbar?.getBoundingClientRect().bottom ?? 64) + 8),
      );
      const left = Math.max(12, Math.round(toolbar?.getBoundingClientRect().left ?? bounds.left));
      const width = Math.min(420, Math.round(bounds.right - left), window.innerWidth - left - 12);
      setPlacement((previous) =>
        previous?.top === top && previous.left === left && previous.width === width
          ? previous
          : { top, left, width },
      );
    }
    function schedulePlacement() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updatePlacement);
    }
    updatePlacement();
    window.addEventListener('scroll', schedulePlacement, true);
    window.addEventListener('resize', schedulePlacement);
    const observer = new MutationObserver(schedulePlacement);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-explorer-toolbar-active'],
    });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', schedulePlacement, true);
      window.removeEventListener('resize', schedulePlacement);
    };
  }, [shown]);

  React.useLayoutEffect(() => {
    const element = stack.current;
    if (!element || !shown) return;
    const update = () => {
      const bounds = element.getBoundingClientRect();
      useToastStore
        .getState()
        .setToastDesktopTopOffsetPx(
          !placement && bounds.height ? Math.ceil(window.innerHeight - bounds.top + 12) : 0,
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
  }, [shown, toastDesktopBottomPx, uploadsMinimized, placement]);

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
        className={`pointer-events-none fixed m-0 max-w-none top-auto bottom-[var(--toast-mobile-bottom)] right-4 left-4 md:left-auto lg:right-6 z-[60] flex-col gap-2 md:w-96 border-0 bg-transparent p-0 max-h-[min(50dvh,24rem)] overflow-y-auto ${bottomClass} ${shown ? 'flex' : 'hidden'}`}
        style={
          {
            '--toast-mobile-bottom': `${toastMobileBottomPx + (uploadsMinimized ? 112 : 80)}px`,
            '--toast-desktop-bottom': `${toastDesktopBottomPx}px`,
            ...(placement && { ...placement, bottom: 'auto', right: 'auto' }),
          } as React.CSSProperties
        }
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
