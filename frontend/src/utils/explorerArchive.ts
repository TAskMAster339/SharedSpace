import { zipSync } from 'fflate';
import { getDirectoryContents } from '../api/directories';
import { getFileContentUrl } from '../api/files';
import type { ExplorerEntry } from './explorerBatch';

const maxEntries = 65_535;
const maxBytes = 256 * 1024 * 1024;
const sizeError = () => new Error('Архив превышает 256 МиБ. Скачайте элементы по частям.');

export function saveExplorerDownload(blob: Blob, name: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadExplorerArchive(
  token: string,
  entries: ExplorerEntry[],
  signal: AbortSignal,
) {
  return downloadArchive(entries, signal, {
    list: (id, filesCursor, dirsCursor) =>
      getDirectoryContents(
        token,
        id,
        {
          files_limit: 100,
          dirs_limit: 100,
          files_cursor: filesCursor,
          dirs_cursor: dirsCursor,
        },
        signal,
      ),
    url: async (entry) => (await getFileContentUrl(token, entry.id, signal)).url,
  });
}

export async function downloadArchive(
  entries: ExplorerEntry[],
  signal: AbortSignal,
  source: {
    list: (
      id: string,
      filesCursor?: string,
      dirsCursor?: string,
    ) => Promise<{
      subdirectories: { id: string; name: string }[];
      files: { id: string; filename: string; size: number; url?: string }[];
      next_dirs_cursor?: string;
      next_files_cursor?: string;
    }>;
    url: (entry: ExplorerEntry) => Promise<string>;
  },
) {
  const paths = new Set<string>();
  const archive: Record<string, Uint8Array> = Object.create(null);
  const queue = entries.map((entry) => ({ entry, parent: '' }));
  let total = 0;

  for (let index = 0; index < queue.length; index++) {
    signal.throwIfAborted();
    if (queue.length > maxEntries) throw new Error('Слишком много элементов для одного архива.');
    const { entry, parent } = queue[index];
    const safe =
      Array.from(entry.name, (character) =>
        character.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(character) ? '_' : character,
      )
        .join('')
        .replace(/[. ]+$/, '') || 'Без имени';
    const dot = safe.lastIndexOf('.');
    const extension = entry.kind === 'file' && dot > 0 ? dot : safe.length;
    let path = parent + safe;
    for (let suffix = 2; paths.has(path.toLowerCase()); suffix++) {
      path = parent + safe.slice(0, extension) + ' (' + suffix + ')' + safe.slice(extension);
    }
    paths.add(path.toLowerCase());

    if (entry.kind === 'directory') {
      archive[path + '/'] = new Uint8Array();
      let filesCursor: string | undefined;
      let dirsCursor: string | undefined;
      let first = true;
      do {
        signal.throwIfAborted();
        const contents = await source.list(entry.id, filesCursor, dirsCursor);
        if (first || dirsCursor) {
          for (const folder of contents.subdirectories) {
            queue.push({
              entry: { id: folder.id, name: folder.name, kind: 'directory' },
              parent: path + '/',
            });
          }
        }
        if (first || filesCursor) {
          for (const file of contents.files) {
            queue.push({
              entry: {
                id: file.id,
                name: file.filename,
                kind: 'file',
                size: file.size,
                url: file.url,
              },
              parent: path + '/',
            });
          }
        }
        dirsCursor = first || dirsCursor ? contents.next_dirs_cursor : undefined;
        filesCursor = first || filesCursor ? contents.next_files_cursor : undefined;
        first = false;
      } while (dirsCursor || filesCursor);
      continue;
    }

    if (total + (entry.size ?? 0) > maxBytes) throw sizeError();
    const url = await source.url(entry);
    const response = await fetch(url, { signal });
    if (!response.ok || !response.body) throw new Error('Не удалось скачать «' + entry.name + '»');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const result = await reader.read();
        if (result.done) break;
        size += result.value.length;
        if (total + size > maxBytes) throw sizeError();
        chunks.push(result.value);
      }
    } finally {
      await reader.cancel();
      reader.releaseLock();
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    total += size;
    archive[path] = bytes;
  }
  signal.throwIfAborted();
  const zipped = zipSync(archive, { level: 0 });
  saveExplorerDownload(
    new Blob([zipped.buffer as ArrayBuffer], { type: 'application/zip' }),
    'SharedSpace.zip',
  );
}
