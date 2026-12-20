import { droppedFiles, hasFiles } from './droppedFiles';

test('takes each dropped file once and supports item-only transfers', () => {
  const files = [new File(['1'], 'one.txt'), new File(['2'], 'two.txt')];
  const items = files.map((file) => ({ kind: 'file', getAsFile: () => file }));
  for (const list of [files, []]) {
    const transfer = { items, files: list, types: [] } as unknown as DataTransfer;
    expect(hasFiles(transfer)).toBe(true);
    expect(droppedFiles(transfer)).toEqual(files);
  }
  expect(hasFiles({ types: ['text/plain'], items: [], files: [] } as unknown as DataTransfer)).toBe(
    false,
  );
});
