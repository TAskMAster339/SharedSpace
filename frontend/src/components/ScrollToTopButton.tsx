import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useToastStore } from '../hooks/useToast';

const SHOW_AFTER_PX = 300;
const FOOTER_BUFFER = 100;

export function ScrollToTopButton({
  hasBottomNav,
  hasMobilePlayer,
}: {
  hasBottomNav: boolean;
  hasMobilePlayer: boolean;
}) {
  const mobileBottom = hasMobilePlayer ? (hasBottomNav ? 160 : 96) : hasBottomNav ? 80 : 24;
  const playerOffset = useToastStore((state) => state.toastDesktopBottomPx);
  const toastOffset = useToastStore((state) => state.toastDesktopTopOffsetPx);
  const [visible, setVisible] = useState(false);
  const [nearBottom, setNearBottom] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [selectionOffset, setSelectionOffset] = useState(0);

  useLayoutEffect(() => {
    const element = button.current;
    if (!visible || !element) return;
    let frame = 0;
    let panels: HTMLElement[] = [];
    const sizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
    const styles = new MutationObserver(schedule);
    function update() {
      const current = Array.from(
        document.querySelectorAll<HTMLElement>('[data-explorer-toolbar-active]'),
      );
      if (
        current.length !== panels.length ||
        current.some((panel, index) => panel !== panels[index])
      ) {
        panels.forEach((panel) => sizes?.unobserve(panel));
        styles.disconnect();
        panels = current;
        panels.forEach((panel) => {
          sizes?.observe(panel);
          styles.observe(panel, {
            attributes: true,
            attributeFilter: ['style', 'class', 'data-explorer-toolbar-active'],
          });
        });
      }
      const bounds = element!.getBoundingClientRect();
      let offset = 0;
      for (const panel of panels) {
        const rect = panel.getBoundingClientRect();
        if (
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom > 0 &&
          rect.top < window.innerHeight &&
          rect.right > bounds.left - 12 &&
          rect.left < bounds.right + 12
        ) {
          offset = Math.max(offset, window.innerHeight - rect.top + 12);
        }
      }
      setSelectionOffset(offset);
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    sizes?.observe(element);
    sizes?.observe(document.documentElement);
    const children = new MutationObserver(schedule);
    children.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    update();
    return () => {
      cancelAnimationFrame(frame);
      sizes?.disconnect();
      styles.disconnect();
      children.disconnect();
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [visible]);

  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY;
      const viewport = window.innerHeight;
      const docHeight = document.documentElement.scrollHeight;
      setVisible(scrollY > SHOW_AFTER_PX);
      setNearBottom(scrollY + viewport >= docHeight - FOOTER_BUFFER);
    };

    handleScroll();

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  if (!visible) {
    return null;
  }

  return (
    <button
      ref={button}
      onClick={() =>
        window.scrollTo({
          top: 0,
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
        })
      }
      aria-label="Наверх"
      style={
        {
          '--scroll-top-mobile-bottom': `${mobileBottom}px`,
          '--scroll-top-selection-bottom': `${selectionOffset}px`,
          '--scroll-top-bottom': `${Math.max(nearBottom ? 96 : 24, playerOffset, toastOffset)}px`,
        } as React.CSSProperties
      }
      className={`snow-button fixed right-4 z-40 flex size-11 items-center justify-center rounded-theme bg-brand text-theme-on-brand shadow-theme-dropdown hover:bg-brand-hover ${selectionOffset ? 'motion-safe:transition-colors' : 'motion-safe:transition-[bottom,background-color]'} md:right-6 bottom-[max(var(--scroll-top-mobile-bottom),var(--scroll-top-selection-bottom))] md:bottom-[max(var(--scroll-top-bottom),var(--scroll-top-selection-bottom))]`}
    >
      <ArrowUp size={20} />
    </button>
  );
}
