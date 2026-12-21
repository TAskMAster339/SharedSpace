import React from 'react';
import { TextDecoder, TextEncoder } from 'util';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { TextPreview } from './TextPreview';

const originalFetch = global.fetch;
const originalDecoder = global.TextDecoder;
beforeEach(() => {
  Object.assign(global, { TextDecoder, fetch: jest.fn() });
});
afterEach(() => {
  Object.assign(global, { TextDecoder: originalDecoder, fetch: originalFetch });
});

function stream(...parts: Uint8Array[]) {
  const read = async () => ({ done: !parts.length, value: parts.shift() });
  (global.fetch as jest.Mock).mockResolvedValue({
    ok: true,
    body: { getReader: () => ({ read }) },
  });
}
test('keeps UTF-8 punctuation across chunks and renders markup as literal text', async () => {
  const text = 'Фото — <button>Запустить</button>';
  const bytes = new TextEncoder().encode(text);
  stream(bytes.slice(0, 10), bytes.slice(10));
  render(<TextPreview filename="a.txt" url="/a" />);
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(screen.queryByRole('button')).toBeNull();
});
test('loads the remainder on request and cancels the stream on exit', async () => {
  stream(new Uint8Array(256 * 1024).fill(97), new TextEncoder().encode('конец'));
  const { unmount } = render(<TextPreview filename="log.txt" url="/log" />);
  const more = await screen.findByRole('button', { name: 'Показать ещё' });
  expect(screen.queryByText(/конец$/)).toBeNull();
  fireEvent.click(more);
  expect(await screen.findByText(/конец$/)).toBeInTheDocument();
  const signal = (global.fetch as jest.Mock).mock.calls[0][1].signal;
  unmount();
  expect(signal.aborted).toBe(true);
});
test('distinguishes an empty file from an expired link', async () => {
  stream();
  const { rerender } = render(<TextPreview filename="a.txt" url="/empty" />);
  expect(await screen.findByText('Файл пуст')).toBeInTheDocument();
  (global.fetch as jest.Mock).mockResolvedValue({ ok: false });
  rerender(<TextPreview filename="b.txt" url="/missing" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось прочитать файл');
});
