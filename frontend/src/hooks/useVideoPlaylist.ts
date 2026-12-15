import { useEffect, useState } from 'react';
import { getDirectoryContents } from '../api/directories';
import { useDirectoryStore } from '../store/directoryStore';

interface Playlist {
  directoryId: string;
  ids: string[];
  cursor?: string;
}

export function useVideoPlaylist(directoryId?: string, fileId?: string, token?: string | null) {
  const sort = useDirectoryStore((state) =>
    directoryId ? state.directorySorts[directoryId] : undefined,
  );
  const [playlist, setPlaylist] = useState<Playlist>();
  const current = playlist?.directoryId === directoryId ? playlist : undefined;
  const index = fileId ? (current?.ids.indexOf(fileId) ?? -1) : -1;
  useEffect(() => {
    if (!directoryId || !fileId || !token) return;
    if (current && (!current.cursor || (index >= 0 && index + 1 < current.ids.length))) return;
    const controller = new AbortController();
    getDirectoryContents(
      token,
      directoryId,
      {
        files_limit: 50,
        files_cursor: current?.cursor,
        ...(sort?.field ? { sort_by: sort.field, order: sort.order } : {}),
      },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        const ids = new Set(current?.ids);
        for (const file of result.files) if (file.mime_type.startsWith('video/')) ids.add(file.id);
        setPlaylist({ directoryId, ids: [...ids], cursor: result.next_files_cursor });
      })
      .catch(() => {
        if (!controller.signal.aborted) setPlaylist({ directoryId, ids: current?.ids ?? [] });
      });
    return () => controller.abort();
  }, [directoryId, fileId, token, sort, current, index]);
  return index < 0 ? {} : { previous: current?.ids[index - 1], next: current?.ids[index + 1] };
}
