import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Circle,
  Upload,
  Music2,
  Users,
  FileText,
  ArrowRight,
  FolderPlus,
  UserPlus,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { overview, Overview, recentDocuments } from '../api/dashboard';
import { FileMetadata } from '../api/files';
import { getStorageUsage, StorageUsage } from '../api/users';
import { useAuth } from '../hooks/useAuth';
import { useAudioPlayback } from '../store/audioPlaybackStore';
import { useSessionPlayer } from '../store/sessionPlayer';
import { useUploadStore } from '../store/uploadStore';
import { useDragDropStore } from '../store/dragDropStore';
import { invitePath } from './Together';
import Invitations from './Invitations';
import { Roulette, StorageChart } from './DashboardStorage';
import { FilePreview } from './ui/FilePreview';
import { Card, CardTitle } from './ui/Card';
import { Button } from './ui/Button';
import { formatPlaybackTime } from './ui/PlaybackSlider';

type Activity = { created: string; title: string; detail: string; path: string; kind: string };
type Props = {
  token: string;
  root: string;
  refresh: () => void;
  share?: () => void;
  invite?: () => void;
  revision: number;
};
const row =
  'flex min-h-14 w-full items-center gap-3 rounded-theme py-2 text-left text-sm hover:bg-theme-hover focus-visible:outline-brand motion-safe:transition-colors';
const tile = 'grid size-10 shrink-0 place-items-center rounded-theme bg-brand-light text-brand';

