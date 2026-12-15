import { useToastStore } from '../hooks/useToast';

const formats = {
  audio: ['mp3', 'aac', 'm4a', 'flac', 'wav', 'ogg', 'opus'],
  video: ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'ogv'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
};
type Purpose = keyof typeof formats | 'general';
export function mediaAccept(purpose?: Purpose) {
  if (!purpose || purpose === 'general') return undefined;
  return formats[purpose].map((ext) => '.' + ext).join(',');
}
export function filterMediaFiles(files: FileList | File[], purpose?: Purpose) {
  const list = Array.from(files);
  if (!purpose || purpose === 'general') return list;
  const allowed = list.filter((file) =>
    formats[purpose].includes(file.name.split('.').pop()?.toLowerCase() || ''),
  );
  if (allowed.length !== list.length)
    useToastStore
      .getState()
      .showToast(
        'Пропущено файлов: ' +
          (list.length - allowed.length) +
          '. Допустимые форматы: ' +
          formats[purpose].join(', '),
        'error',
      );
  return allowed;
}
