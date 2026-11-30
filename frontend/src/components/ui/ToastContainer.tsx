import React from 'react';
import { createPortal } from 'react-dom';
import { Toast, ToastVariant } from './Toast';
import { useToastStore } from '../../hooks/useToast';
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
  const dialog = useToastStore((state) => state.dialogLayers[state.dialogLayers.length - 1]);
  const toasts = useToastStore((state) => state.toasts);
  const onRemove = useToastStore((state) => state.removeToast);
  const toastDesktopBottomPx = useToastStore((s) => s.toastDesktopBottomPx);

  const uploadsMinimized = useUploadStore((s) => s.isMinimized);
  const bottomClass = uploadsMinimized
    ? 'md:bottom-[max(var(--toast-desktop-bottom),4.25rem)]'
    : 'md:bottom-[var(--toast-desktop-bottom)]';

  const stack = React.useRef<ToastPopover>(null);
  const shown = toasts.length > 0;
  const supportsPopover =
    typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;

  React.useEffect(() => {
    const element = stack.current;
    if (!element || !supportsPopover) return;
    if (shown && !element.matches(':popover-open')) element.showPopover();
    if (!shown && element.matches(':popover-open')) element.hidePopover();
  }, [shown, supportsPopover, dialog]);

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
  }, [shown, toastDesktopBottomPx, uploadsMinimized, dialog]);

  const content = (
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
        className={`pointer-events-none fixed m-0 max-w-none top-20 md:top-auto right-4 left-4 md:left-auto lg:right-6 z-[60] flex-col gap-2 w-[calc(100%_-_2rem)] md:w-96 border-0 bg-transparent p-0 max-h-[min(50dvh,24rem)] overflow-y-auto ${bottomClass} ${shown ? 'flex' : 'hidden'}`}
        style={
          {
            '--toast-desktop-bottom': `${toastDesktopBottomPx}px`,
          } as React.CSSProperties
        }
      >
        {toasts.map((toast) => (
          <div className="pointer-events-auto shrink-0" key={toast.id}>
            <Toast
              message={toast.message}
              variant={toast.variant}
              onClose={() => onRemove(toast.id)}
              duration={5000}
              actionLabel={toast.actionLabel}
              onAction={toast.onAction}
            />
          </div>
        ))}
      </div>
    </>
  );
  return dialog ? createPortal(content, dialog) : content;
};