export function DashboardHome({ token, root, refresh, share, invite, revision }: Props) {
  const { user, firstName } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<Overview>();
  const [storage, setStorage] = useState<StorageUsage>();
  const [docs, setDocs] = useState<FileMetadata[]>([]);
  const [events, setEvents] = useState<Activity[]>([]);
  const [failed, setFailed] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [retry, again] = useState(0);
  const track = useAudioPlayback((s) => s.track);
  const joined = useSessionPlayer((s) => s.joinedRoom);
  const rootId = storage?.root_id || (root === 'personal' ? '' : root);
  const uid = user?.id || '';
  useEffect(() => {
    const drag = useDragDropStore.getState();
    drag.setTargetDirectoryId(rootId || null);
    return () => drag.setTargetDirectoryId(null);
  }, [rootId]);
  useEffect(() => {
    let request: AbortController | undefined;
    let timer: number;
    const reload = () => {
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      overview(token, signal)
        .then((result) => {
          if (!signal.aborted) {
            setData(result);
            setFailed(false);
          }
        })
        .catch(() => {
          if (!signal.aborted) {
            setFailed(true);
            setData(undefined);
          }
        });
    };
    const changed = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(reload, 300);
    };
    reload();
    const interval = window.setInterval(() => {
      if (!document.hidden) reload();
    }, 60000);
    window.addEventListener('media-sync', changed);
    window.addEventListener('focus', changed);
    return () => {
      request?.abort();
      window.clearInterval(interval);
      window.clearTimeout(timer);
      window.removeEventListener('media-sync', changed);
      window.removeEventListener('focus', changed);
    };
  }, [token, revision, retry]);
  useEffect(() => {
    const c = new AbortController(),
      { signal } = c;
    getStorageUsage(token, 'size', signal)
      .then((result) => {
        if (!signal.aborted) {
          setStorage(result);
          setStorageFailed(false);
        }
      })
      .catch(() => {
        if (!signal.aborted) {
          setStorage(undefined);
          setStorageFailed(true);
        }
      });
    recentDocuments(token, uid, signal).then((list) => {
      if (!signal.aborted) setDocs(list);
    });
    apiRequest<{ items: Activity[] }>('/notifications', { token, signal })
      .then((p) => {
        if (!signal.aborted)
          setEvents(
            p.items.filter(
              (n) =>
                n.path &&
                ['invite', 'accepted', 'edit', 'rename', 'delete', 'role'].includes(n.kind),
            ),
          );
      })
      .catch(() => {
        if (!signal.aborted) setEvents([]);
      });
    return () => c.abort();
  }, [token, uid, revision, retry]);
  const activity = [
    ...events,
    ...(data?.activity ?? []).map((f) => ({
      created: f.created,
      title: f.name,
      detail:
        (f.owner === user?.username ? 'Вы загрузили файл' : f.owner + ' добавил файл') +
        ' · ' +
        (f.directory === rootId ? 'Личное хранилище' : f.folder),
      path: '/files/' + f.id,
      kind: 'file',
    })),
  ]
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
    .slice(0, 6);
  const steps = [
    { text: 'Создать аккаунт', done: true },
    { text: 'Добавить файл', done: data?.hasFiles, action: () => input.current?.click() },
    { text: 'Создать общую папку', done: data?.hasFolder },
    { text: 'Поделиться файлом', done: data?.hasLink, action: share },
  ];
  const completed = steps.filter((s) => s.done).length;
  const empty =
    data &&
    !data.hasFiles &&
    !data.hasFolder &&
    !data.sessions.length &&
    !data.videos.length &&
    !data.activity.length &&
    !docs.length;
  const music = track && !track.publicPath ? track : null;
  const videos = data?.videos ?? [];
  const sessions = data?.sessions ?? [];
  const create = (
    <Link
      to="/directories#create"
      className="inline-flex min-h-10 items-center gap-2 rounded-theme text-sm font-medium text-brand hover:underline"
    >
      <FolderPlus size={17} />
      Создать общую папку
    </Link>
  );
  const upload = (
    <Button
      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2"
      disabled={!rootId}
      onClick={() => input.current?.click()}
    >
      <Upload size={17} />
      {empty ? 'Загрузить первый файл' : 'Загрузить'}
    </Button>
  );
  return (
    <>
      <input
        ref={input}
        hidden
        multiple
        type="file"
        aria-label="Выбрать файлы"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (rootId && files.length) useUploadStore.getState().addTasks(files, rootId);
          e.target.value = '';
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-2xl font-semibold [overflow-wrap:anywhere]">
          {empty ? 'Добро пожаловать' : 'С возвращением'}, {firstName || user?.username}!
        </h1>
        {!empty && upload}
      </div>
      {failed && (
        <button className="text-sm text-brand" onClick={() => again((n) => n + 1)}>
          Не удалось обновить сводку. Повторить
        </button>
      )}
      <Invitations onAccepted={refresh} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(20rem,1fr)]">
        <div className="min-w-0 space-y-5">
          {empty && (
            <section className="flex min-h-60 flex-col items-center justify-center gap-3 rounded-theme border-2 border-dashed border-brand/40 bg-brand-light px-5 py-8 text-center">
              <Upload size={34} className="text-brand" />
              <h2 className="text-xl font-semibold">Начните с первого файла</h2>
              <p className="text-sm text-theme-secondary">
                Перетащите файлы сюда или выберите их на устройстве. Они появятся в личном
                хранилище.
              </p>
              {upload}
            </section>
          )}
          {data &&
            completed < 4 &&
            (empty ||
              (data.hasFiles && !data.hasFolder && !data.hasLink && data.activity.length < 4)) && (
              <Card>
                <div className="mb-3 flex items-center justify-between">
                  <CardTitle>Начало работы</CardTitle>
                  <span className="text-sm text-theme-secondary">{completed} из 4</span>
                </div>
                {steps.map((s, i) => (
                  <div key={s.text} className="flex min-h-10 items-center gap-3 text-sm">
                    {s.done ? (
                      <Check className="text-brand" size={18} />
                    ) : (
                      <Circle className="text-theme-muted" size={16} />
                    )}
                    {s.done ? (
                      <span className="text-theme-secondary">{s.text}</span>
                    ) : i === 2 ? (
                      create
                    ) : (
                      <button
                        disabled={!s.action}
                        onClick={s.action}
                        className="text-brand hover:underline disabled:text-theme-muted"
                      >
                        {s.text}
                      </button>
                    )}
                  </div>
                ))}
              </Card>
            )}
          {!!(videos.length || music || docs.length) && (
            <Card>
              <CardTitle>Продолжить</CardTitle>
              <div className="mt-2">
                {music && (
                  <Link className={row} to="/player">
                    <span className={tile}>
                      <Music2 size={20} />
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {music.name}
                      <span className="block truncate text-xs text-theme-secondary">
                        {music.collection || 'Музыка'}
                      </span>
                    </span>
                    <ArrowRight size={17} />
                  </Link>
                )}
                {videos.map((v) => (
                  <Link className={row} key={v.id} to={'/files/' + v.id}>
                    <span className="relative block h-12 w-20 shrink-0 overflow-hidden rounded-theme bg-theme-tertiary">
                      <FilePreview fileId={v.id} type="video" position={v.position} fill />
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {v.name}
                      <span className="block text-xs text-theme-secondary">
                        Продолжить с {formatPlaybackTime(v.position)}
                      </span>
                    </span>
                    <ArrowRight size={17} />
                  </Link>
                ))}
                {docs.map((f) => (
                  <Link className={row} key={f.id} to={'/files/' + f.id}>
                    <span className={tile}>
                      <FileText size={20} />
                    </span>
                    <span className="flex-1 truncate">{f.filename}</span>
                    <ArrowRight size={17} />
                  </Link>
                ))}
              </div>
            </Card>
          )}
          {!!sessions.length && (
            <Card>
              <CardTitle>Сейчас вместе</CardTitle>
              {sessions.map((s) => (
                <div key={s.room} className="mt-3 flex flex-wrap items-center gap-2">
                  <span className={tile}>
                    <Users size={20} />
                  </span>
                  <span className="min-w-0 flex-1 basis-32 truncate text-sm">
                    {s.name}
                    <span className="block truncate text-xs text-theme-secondary">
                      {s.folder} · Участников {s.count}
                    </span>
                  </span>
                  <Button
                    disabled={!!joined && joined !== s.room}
                    onClick={() => invitePath('/directories/' + s.directory + '?session=' + s.room)}
                  >
                    {joined === s.room ? 'Вернуться' : 'Присоединиться'}
                  </Button>
                </div>
              ))}
            </Card>
          )}
          {!!activity.length && (
            <Card>
              <CardTitle>Недавняя активность</CardTitle>
              <div className="mt-2 divide-y divide-[var(--border)]">
                {activity.map((item) => (
                  <Link key={item.path + item.created + item.kind} className={row} to={item.path}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.title}</span>
                      <span className="block truncate text-xs text-theme-secondary">
                        {item.detail}
                      </span>
                    </span>
                    <time className="text-xs tabular-nums text-theme-muted" dateTime={item.created}>
                      {new Date(item.created).toLocaleString('ru', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  </Link>
                ))}
              </div>
            </Card>
          )}
        </div>
        <div className="min-w-0 space-y-5">
          {storage && <StorageChart usage={storage} />}
          {storageFailed && (
            <button className="text-sm text-brand" onClick={() => again((n) => n + 1)}>
              Не удалось получить статистику. Повторить
            </button>
          )}
          {data?.hasFiles && <Roulette token={token} root={rootId} />}
          <Card>
            <CardTitle>Совместная работа</CardTitle>
            <div className="mt-2 flex flex-wrap items-center gap-x-5">
              {create}
              {invite ? (
                <button
                  className="inline-flex min-h-10 items-center gap-2 text-sm text-brand hover:underline"
                  onClick={invite}
                >
                  <UserPlus size={17} />
                  Пригласить друзей
                </button>
              ) : (
                <Link className="text-sm text-theme-secondary hover:text-brand" to="/directories">
                  Общие папки →
                </Link>
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
