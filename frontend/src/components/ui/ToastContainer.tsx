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

  React.useEffect(() => {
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
        className={`pointer-events-none fixed inset-x-0 top-[calc(var(--app-header-height)+env(safe-area-inset-top)+0.5rem)] bottom-auto z-[60] m-0 max-h-[min(50dvh,24rem)] w-full max-w-none flex-col gap-2 overflow-y-auto border-0 bg-transparent p-0 md:bottom-4 md:left-auto md:right-4 md:top-auto md:w-96 ${shown ? 'flex' : 'hidden'}`}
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
