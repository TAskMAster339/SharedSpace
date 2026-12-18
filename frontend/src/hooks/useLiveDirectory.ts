import { useEffect, useRef } from 'react';
import {
  DirectoryContents,
  DirectoryPaginationParams,
  getDirectoryContents,
} from '../api/directories';

export function signalDirectoryChange(scope?: string) {
  window.dispatchEvent(new CustomEvent('directory-sync', { detail: scope }));
}

export async function readDirectoryWindow(
  token: string,
  directory: string,
  sort: DirectoryPaginationParams,
  limit: number,
  fileCount: number,
  folderCount: number,
  signal: AbortSignal,
  keep: string[] = [],
): Promise<DirectoryContents> {
  const params = { ...sort, files_limit: limit, dirs_limit: limit };
  const first = await getDirectoryContents(token, directory, params, signal);
  const files = new Map(first.files.map((f) => [f.id, f]));
  const folders = new Map(first.subdirectories.map((d) => [d.id, d]));
  let fileCursor = first.next_files_cursor;
  let folderCursor = first.next_dirs_cursor;
  const pages = Math.ceil(Math.max(fileCount, folderCount) / limit);
  for (let page = 1; page <= pages; page++) {
    const moreFiles =
      fileCursor &&
      (page * limit < fileCount ||
        keep.some((key) => key.startsWith('file:') && !files.has(key.slice(5))));
    const moreFolders =
      folderCursor &&
      (page * limit < folderCount ||
        keep.some((key) => key.startsWith('directory:') && !folders.has(key.slice(10))));
    if (!moreFiles && !moreFolders) break;
    const next = await getDirectoryContents(
      token,
      directory,
      {
        ...params,
        files_cursor: moreFiles ? fileCursor : undefined,
        dirs_cursor: moreFolders ? folderCursor : undefined,
        files_limit: moreFiles ? limit : 1,
        dirs_limit: moreFolders ? limit : 1,
      },
      signal,
    );
    if (moreFiles) {
      next.files.forEach((f) => files.set(f.id, f));
      fileCursor = next.next_files_cursor;
    }
    if (moreFolders) {
      next.subdirectories.forEach((d) => folders.set(d.id, d));
      folderCursor = next.next_dirs_cursor;
    }
  }
  return {
    ...first,
    files: Array.from(files.values()),
    subdirectories: Array.from(folders.values()),
    next_files_cursor: fileCursor,
    next_dirs_cursor: folderCursor,
  };
}

export function useLiveDirectory(
  id: string | null | undefined,
  token: string | null,
  scope: string | undefined,
  refresh: (signal: AbortSignal) => Promise<boolean>,
) {
  const current = useRef({ scope, refresh });
  current.current = { scope, refresh };
  useEffect(() => {
    if (!id || !token) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let running = false;
    let dirty = false;
    let retry = 500;
    function schedule(delay: number) {
      dirty = true;
      if (running || timer !== undefined || controller.signal.aborted) return;
      timer = window.setTimeout(async () => {
        timer = undefined;
        running = true;
        dirty = false;
        let success = false;
        try {
          success = await current.current.refresh(controller.signal);
        } catch {
          retry = Math.min(15000, retry * 2);
        } finally {
          running = false;
          if (success) retry = 500;
          if (dirty || !success) schedule(dirty ? 120 : retry);
        }
      }, delay);
    }
    function changed(event: Event) {
      const target = (event as CustomEvent<string>).detail;
      if (!target || !current.current.scope || target === current.current.scope) schedule(120);
    }
    window.addEventListener('directory-sync', changed);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener('directory-sync', changed);
    };
  }, [id, token]);
}
