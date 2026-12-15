import { useEffect, useState } from 'react';
import { getDirectoryContents } from '../api/directories';
import { useDirectoryStore } from '../store/directoryStore';

interface Playlist {
  directoryId: string;
  clips: { id: string; filename: string }[];
  cursor?: string;
}

export function useVideoPlaylist(directoryId?: string, fileId?: string, token?: string | null) {
  const sort = useDirectoryStore((state) =>
    directoryId ? state.directorySorts[directoryId] : undefined,
  );
  const [playlist, setPlaylist] = useState<Playlist>();
  const current = playlist?.directoryId === directoryId ? playlist : undefined;
  const index = fileId ? (current?.clips.findIndex((c) => c.id === fileId) ?? -1) : -1;
  useEffect(() => {
    if (!directoryId || !fileId || !token) return;
    if (current && (!current.cursor || (index >= 0 && index + 1 < current.clips.length))) return;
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
        const clips = new Map(current?.clips.map((c) => [c.id, c]));
        for (const file of result.files)
          if (file.mime_type.startsWith('video/')) clips.set(file.id, file);
        setPlaylist({ directoryId, clips: [...clips.values()], cursor: result.next_files_cursor });
      })
      .catch(() => {
        if (!controller.signal.aborted) setPlaylist({ directoryId, clips: current?.clips ?? [] });
      });
    return () => controller.abort();
  }, [directoryId, fileId, token, sort, current, index]);
  return current?.clips ?? [];
}
