import React, { useRef } from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useExplorerToolbarPosition } from './useExplorerToolbarPosition';

function Workspace({ player = true, toast = true }: { player?: boolean; toast?: boolean }) {
  const toolbar = useRef<HTMLDivElement>(null);
  const position = useExplorerToolbarPosition(toolbar, true);
  return (
    <section data-explorer-workspace aria-label="Рабочая область">
      <div ref={toolbar} />
      {player && <aside aria-label="Плеер" data-explorer-obstacle />}
      {toast && <aside aria-label="Уведомления" data-explorer-obstacle />}
      <nav aria-label="Навигация" data-explorer-obstacle />
      <output aria-label="Положение панели">{JSON.stringify(position)}</output>
    </section>
  );
}

const originalWidth = window.innerWidth;
const originalHeight = window.innerHeight;
afterEach(() => {
  window.innerWidth = originalWidth;
  window.innerHeight = originalHeight;
  jest.restoreAllMocks();
});

test('toolbar stays above bottom obstacles, ignores top notifications and follows mobile resize', async () => {
  window.innerWidth = 1280;
  window.innerHeight = 900;
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const mobile = window.innerWidth < 768;
    const name = this.getAttribute('aria-label');
    const rects: Record<string, number[]> = mobile
      ? {
          'Рабочая область': [0, 0, 390, 844],
          Плеер: [16, 700, 358, 52],
          Уведомления: [16, 80, 358, 80],
          Навигация: [16, 764, 358, 64],
        }
      : {
          'Рабочая область': [240, 64, 1040, 836],
          Плеер: [256, 760, 1008, 120],
          Уведомления: [880, 680, 384, 200],
        };
    const [left, top, width, height] = rects[name || ''] || [0, 0, 0, 0];
    return { left, top, width, height, right: left + width, bottom: top + height } as DOMRect;
  });
  const view = render(<Workspace />);
  const output = screen.getByLabelText('Положение панели');
  expect(JSON.parse(output.textContent || '{}')).toEqual({ left: 416, width: 672, bottom: 232 });
  view.rerender(<Workspace toast={false} />);
  await waitFor(() =>
    expect(JSON.parse(output.textContent || '{}')).toEqual({ left: 416, width: 672, bottom: 152 }),
  );
  window.innerWidth = 390;
  window.innerHeight = 844;
  view.rerender(<Workspace />);
  fireEvent.resize(window);
  await waitFor(() =>
    expect(JSON.parse(output.textContent || '{}')).toEqual({ left: 16, width: 358, bottom: 156 }),
  );
  view.rerender(<Workspace player={false} />);
  await waitFor(() =>
    expect(JSON.parse(output.textContent || '{}')).toEqual({ left: 16, width: 358, bottom: 92 }),
  );
});

test.each([
  { viewport: 390, content: 375 },
  { viewport: 390, content: 390 },
  { viewport: 740, content: 725 },
])(
  'mobile toolbar matches navigation edges at $viewport px with $content px available',
  ({ viewport, content }) => {
    window.innerWidth = viewport;
    window.innerHeight = 844;
    jest.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(content);
    jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const navigation = this.getAttribute('aria-label') === 'Навигация';
      const left = navigation ? 16 : 0;
      const top = navigation ? 764 : 0;
      const width = navigation ? content - 32 : content;
      const height = navigation ? 64 : 844;
      return { left, top, width, height, right: left + width, bottom: top + height } as DOMRect;
    });
    render(<Workspace player={false} toast={false} />);
    expect(JSON.parse(screen.getByLabelText('Положение панели').textContent || '{}')).toEqual({
      left: 16,
      width: content - 32,
      bottom: 92,
    });
  },
);
