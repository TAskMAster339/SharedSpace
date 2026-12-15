import React, { useEffect, useState } from 'react';
import { ArrowUp, Film, Play } from 'lucide-react';
import { getDirectoryById, getDirectoryContents } from '../api/directories';
import { resolveDirectoryShareLink } from '../api/sharelinks';
import { useAuthStore } from '../store/authStore';
import { Clip } from './VideoDock';

export interface BrowseSource {
  path: string[];
  share?: string;
  password?: string;
  select: (id: string, path: string[]) => void;
}
interface Listing {
  name: string;
  parent?: string[];
  folders: { id: string; name: string }[];
  clips: Clip[];
}
export function PlaylistBrowser({ source }: { source: BrowseSource }) {
  const token = useAuthStore((s) => s.accessToken);
  const { share, password } = source;
  const [path, setPath] = useState(source.path);
  const [listing, setListing] = useState<Listing>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const current = source.path.join(',') === path.join(',');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    setListing(undefined);
    async function load() {
      const id = path[path.length - 1];
      if (!share && !token) throw new Error();
      const info = !share && token ? await getDirectoryById(token, id, signal) : undefined;
      const previous = path.length > 1 ? path.slice(0, -1) : undefined;
      const parent = share
        ? path.length
          ? path.slice(0, -1)
          : undefined
        : previous
          ? previous
          : info?.parent_id && !info.is_video_root && !info.shared_directory_id
            ? [info.parent_id]
            : undefined;
      const folders = new Map<string, { id: string; name: string }>();
      const clips = new Map<string, Clip>();
      let dirsCursor: string | undefined, filesCursor: string | undefined;
      do {
        const result = share
          ? await resolveDirectoryShareLink(
              share,
              { subDirId: id, dirsCursor, filesCursor },
              token,
              password,
              signal,
            )
          : await getDirectoryContents(
              token!,
              id,
              { dirs_cursor: dirsCursor, files_cursor: filesCursor },
              signal,
            );
        if (signal.aborted) return;
        if ((info?.purpose ?? ('purpose' in result ? result.purpose : undefined)) !== 'video')
          throw new Error();
        for (const child of result.subdirectories) folders.set(child.id, child);
        if (!current)
          for (const file of result.files)
            if (file.mime_type.startsWith('video/')) clips.set(file.id, file);
        setListing({
          name: result.name,
          parent,
          folders: [...folders.values()],
          clips: [...clips.values()],
        });
        const moreDirs = result.next_dirs_cursor;
        const moreFiles = !current ? result.next_files_cursor : undefined;
        if (!moreDirs && !moreFiles) break;
        if (moreDirs) dirsCursor = moreDirs;
        if (moreFiles) filesCursor = moreFiles;
      } while (!signal.aborted);
    }
    void load().catch(() => {
      if (!signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [path, token, password, share, current, attempt]);
  if (failed)
    return (
      <button
        className="mb-3 text-sm text-brand"
        onClick={() => {
          setPath(source.path);
          retry(attempt + 1);
        }}
      >
        Загрузить плейлисты заново
      </button>
    );
  if (!listing || (current && !listing.parent && !listing.folders.length)) return null;
  return (
    <section className="mb-4 space-y-1 text-sm text-theme-primary">
      <h2 className="truncate font-semibold">{current ? 'Плейлисты' : listing.name}</h2>
      <div className="max-h-60 overflow-y-auto [&_button]:flex [&_button]:w-full [&_button]:items-center [&_button]:gap-2 [&_button]:rounded-theme [&_button]:p-2 [&_button:hover]:bg-theme-hover [&_svg]:shrink-0 [&_svg]:text-brand">
        {listing.parent && (
          <button onClick={() => setPath(listing.parent!)}>
            <ArrowUp size={16} />
            На уровень выше
          </button>
        )}
        {listing.folders.map((folder) => (
          <button key={folder.id} onClick={() => setPath([...path, folder.id])}>
            <Film size={18} />
            <span className="truncate">{folder.name}</span>
          </button>
        ))}
        {listing.clips.map((clip) => (
          <button key={clip.id} onClick={() => source.select(clip.id, path)}>
            <Play size={16} />
            <span className="truncate">{clip.filename}</span>
          </button>
        ))}
        {!current && !listing.clips.length && !listing.folders.length && (
          <p className="p-2 text-theme-muted">Плейлист пуст</p>
        )}
      </div>
    </section>
  );
}
