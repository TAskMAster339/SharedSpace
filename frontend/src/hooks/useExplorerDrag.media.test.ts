import { acceptsSidebarDrop } from './useExplorerDrag';
test('validates the whole sidebar selection before moving', () => {
  const video = { kind: 'file' as const, id: 'a', name: 'a.mp4', mime: 'video/mp4' };
  const mixed = [video, { ...video, id: 'b', mime: 'audio/mpeg' }];
  expect(acceptsSidebarDrop([video], 'video')).toBe(true);
  expect(acceptsSidebarDrop(mixed, 'video')).toBe(false);
  expect(acceptsSidebarDrop(mixed, 'general')).toBe(true);
  expect(acceptsSidebarDrop([{ ...video, mime: 'image/svg+xml' }], 'image')).toBe(false);
});
