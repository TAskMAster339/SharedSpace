import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Music2, Pause, Play, SkipBack, SkipForward, ListMusic } from 'lucide-react';
import { DirectoryContents, getDirectoryContents, File } from '../api/directories';
import { getFileContentUrl } from '../api/files';
import { useDirectoryStore } from '../store/directoryStore';
import { useToastStore } from '../hooks/useToast';
import { advanceTrack, toggleTrack, useAudioPlayback } from '../store/audioPlaybackStore';
import { TrackFavoriteButton } from './ui/TrackFavoriteButton';
import { DashboardPlayerContext } from './dashboardPlayerContext';
import { ContextMenu } from './ui/ContextMenu';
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
  const setEmbedded = React.useContext(DashboardPlayerContext);

  const [library, setLibrary] = useState<DirectoryContents>();
  const [folder, setFolder] = useState<DirectoryContents>();
  const [selection, select] = useState('');
  const [error, setError] = useState(false);
  const [retry, reload] = useState(0);
  const [pending, setPending] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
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
  const visible = !!current || (!!root && (!!first || error || !!selection));
  useEffect(() => {
    if (!visible) return;
    setEmbedded(true);
    return () => setEmbedded(false);
  }, [setEmbedded, visible]);
  if (!visible) return null;
  const cover = current?.cover ?? (!current ? first?.cover_url : undefined);
  const favoriteId = current?.id ?? first?.id;
  const name = current?.name ?? first?.filename;
  return (
    <Card className="min-w-0 p-4">
      <div className="flex items-center gap-3">
        <Link
          aria-label={current ? 'Открыть плеер' : 'Открыть музыку'}
          to={current ? '/player' : root ? '/directories/' + root : '/player'}
          className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-theme bg-brand-light text-brand"
        >
          {cover ? (
            <img className="size-full object-cover" alt="" src={cover} />
          ) : (
            <Music2 size={22} />
          )}
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            className="block truncate text-sm font-medium hover:text-brand"
            to={current ? '/player' : '/directories/' + root}
          >
            {name || 'Музыка'}
          </Link>
          <div className="truncate text-xs text-theme-secondary">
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
        {favoriteId && <TrackFavoriteButton fileId={favoriteId} />}
      </div>
      <div className="relative min-h-0">
        {library && (library.subdirectories.length > 0 || files.length > 0) && (
          <>
            <button
              ref={trigger}
              type="button"
              aria-label="Треки и плейлисты"
              aria-haspopup="menu"
              aria-expanded={!!menu}
              disabled={pending}
              title="Треки и плейлисты"
              className={
                control +
                (name ? ' absolute right-0 top-0' : ' ml-auto') +
                (menu ? ' bg-brand-light text-brand' : '')
              }
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setMenu(menu ? null : { x: r.right - 288, y: r.bottom + 4 });
              }}
            >
              <ListMusic size={21} />
            </button>
            <ContextMenu
              isOpen={!!menu}
              position={menu}
              width={288}
              trigger={trigger.current}
              onClose={() => setMenu(null)}
            >
              <div className="max-h-[min(60dvh,26rem)] overflow-y-auto overscroll-contain py-1">
                {files.length > 0 && (
                  <div className="truncate px-4 py-2 text-xs font-medium text-theme-muted">
                    {folder?.name}
                  </div>
                )}
                {files.map((file) => (
                  <button
                    type="button"
                    role="menuitem"
                    key={file.id}
                    title={file.filename}
                    className={
                      'flex min-h-10 w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-theme-hover focus-visible:bg-theme-hover ' +
                      (file.id === current?.id ? 'text-brand' : 'text-theme-secondary')
                    }
                    onClick={() => {
                      setMenu(null);
                      trigger.current?.focus();
                      void start(file);
                    }}
                  >
                    {file.id === current?.id && playing ? (
                      <Pause size={16} className="shrink-0" />
                    ) : (
                      <Music2 size={16} className="shrink-0" />
                    )}
                    <span className="truncate">{file.filename}</span>
                  </button>
                ))}
                {!!library.subdirectories.length && (
                  <>
                    <div className="border-t border-theme px-4 py-2 text-xs font-medium text-theme-muted">
                      Плейлисты
                    </div>
                    {[library, ...library.subdirectories].map((d) => (
                      <button
                        type="button"
                        role="menuitem"
                        key={d.id}
                        aria-current={d.id === folder?.id}
                        className="flex min-h-10 w-full items-center gap-3 px-4 py-2 text-left text-sm text-theme-secondary hover:bg-theme-hover aria-[current=true]:text-brand"
                        onClick={() => {
                          if (d.id !== folder?.id) {
                            select(d.id);
                            setFolder(undefined);
                          } else setMenu(null);
                        }}
                      >
                        <ListMusic size={16} className="shrink-0" />
                        <span className="truncate">{d.name}</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </ContextMenu>
          </>
        )}
        {name && (
          <div className="mt-2 flex items-center justify-center gap-1 px-10">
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
      </div>
    </Card>
  );
}
