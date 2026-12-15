import { filterMediaFiles, mediaAccept } from './mediaUpload';
import { useToastStore } from '../hooks/useToast';
test('filters a mixed drop and reports skipped files', () => {
  const audio = new File(['a'], 'Song.MP3');
  const video = new File(['v'], 'Clip.webm');
  const list = [audio, video, new File(['x'], 'doc.txt')];
  expect(filterMediaFiles(list, 'audio')).toEqual([audio]);
  expect(filterMediaFiles(list, 'video')).toEqual([video]);
  expect(filterMediaFiles(list, 'general')).toEqual(list);
  expect(useToastStore.getState().toasts.length).toBeGreaterThan(0);
  expect(mediaAccept('video')).toContain('.mp4');
  expect(mediaAccept('audio')).not.toContain('.webm');
  expect(mediaAccept('general')).toBeUndefined();
});
