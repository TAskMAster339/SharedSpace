import { getFavorites } from '../api/favorites';
import { useEffect, useState } from 'react';
import { getDirectoryContents } from '../api/directories';
import { useDirectoryStore } from '../store/directoryStore';

interface Playlist {
  directoryId: string;
  clips: { id: string; filename: string }[];
  cursor?: string;
}

export function useVideoPlaylist(
  directoryId?: string,
  fileId?: string,
  token?: string | null,
  revision = 0,
) {
  const sort = useDirectoryStore((state) =>
    directoryId ? state.directorySorts[directoryId] : undefined,
  );
  const [playlist, setPlaylist] = useState<Playlist>();
  const [liveRevision, bump] = useState(0);
  useEffect(() => {
    const refresh = () => {
      setPlaylist(undefined);
      bump((n) => n + 1);
    };
    window.addEventListener('directory-sync', refresh);
    return () => window.removeEventListener('directory-sync', refresh);
  }, []);
  const current = playlist?.directoryId === directoryId ? playlist : undefined;
  const index = fileId ? (current?.clips.findIndex((c) => c.id === fileId) ?? -1) : -1;
  useEffect(() => {
    if (!directoryId || directoryId === 'favorites' || !fileId || !token) return;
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
  useEffect(() => {
    if (directoryId !== 'favorites' || !token) return;
    let cancelled = false;
    async function load(access: string) {
      const clips: Playlist['clips'] = [];
      let cursor: string | undefined;
      do {
        const page = await getFavorites(access, { purpose: 'video', limit: 50, cursor });
        if (cancelled) return;
        clips.push(...page.favorites.filter((f) => f.mime_type.startsWith('video/')));
        cursor = page.next_cursor;
      } while (cursor);
      setPlaylist({ directoryId: 'favorites', clips });
    }
    void load(token).catch(() => {
      if (!cancelled) setPlaylist(undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [directoryId, token, revision, liveRevision]);
  return current?.clips ?? [];
}
