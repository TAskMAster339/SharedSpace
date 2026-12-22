import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ScrollToTopButton } from './ScrollToTopButton';
import { useToastStore } from '../hooks/useToast';

function rect(left: number, top: number, width: number, height: number) {
  return { left, top, width, height, right: left + width, bottom: top + height } as DOMRect;
}

function Scene({ panel }: { panel?: DOMRect }) {
  return (
    <>
      {panel && (
        <div
          data-explorer-toolbar-active
          data-bounds={JSON.stringify(panel)}
          style={{ top: panel.top }}
        />
      )}
      <ScrollToTopButton hasBottomNav hasMobilePlayer={false} />
    </>
  );
}

const originalWidth = window.innerWidth;
const originalHeight = window.innerHeight;
const originalScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY');
const originalMatchMedia = window.matchMedia;

beforeEach(() => {
  window.innerWidth = 390;
  window.innerHeight = 844;
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 400 });
  jest.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(2400);
  window.matchMedia = jest.fn().mockReturnValue({ matches: false });
  useToastStore.setState({ toastDesktopBottomPx: 16, toastDesktopTopOffsetPx: 0 });
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.hasAttribute('data-explorer-toolbar-active')) {
      return JSON.parse(this.getAttribute('data-bounds') || '{}');
    }
    if (this.getAttribute('aria-label') === 'Наверх') {
      return rect(window.innerWidth - (window.innerWidth < 768 ? 16 : 24) - 44, 700, 44, 44);
    }
    return rect(0, 0, 0, 0);
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  window.innerWidth = originalWidth;
  window.innerHeight = originalHeight;
  window.matchMedia = originalMatchMedia;
  if (originalScrollY) Object.defineProperty(window, 'scrollY', originalScrollY);
});

test.each([
  { width: 390, height: 844, panel: rect(16, 650, 358, 56), offset: 206 },
  { width: 1024, height: 900, panel: rect(300, 700, 672, 56), offset: 212 },
  { width: 1280, height: 900, panel: rect(400, 700, 672, 56), offset: 0 },
])(
  'clears the selection toolbar only when it intersects horizontally at $width px',
  ({ width, height, panel, offset }) => {
    window.innerWidth = width;
    window.innerHeight = height;
    render(<Scene panel={panel} />);
    expect(screen.getByRole('button', { name: 'Наверх' })).toHaveStyle({
      '--scroll-top-selection-bottom': `${offset}px`,
    });
  },
);

test('follows a moving selection toolbar and releases the clearance after deselection', async () => {
  const view = render(<Scene panel={rect(16, 650, 358, 56)} />);
  const button = screen.getByRole('button', { name: 'Наверх' });
  expect(button).toHaveClass('snow-button', 'fixed');
  expect(button).toHaveStyle({ '--scroll-top-selection-bottom': '206px' });
  view.rerender(<Scene panel={rect(16, 590, 358, 56)} />);
  await waitFor(() => expect(button).toHaveStyle({ '--scroll-top-selection-bottom': '266px' }));
  view.rerender(<Scene />);
  await waitFor(() => expect(button).toHaveStyle({ '--scroll-top-selection-bottom': '0px' }));
});

test.each([false, true])('preserves scroll visibility and reduced motion (%s)', (reducedMotion) => {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  window.matchMedia = jest.fn().mockReturnValue({ matches: reducedMotion });
  const scroll = jest.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  render(<Scene />);
  expect(screen.queryByRole('button', { name: 'Наверх' })).not.toBeInTheDocument();
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 400 });
  fireEvent.scroll(window);
  fireEvent.click(screen.getByRole('button', { name: 'Наверх' }));
  expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
});
