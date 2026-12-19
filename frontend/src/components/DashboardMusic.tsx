import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Music2, Pause, Play, SkipBack, SkipForward, ListMusic } from 'lucide-react';
import { DirectoryContents, getDirectoryContents, File } from '../api/directories';
import { getFileContentUrl } from '../api/files';
import { useDirectoryStore } from '../store/directoryStore';
import { useToastStore } from '../hooks/useToast';
import {
  advanceTrack,
  seekTrack,
  toggleTrack,
  useAudioPlayback,
} from '../store/audioPlaybackStore';
import { PlaybackSlider, formatPlaybackTime } from './ui/PlaybackSlider';
import { Card } from './ui/Card';

const control =
  'grid size-10 shrink-0 place-items-center rounded-theme text-theme-secondary transition-colors hover:bg-theme-hover hover:text-brand disabled:opacity-40';
const tracks = (dir?: DirectoryContents) =>
  dir?.files.filter((f) => f.mime_type.startsWith('audio/')) ?? [];

export function DashboardMusic({ token, revision }: { token: string; revision: number }) {
  const root = useDirectoryStore((s) => s.musicDirectoryId);
  const active = useAudioPlayback((s) => s.track);
  const current = active?.publicPath ? undefined : active;
  const playing = useAudioPlayback((s) => s.playing);
  const duration = useAudioPlayback((s) => s.duration);
  const position = useAudioPlayback((s) => s.position);
  const [library, setLibrary] = useState<DirectoryContents>();
  const [folder, setFolder] = useState<DirectoryContents>();
  const [selection, select] = useState('');
  const [error, setError] = useState(false);
  const [retry, reload] = useState(0);
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController>();
  useEffect(() => () => request.current?.abort(), [token]);
  useEffect(() => {
    if (!root) return;
    const c = new AbortController();
    const load = async () => {
      const contents = await getDirectoryContents(
        token,
        root,
        { files_limit: 50, dirs_limit: 50 },
        c.signal,
      );
      if (c.signal.aborted) return;
      setLibrary(contents);
      const playlist =
        contents.subdirectories.find((d) => d.id === selection) ??
        (!selection && !tracks(contents).length
          ? contents.subdirectories.find((d) => d.files_count !== 0)
          : undefined);
      const result = playlist
        ? await getDirectoryContents(token, playlist.id, { files_limit: 50 }, c.signal)
        : contents;
      if (c.signal.aborted) return;
      setFolder(result);
      setError(false);
    };
    load().catch(() => {
      if (!c.signal.aborted) {
        setFolder(undefined);
        setError(true);
      }
    });
    return () => c.abort();
  }, [root, selection, token, revision, retry]);
  const files = tracks(folder);
  const first = files[0];
  const start = async (file: File) => {
    if (!folder) return;
    if (file.id === current?.id) {
      toggleTrack();
      return;
    }
    request.current?.abort();
    const c = new AbortController();
    request.current = c;
    setPending(true);
    try {
      const { url } = await getFileContentUrl(token, file.id, c.signal);
      if (!c.signal.aborted)
        toggleTrack({
          id: file.id,
          name: file.filename,
          src: url,
          directoryId: folder.id,
          collection: folder.name,
          cover: file.cover_url ?? folder.cover_url,
        });
    } catch {
      if (!c.signal.aborted)
        useToastStore.getState().showToast('Не удалось запустить трек', 'error');
    } finally {
      if (!c.signal.aborted) setPending(false);
    }
  };
  if (!root && !current) return null;
  const cover = current?.cover ?? (!current ? first?.cover_url : undefined);
  const name = current?.name ?? first?.filename;
  return (
    <Card className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <Link
        aria-label="Открыть музыку"
        to={root ? '/directories/' + root : '/player'}
        className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-theme bg-brand-light text-brand"
      >
        {cover ? (
          <img className="size-full object-cover" alt="" src={cover} />
        ) : (
          <Music2 size={22} />
        )}
      </Link>
      <div className="min-w-0 flex-1 sm:basis-28">
        <Link
          className="block truncate text-sm font-medium hover:text-brand"
          to={current ? '/player' : '/directories/' + root}
        >
          {name || 'Музыка'}
        </Link>
        <div className="text-xs text-theme-secondary [overflow-wrap:anywhere]">
          {error ? (
            <button className="text-brand" onClick={() => reload((v) => v + 1)}>
              Обновить музыку
            </button>
          ) : (
            current?.collection ||
            (first ? folder?.name : folder ? 'Добавьте треки в «Музыку»' : 'Загрузка…')
          )}
        </div>
      </div>
      {name && (
        <div className="order-1 flex basis-full items-center justify-center gap-2 sm:order-none sm:basis-auto sm:gap-1">
          <button
            className={control}
            disabled={!current || pending}
            aria-label="Предыдущий трек"
            onClick={() => void advanceTrack(-1)}
          >
            <SkipBack size={18} />
          </button>
          <button
            className="grid size-10 place-items-center rounded-full bg-brand text-theme-on-brand hover:bg-brand-hover disabled:opacity-50"
            aria-label={current && playing ? 'Приостановить музыку' : 'Включить музыку'}
            disabled={pending}
            onClick={() => (current ? toggleTrack() : first && void start(first))}
          >
            {current && playing ? (
              <Pause size={18} fill="currentColor" />
            ) : (
              <Play size={18} fill="currentColor" />
            )}
          </button>
          <button
            className={control}
            disabled={!current || pending}
            aria-label="Следующий трек"
            onClick={() => void advanceTrack(1)}
          >
            <SkipForward size={18} />
          </button>
        </div>
      )}
      {name && (
        <div className="order-2 flex min-w-0 basis-full items-center gap-2 text-xs tabular-nums text-theme-secondary sm:order-none sm:flex-1 sm:basis-40">
          {formatPlaybackTime(current ? position : 0)}
          <PlaybackSlider
            aria-label="Позиция трека"
            disabled={!current || !duration}
            value={current ? position : 0}
            max={current && duration ? duration : 1}
            onChange={(e) => seekTrack(Number(e.target.value))}
          />
          {current && duration ? formatPlaybackTime(duration) : '–:––'}
        </div>
      )}
      {library && (library.subdirectories.length > 0 || files.length > 0) && (
        <label
          className={control + ' relative focus-within:ring-2 focus-within:ring-brand'}
          title="Треки и плейлисты"
        >
          <ListMusic size={21} />
          <select
            aria-label="Треки и плейлисты"
            value=""
            disabled={pending}
            className="absolute inset-0 w-full cursor-pointer opacity-0"
            onChange={(e) => {
              const value = e.target.value;
              if (value.startsWith('dir:')) {
                setFolder(undefined);
                select(value.slice(4));
                return;
              }
              const file = files.find((f) => f.id === value);
              if (file) void start(file);
            }}
          >
            <option value="" disabled>
              Треки и плейлисты
            </option>
            {files.length > 0 && (
              <optgroup label={folder?.name}>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.filename}
                  </option>
                ))}
              </optgroup>
            )}
            {library.subdirectories.length > 0 && (
              <optgroup label="Плейлисты">
                {[library, ...library.subdirectories].map((d) => (
                  <option key={d.id} disabled={d.id === folder?.id} value={'dir:' + d.id}>
                    {d.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      )}
    </Card>
  );
}
