import { dropRejection } from './useExplorerDrag';
test('validates the whole sidebar selection before moving', () => {
  const video = { kind: 'file' as const, id: 'a', name: 'a.mp4', mime: 'video/mp4' };
  expect(dropRejection([video], 'audio', true)).toBe('Только аудиофайлы');
  const folder = { kind: 'directory' as const, id: 'p', name: 'Плейлист', purpose: 'video' };
  expect(dropRejection([folder], 'video')).toBeUndefined();
  expect(dropRejection([folder], 'video', true)).toBeTruthy();
  expect(dropRejection([folder], 'image')).toBeTruthy();
  const mixed = [video, { ...video, id: 'b', mime: 'audio/mpeg' }];
  expect(dropRejection([video], 'video')).toBeUndefined();
  expect(dropRejection(mixed, 'video')).toBeTruthy();
  expect(dropRejection(mixed, 'general')).toBeUndefined();
  expect(dropRejection([{ ...video, mime: 'image/svg+xml' }], 'image')).toBeTruthy();
});
